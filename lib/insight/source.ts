import { stationRecipes } from "@/lib/workshop-craftables";
import { syncGrace } from "@/lib/guide";
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  craftRequest,
  nextBatch,
  type CraftRequest,
  type PlannerInput,
  type Stock,
  type Vendor,
} from "@/lib/insight/batch";
import { INSIGHT_RECIPES } from "@/lib/insight/catalog";
import { disciplineRecipe } from "@/lib/insight/discipline-goals";
import { publicRecipes, sellListings } from "@/lib/insight/evidence";
import { getProfile } from "@/lib/profiles";
import { readSnapshots, snapshotMap, type SnapshotRow } from "@/lib/snapshots";

type Coverage = {
  source: string;
  state: "fresh" | "stale" | "partial" | "unauthorized" | "unavailable";
  at: string | null;
};
export const digest = (data: unknown) =>
  createHash("sha256").update(JSON.stringify(data)).digest("hex");
const MAX_AGE = 15 * 60_000;
const record = (data: unknown) =>
  data && typeof data === "object" ? (data as Record<string, unknown>) : null;
const numeric = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const numberList = (value: unknown): number[] | null =>
  Array.isArray(value) && value.every(numeric) ? value : null;

type ConfirmedProgress = {
  revision: string;
  confirmedAt: number;
  actor: string;
  discipline: string;
  generation: string;
  consumed: [number, number][];
  discover: number[];
  output: [number, number] | null;
  minimumRating: number;
  reportedRating: number | null;
};

function pendingProgress(db: DatabaseSync, profileId: string) {
  const rows = db
    .prepare(
      `SELECT c.revision, c.payload, c.confirmed_at FROM craft_confirmations c
      JOIN insight_goals g ON g.id = c.goal_id
      WHERE g.profile_id = ? AND c.reconciled_at IS NULL
      ORDER BY c.confirmed_at, c.revision`,
    )
    .all(profileId) as { revision: string; payload: string; confirmed_at: string }[];
  return rows.flatMap(({ revision, payload, confirmed_at }) => {
    try {
      const value = JSON.parse(payload) as Partial<ConfirmedProgress>;
      if (
        typeof value.actor !== "string" ||
        typeof value.discipline !== "string" ||
        typeof value.generation !== "string" ||
        !Array.isArray(value.consumed) ||
        !Array.isArray(value.discover) ||
        !numeric(value.minimumRating)
      )
        return [];
      return [{ ...value, revision, confirmedAt: Date.parse(confirmed_at) } as ConfirmedProgress];
    } catch {
      return [];
    }
  });
}

export function progressSuperseded(coverage: Coverage[], confirmedAt: number, learned: boolean) {
  const updated = (label: string) =>
    coverage.some(
      (c) =>
        c.source === label &&
        c.state === "fresh" &&
        c.at &&
        Date.parse(c.at) >= confirmedAt + syncGrace,
    );
  return (
    [
      "Discipline rating",
      "Selected character bags",
      "Bank",
      "Material storage",
      "Shared inventory",
    ].every(updated) &&
    (!learned || updated("Account recipe unlocks") || updated("Character recipe list"))
  );
}

function projectConfirmedProgress(
  input: PlannerInput,
  rows: ConfirmedProgress[],
  accountGeneration: string,
) {
  for (const row of rows) {
    if (
      row.generation !== accountGeneration ||
      row.actor !== input.request.actor ||
      row.discipline !== input.request.discipline
    )
      continue;
    for (const pair of row.consumed) {
      if (!Array.isArray(pair) || !numeric(pair[0]) || !numeric(pair[1])) continue;
      let excess = Math.max(
        0,
        input.stock
          .filter((stock) => stock.itemId === pair[0])
          .reduce((total, stock) => total + stock.count, 0) - pair[1],
      );
      for (const stock of [...input.stock].reverse()) {
        if (stock.itemId !== pair[0] || !excess) continue;
        const removed = Math.min(stock.count, excess);
        stock.count -= removed;
        excess -= removed;
      }
    }
    if (Array.isArray(row.output) && numeric(row.output[0]) && numeric(row.output[1])) {
      const have = input.stock
        .filter((stock) => stock.itemId === row.output![0])
        .reduce((total, stock) => total + stock.count, 0);
      if (row.output[1] > have)
        input.stock.push({
          itemId: row.output[0],
          count: row.output[1] - have,
          location: "Player-confirmed progress",
        });
    }
    for (const recipeId of row.discover) if (numeric(recipeId)) input.known.add(recipeId);
    const reported =
      typeof row.reportedRating === "number" &&
      numeric(row.reportedRating) &&
      row.reportedRating <= 500
        ? row.reportedRating
        : null;
    input.rating = Math.max(input.rating ?? 0, reported ?? row.minimumRating);
  }
}

function details(row: SnapshotRow | undefined, actor: string, field: string) {
  const all = record(row?.payload);
  const data = record(all && Object.hasOwn(all, actor) ? all[actor] : null);
  return record(data?.[field]);
}

function status(
  source: string,
  valid: boolean,
  at: string | null,
  error: string | null,
  now: number,
): Coverage {
  const state = valid
    ? error || !at || now - Date.parse(at) > MAX_AGE
      ? "stale"
      : "fresh"
    : error?.includes("permission")
      ? "unauthorized"
      : at
        ? "partial"
        : "unavailable";
  return { source, state, at };
}

function addSlots(stock: Stock[], slots: unknown, place: string, actor: string, owner?: string) {
  if (!Array.isArray(slots)) return false;
  let valid = true;
  for (const raw of slots) {
    if (raw === null) continue;
    const item = record(raw);
    if (!item || !numeric(item.id) || !numeric(item.count)) {
      valid = false;
      continue;
    }
    if (!item.count) continue;
    if (item.binding === "Character" && (item.bound_to ?? owner) !== actor) continue;
    if (item.binding && item.binding !== "Character" && item.binding !== "Account") continue;
    const transfer = Boolean(owner && owner !== actor);
    if (transfer && item.binding === "Character") continue;
    stock.push({
      itemId: item.id as number,
      count: item.count as number,
      location: place,
      transfer,
      owner,
      boundTo: item.binding === "Character" ? actor : undefined,
    });
  }
  return valid;
}

function addBags(stock: Stock[], bags: unknown, actor: string, name: string) {
  if (!Array.isArray(bags)) return false;
  let valid = true;
  for (const [i, bag] of bags.entries()) {
    if (bag == null) continue;
    if (!addSlots(stock, record(bag)?.inventory, `${name} · bag ${i + 1}`, actor, name))
      valid = false;
  }
  return valid;
}

export function craftGeneration(payload: unknown, keyCheckedAt: string | null | undefined) {
  const account = record(payload);
  return typeof account?.id === "string"
    ? `account:${account.id}`
    : `key:${keyCheckedAt ?? "none"}`;
}

export function readCraftSource(
  db: DatabaseSync,
  profileId: string,
  request: CraftRequest,
  now = Date.now(),
  projectConfirmed = true,
) {
  const profile = getProfile(db, profileId);
  const snapshots = snapshotMap(readSnapshots(db, profileId, new Date(now)));
  const characters = snapshots.get("characters");
  const exact = snapshots.get("craft_characters");
  const roster = Array.isArray(characters?.payload) ? characters.payload : [];
  const actor = roster.find((c) => record(c)?.name === request.actor);
  const accountGeneration = craftGeneration(
    snapshots.get("account")?.payload,
    profile?.keyCheckedAt,
  );
  const crafting = details(exact, request.actor, "crafting");
  const targetedStamp = typeof crafting?.at === "string" ? crafting.at : null;
  const useExact =
    actor &&
    Array.isArray(crafting?.data) &&
    (!characters?.succeededAt || (targetedStamp ?? "") >= characters.succeededAt);
  const disciplineRows = useExact ? crafting?.data : record(actor)?.crafting;
  const discipline = Array.isArray(disciplineRows)
    ? disciplineRows.find((r) => record(r)?.discipline === request.discipline)
    : null;
  const validRating = numeric(discipline?.rating) && discipline.rating <= 500;
  const coverage: Coverage[] = [
    status(
      "Discipline rating",
      validRating,
      useExact ? targetedStamp : (characters?.succeededAt ?? null),
      (useExact && typeof crafting?.error === "string" ? crafting.error : null) ??
        characters?.error ??
        null,
      now,
    ),
  ];
  const stock: Stock[] = [];
  const inventory = details(exact, request.actor, "inventory");
  const bagStamp = typeof inventory?.at === "string" ? inventory.at : null;
  const useBags =
    actor &&
    Array.isArray(inventory?.data) &&
    (!characters?.succeededAt || (bagStamp ?? "") >= characters.succeededAt);
  const bagStatus = status(
    "Selected character bags",
    Boolean(
      actor &&
      addBags(stock, useBags ? inventory?.data : record(actor)?.bags, request.actor, request.actor),
    ),
    useBags ? bagStamp : (characters?.succeededAt ?? null),
    (useBags && typeof inventory?.error === "string" ? inventory.error : null) ??
      characters?.error ??
      null,
    now,
  );
  coverage.push(bagStatus);
  for (const other of roster) {
    const c = record(other);
    if (typeof c?.name === "string" && c.name !== request.actor)
      addBags(stock, c.bags, request.actor, c.name);
  }
  for (const [key, label] of [
    ["bank", "Bank"],
    ["materials", "Material storage"],
    ["shared", "Shared inventory"],
  ] as const) {
    const snap = snapshots.get(key);
    coverage.push(
      status(
        label,
        addSlots(stock, snap?.payload, label, request.actor),
        snap?.succeededAt ?? null,
        snap?.error ?? null,
        now,
      ),
    );
  }
  const inventoryComplete = coverage.slice(1).every((c) => c.state === "fresh");
  const recipeSnapshot = snapshots.get("recipes");
  const accountRecipes = numberList(recipeSnapshot?.payload);
  const characterRecipes = details(exact, request.actor, "recipes");
  const recipeStamp = typeof characterRecipes?.at === "string" ? characterRecipes.at : null;
  const targetedIds = numberList(characterRecipes?.data);
  const combinedIds = numberList(record(actor)?.recipes);
  const known = new Set([
    ...(accountRecipes ?? []),
    ...(targetedIds ?? []),
    ...(combinedIds ?? []),
  ]);
  const accountUnlocks = status(
    "Account recipe unlocks",
    accountRecipes !== null,
    recipeSnapshot?.succeededAt ?? null,
    recipeSnapshot?.error ?? null,
    now,
  );
  const actorUnlocks = status(
    "Character recipe list",
    (targetedIds ?? combinedIds) !== null,
    targetedIds ? recipeStamp : (characters?.succeededAt ?? null),
    targetedIds && typeof characterRecipes?.error === "string"
      ? characterRecipes.error
      : (characters?.error ?? null),
    now,
  );
  coverage.push(accountUnlocks, actorUnlocks);
  const wallet = new Map<number, number>();
  const walletSnapshot = snapshots.get("wallet");
  const walletRows = Array.isArray(walletSnapshot?.payload) ? walletSnapshot.payload : null;
  const walletCoverage = status(
    "Wallet",
    !!walletRows,
    walletSnapshot?.succeededAt ?? null,
    walletSnapshot?.error ?? null,
    now,
  );
  if (walletCoverage.state === "fresh")
    for (const entry of walletRows ?? []) {
      if (numeric(record(entry)?.id) && numeric(record(entry)?.value))
        wallet.set(entry.id, entry.value);
    }
  coverage.push(walletCoverage);
  const protectedStock = new Map<number, number>();
  const pins = db
    .prepare(
      "SELECT payload FROM insight_goals WHERE profile_id = ? AND kind = 'craft' AND pinned = 1",
    )
    .all(profileId) as { payload: string }[];
  for (const { payload } of pins) {
    try {
      const pin = JSON.parse(payload);
      if (pin.generation !== accountGeneration) continue;
      for (const [id, count] of craftRequest(pin.request)?.protected ?? []) {
        protectedStock.set(id, Math.max(protectedStock.get(id) ?? 0, count));
      }
    } catch {
      /* Older pins may lack a request or account generation. */
    }
  }
  const reserved = [...protectedStock].sort(([a], [b]) => a - b);
  const alternates: NonNullable<PlannerInput["alternates"]> = [];
  if (
    status(
      "Roster",
      Array.isArray(characters?.payload),
      characters?.succeededAt ?? null,
      characters?.error ?? null,
      now,
    ).state === "fresh"
  ) {
    for (const raw of roster) {
      const alt = record(raw);
      if (
        typeof alt?.name !== "string" ||
        alt.name === request.actor ||
        !Array.isArray(alt.crafting)
      )
        continue;
      const station = alt.crafting
        .map(record)
        .find((row) => row?.discipline === request.discipline);
      if (station?.active === true && numeric(station.rating)) {
        alternates.push({
          actor: alt.name,
          discipline: request.discipline,
          rating: station.rating as number,
          known: new Set([...(accountRecipes ?? []), ...(numberList(alt.recipes) ?? [])]),
        });
      }
    }
    alternates.sort((a, b) => b.rating - a.rating || a.actor.localeCompare(b.actor));
  }
  const input: PlannerInput = {
    request,
    stock,
    inventoryComplete,
    known,
    wallet,
    rating: validRating ? discipline.rating : null,
    active: typeof discipline?.active === "boolean" ? discipline.active : null,
    // Missing IDs alone are not evidence: the recipe itself must also be explicitly verified as discoverable by the catalog.
    unlockCoverage: accountUnlocks.state === "fresh" && actorUnlocks.state === "fresh",
    recipes: INSIGHT_RECIPES,
    now,
    reserved,
    alternates,
  };
  const observation = digest([
    accountGeneration,
    input.rating,
    input.active,
    stock,
    [...known].sort((a, b) => a - b),
  ]);
  const confirmations = projectConfirmed
    ? pendingProgress(db, profileId).filter(
        (row) => !progressSuperseded(coverage, row.confirmedAt, row.discover.length > 0),
      )
    : [];
  projectConfirmedProgress(input, confirmations, accountGeneration);
  // A corrected plan can match the pre-confirmation stock exactly. Give it a
  // new revision so confirming it isn't mistaken for retrying the old request.
  const lastConfirmation = db
    .prepare(
      "SELECT c.revision FROM craft_confirmations c JOIN insight_goals g ON g.id = c.goal_id WHERE g.profile_id = ? ORDER BY c.confirmed_at DESC, c.revision DESC LIMIT 1",
    )
    .get(profileId)?.revision;
  const version = digest([
    lastConfirmation,
    observation,
    input.rating,
    input.stock,
    [...input.known].sort((a, b) => a - b),
    confirmations.map((row) => row.revision),
    [...wallet].sort(([a], [b]) => a - b),
    coverage.map((c) => c.state),
    reserved,
    alternates.map((a) => [a.actor, a.rating, [...a.known].sort((x, y) => x - y)]),
  ]);
  return {
    input,
    coverage,
    observation,
    version,
    accountGeneration,
    hasActor: Boolean(actor),
    profile,
  };
}

function candidatesForProbes(input: PlannerInput, plan: ReturnType<typeof nextBatch>) {
  const near = [
    ...plan.blocked.slice(0, 4).map(({ recipe }) => recipe),
    ...input.recipes.filter(
      (r) => r.discipline === input.request.discipline && r.id === input.request.recipeId,
    ),
  ];
  const ids = new Set([
    ...plan.probe,
    ...near.filter((r) => r.id === input.request.recipeId).map((r) => r.outputItemId),
    ...near.flatMap((r) => [
      ...r.ingredients.map((i) => i.itemId),
      ...(r.sheetItemId ? [r.sheetItemId] : []),
    ]),
  ]);
  for (const id of ids) {
    for (const recipe of input.recipes
      .filter((r) => r.outputItemId === id && r.discipline === input.request.discipline)
      .slice(0, 2)) {
      for (const i of recipe.ingredients) if (ids.size < 24) ids.add(i.itemId);
    }
  }
  return [...ids];
}

// Exact bundle from the Wiki's core-city vendor table. Access is conservatively limited to a max-level actor.
const THREAD: Vendor = {
  itemId: 19789,
  name: "Abram · Divinity’s Reach",
  source: "https://wiki.guildwars2.com/wiki/Spool_of_Wool_Thread",
  bundle: 10,
  cost: 160,
  currency: 1,
  limit: 1,
  accessible: true,
}; // Evaluate one bundle; no larger vendor order is claimed.

export async function planForProfile(
  db: DatabaseSync,
  profileId: string,
  request: CraftRequest,
  now = Date.now(),
) {
  const source = readCraftSource(db, profileId, request, now);
  const input = source.input;
  if (request.intent === "item" && request.recipeId !== null) {
    const selected = disciplineRecipe(db, request.discipline, request.recipeId);
    if (
      selected &&
      !input.recipes.some((r) => r.discipline === selected.discipline && r.id === selected.id)
    ) {
      input.recipes = [...input.recipes, selected];
    }
  }
  if (request.intent === "level" && input.rating != null && input.rating < request.target) {
    // Start with the same verified recipes as the discipline tab, preserving
    // curated discovery and recipe-sheet paths for the resolver.
    const indexed = stationRecipes(db, { discipline: request.discipline, rating: input.rating });
    const seen = new Set(
      input.recipes.filter((r) => r.discipline === request.discipline).map((r) => r.id),
    );
    input.recipes = [
      ...input.recipes,
      ...indexed.filter(
        (r) =>
          !seen.has(r.id) &&
          r.ingredients.length > 0 &&
          (r.unlock === "automatic" || input.known.has(r.id)),
      ),
    ];
  }
  let plan = nextBatch(input);
  const needsEvidence = () =>
    !plan.primary ||
    (!plan.primary.fulfilled && !!plan.primary.blocker?.itemId && input.inventoryComplete);
  if (
    input.rating !== null &&
    (input.active === true || request.intent === "item") &&
    needsEvidence() &&
    !(request.intent === "level" && input.rating >= request.target)
  ) {
    const stock = new Set(input.stock.map((s) => s.itemId));
    const outputIds = candidatesForProbes(input, plan).filter(
      (id) =>
        !input.recipes.some((r) => r.outputItemId === id && r.discipline === request.discipline),
    );
    const live = await publicRecipes(
      db,
      request.discipline,
      input.rating,
      input.known,
      stock,
      outputIds,
      now,
      request.recipeId,
    );
    const recipes = new Map(input.recipes.map((r) => [`${r.discipline}:${r.id}`, r]));
    for (const r of live.recipes) recipes.set(`${r.discipline}:${r.id}`, r);
    input.recipes = [...recipes.values()];
    input.producerStatus = live.status;
    plan = nextBatch(input);
    if (needsEvidence()) {
      input.listings = await sellListings(db, candidatesForProbes(input, plan), now);
      const roster = snapshotMap(readSnapshots(db, profileId)).get("characters")?.payload;
      if (Array.isArray(roster) && roster.some((r) => r?.name === request.actor && r?.level === 80))
        input.vendor = [THREAD];
      plan = nextBatch(input);
    }
  }
  const current = readCraftSource(db, profileId, request, now);
  if (
    current.version !== source.version ||
    current.accountGeneration !== source.accountGeneration
  ) {
    return {
      ...current,
      plan: nextBatch({ ...current.input, active: null }),
      revision: null,
      changed: true,
    };
  }
  const actions = plan.primary?.actions.map(({ checkedAt: _observedAt, ...action }) => action);
  const revision = plan.primary
    ? digest([profileId, request, source.version, actions, plan.primary.rating, plan.primary.costs])
    : null;
  return { ...source, plan, revision, changed: false };
}
