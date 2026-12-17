import { randomUUID } from "node:crypto";
import { validateRating } from "@/lib/goals";
import type { DatabaseSync } from "node:sqlite";
import { readSnapshots, snapshotMap } from "@/lib/snapshots";
import { ProfileError } from "@/lib/errors";
import { craftRequest, type CraftRequest } from "@/lib/insight/batch";
import { listInsightGoals, saveInsightGoal, type InsightGoalRow } from "@/lib/insight/goals";
import { readCharacterContext } from "@/lib/character-context";
import { getPublicProfile } from "@/lib/profiles";
import {
  craftGeneration,
  digest,
  planForProfile,
  progressSuperseded,
  readCraftSource,
} from "@/lib/insight/source";

type Pin = { request: CraftRequest; generation: string };
export type CraftView = Awaited<ReturnType<typeof planForProfile>>;

export function readCraftPin(goal: InsightGoalRow): Pin | null {
  if (goal.kind !== "craft" || !goal.payload || typeof goal.payload !== "object") return null;
  const { request: raw, generation } = goal.payload as { request?: unknown; generation?: string };
  const request = craftRequest(raw);
  return request && typeof generation === "string" ? { request, generation } : null;
}

export function pinnedCraftFacets(db: DatabaseSync, profileId: string) {
  const candidates = listInsightGoals(db, profileId).flatMap((goal) => {
    const pin = goal.pinned && readCraftPin(goal);
    return pin &&
      pin.request.intent === "level" &&
      pin.request.discipline === "Armorsmith" &&
      pin.request.target === 400
      ? [pin]
      : [];
  });
  if (!candidates.length) return [];
  const actor = readCharacterContext(db, profileId).characterName;
  const generation = craftGeneration(
    snapshotMap(readSnapshots(db, profileId)).get("account")?.payload,
    getPublicProfile(db, profileId)?.keyCheckedAt,
  );
  return candidates.some((pin) => pin.generation === generation && pin.request.actor === actor)
    ? ["craft-armorsmith-400"]
    : [];
}

export function craftHref(request: CraftRequest) {
  const q = new URLSearchParams({
    character: request.actor,
    discipline: request.discipline,
    rating: String(request.target),
    mode: request.preference,
  });
  if (request.intent === "item") {
    q.set("item", String(request.recipeId));
    q.set("quantity", String(request.quantity));
  }
  if (request.checkpoint !== null) q.set("checkpoint", String(request.checkpoint));
  if (request.focusRecipeId != null) q.set("focus", String(request.focusRecipeId));
  if (request.protected.length)
    q.set("protect", request.protected.map(([id, count]) => `${id}:${count}`).join(","));
  return `/disciplines?${q}`;
}

export function pinCraft(db: DatabaseSync, profileId: string, request: CraftRequest) {
  const source = readCraftSource(db, profileId, request);
  if (!source.hasActor)
    throw new ProfileError("That character is not in this profile’s roster.", 409);
  const generation = source.accountGeneration;
  const title =
    request.intent === "level"
      ? `${request.discipline} to ${request.target}`
      : `${request.discipline} · make or obtain ${request.quantity}`;
  const goals = listInsightGoals(db, profileId);
  const existing = matchingCraft(goals, generation, request);
  const key = `craft-${digest([profileId, generation, request])}`;
  // Edited plans retain their original ID so confirmations remain attached.
  const id = existing?.id ?? (goals.some((g) => g.id === key) ? "craft-" + randomUUID() : key);
  return saveInsightGoal(db, profileId, {
    id,
    kind: "craft",
    title,
    payload: { request, generation, href: craftHref(request) },
    pinned: true,
  });
}

function matchingCraft(goals: InsightGoalRow[], generation: string, request: CraftRequest) {
  const normalized = JSON.stringify(craftRequest(request));
  return goals.find((goal) => {
    const pin = readCraftPin(goal);
    return pin?.generation === generation && JSON.stringify(pin.request) === normalized;
  });
}

export function updateCraftRating(
  db: DatabaseSync,
  profileId: string,
  id: string,
  target: unknown,
) {
  validateRating(target);
  const goals = listInsightGoals(db, profileId);
  const goal = goals.find((g) => g.id === id && g.pinned);
  const pin = goal && readCraftPin(goal);
  if (!goal || !pin || pin.request.intent !== "level")
    throw new ProfileError("Pinned leveling goal not found.", 404);
  if (pin.request.target === target) return;
  const request = {
    ...pin.request,
    target,
    checkpoint:
      pin.request.checkpoint && pin.request.checkpoint > target ? null : pin.request.checkpoint,
  };
  if (matchingCraft(goals, pin.generation, request))
    throw new ProfileError("You already have that plan. Choose a different target.", 409);
  db.exec("BEGIN IMMEDIATE");
  try {
    saveInsightGoal(db, profileId, {
      ...goal,
      title: `${request.discipline} to ${target}`,
      payload: { ...(goal.payload as Pin), request, href: craftHref(request) },
    });
    db.prepare("DELETE FROM craft_batches WHERE goal_id = ?").run(id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

type Progress = {
  actor: string;
  discipline: string;
  generation: string;
  consumed: [number, number][];
  discover: number[];
  output: [number, number] | null;
  minimumRating: number;
  reportedRating: number | null;
  observation: string;
};

function available(view: Pick<CraftView, "input">, itemId: number) {
  return view.input.stock.filter((s) => s.itemId === itemId).reduce((n, s) => n + s.count, 0);
}

function progressRows(db: DatabaseSync, profileId: string) {
  return db
    .prepare(
      `SELECT c.goal_id, c.revision, c.payload, c.confirmed_at, c.reconciled_at, g.payload AS goal_payload
    FROM craft_confirmations c JOIN insight_goals g ON c.goal_id = g.id
    WHERE g.profile_id = ? ORDER BY c.confirmed_at DESC, c.revision DESC`,
    )
    .all(profileId) as {
    goal_id: string;
    revision: string;
    payload: string;
    confirmed_at: string;
    reconciled_at: string | null;
    goal_payload: string;
  }[];
}

export type CraftHistory = {
  count: number;
  pending: boolean;
  reportedRating: number | null;
  conflict: boolean;
};

export function craftHistory(
  db: DatabaseSync,
  profileId: string,
  goalId: string,
  view: CraftView,
): CraftHistory {
  const rows = progressRows(db, profileId);
  const relevant = rows.filter((entry) => entry.goal_id === goalId);
  let pending = false;
  for (const entry of rows) {
    if (entry.reconciled_at) continue;
    const p = JSON.parse(entry.payload) as Progress;
    if (p.generation !== view.accountGeneration) continue;
    const pin = JSON.parse(entry.goal_payload) as Pin;
    const source = readCraftSource(
      db,
      profileId,
      p.actor === view.input.request.actor && p.discipline === view.input.request.discipline
        ? view.input.request
        : pin.request,
      Date.now(),
      false,
    );
    const latest = (name: string) =>
      source.coverage.some(
        (c) => c.source === name && c.state === "fresh" && (c.at ?? "") > entry.confirmed_at,
      );
    const inventoryNew = [
      "Selected character bags",
      "Bank",
      "Material storage",
      "Shared inventory",
    ].every(latest);
    const ratingNew =
      latest("Discipline rating") &&
      (source.input.rating ?? -1) >= (p.reportedRating ?? p.minimumRating);
    const unlockNew =
      p.discover.length === 0 ||
      ((latest("Account recipe unlocks") || latest("Character recipe list")) &&
        p.discover.every((id) => source.input.known.has(id)));
    if (
      progressSuperseded(source.coverage, Date.parse(entry.confirmed_at), p.discover.length > 0) ||
      (((!p.consumed.length && !p.output) || inventoryNew) &&
        source.observation !== p.observation &&
        ratingNew &&
        unlockNew &&
        p.consumed.every(([id, remaining]) => available(source, id) <= remaining) &&
        (!p.output || available(source, p.output[0]) >= p.output[1]))
    ) {
      db.prepare(
        "UPDATE craft_confirmations SET reconciled_at = ? WHERE goal_id = ? AND revision = ? AND reconciled_at IS NULL",
      ).run(new Date().toISOString(), entry.goal_id, entry.revision);
      continue;
    }
    if (entry.goal_id === goalId) pending = true;
  }
  const consumed = new Set(
    view.plan.primary?.actions
      .filter((a) => a.tag === "Owned" || a.tag === "Retrieve")
      .map((a) => a.itemId),
  );
  const otherBatches = consumed.size
    ? (db
        .prepare(
          `SELECT b.payload FROM craft_batches b JOIN insight_goals g ON g.id = b.goal_id
    WHERE g.profile_id = ? AND g.pinned = 1 AND b.goal_id <> ? AND b.issued_at > ?
    AND NOT EXISTS(SELECT 1 FROM craft_confirmations c WHERE c.goal_id = b.goal_id AND c.revision = b.revision)`,
        )
        .all(profileId, goalId, new Date(Date.now() - 15 * 60_000).toISOString()) as {
        payload: string;
      }[])
    : [];
  const conflict = otherBatches.some((other) => {
    const p = JSON.parse(other.payload) as Progress;
    return p.generation === view.accountGeneration && p.consumed.some(([id]) => consumed.has(id));
  });
  return {
    count: relevant.length,
    pending,
    conflict,
    reportedRating: relevant.length
      ? (JSON.parse(relevant[0].payload) as Progress).reportedRating
      : null,
  };
}

function progressFor(view: CraftView): Progress | null {
  const batch = view.plan.primary;
  if (!batch || (!batch.crafts && !batch.purchasedOutput)) return null;
  const request = view.input.request;
  const consumed = new Map<number, number>();
  const discover = new Set<number>();
  for (const action of batch.actions) {
    if ((action.tag === "Discover" || action.tag === "Learn recipe") && action.recipeId != null)
      discover.add(action.recipeId);
    if (
      (action.tag === "Owned" || action.tag === "Retrieve") &&
      action.itemId != null &&
      !(request.intent === "item" && action.itemId === batch.recipe.outputItemId)
    ) {
      consumed.set(action.itemId, (consumed.get(action.itemId) ?? 0) + action.count);
    }
  }
  return {
    actor: request.actor,
    discipline: request.discipline,
    generation: view.accountGeneration,
    consumed: [...consumed].map(([id, used]) => [id, Math.max(0, available(view, id) - used)]),
    discover: [...discover],
    minimumRating: batch.rating,
    reportedRating: null,
    observation: view.observation,
    output:
      request.intent === "item" ||
      (!consumed.size && !discover.size && batch.rating === view.input.rating)
        ? [
            batch.recipe.outputItemId,
            available(view, batch.recipe.outputItemId) +
              batch.recipe.outputCount * batch.crafts +
              batch.purchasedOutput,
          ]
        : null,
  };
}

export function issueBatch(db: DatabaseSync, goalId: string, view: CraftView) {
  const payload = progressFor(view);
  if (!view.revision || !payload) return;
  db.prepare(
    `INSERT INTO craft_batches (goal_id, revision, payload, issued_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(goal_id, revision) DO NOTHING`,
  ).run(goalId, view.revision, JSON.stringify(payload), new Date().toISOString());
  db.prepare(
    `DELETE FROM craft_batches WHERE goal_id = ? AND revision NOT IN (
    SELECT revision FROM craft_batches WHERE goal_id = ? ORDER BY issued_at DESC LIMIT 8
  )`,
  ).run(goalId, goalId);
}

export async function confirmCraftBatch(
  db: DatabaseSync,
  profileId: string,
  id: string,
  revision: string,
  reportedRating: number | null,
  loadPlan: typeof planForProfile = planForProfile,
) {
  const goal = listInsightGoals(db, profileId).find((row) => row.id === id);
  const pin = goal && readCraftPin(goal);
  if (!pin) throw new ProfileError("Pinned craft goal not found.", 404);
  const exists = () =>
    db
      .prepare("SELECT 1 FROM craft_confirmations WHERE goal_id = ? AND revision = ?")
      .get(id, revision);
  if (exists()) return { recorded: true, retry: true };
  const view = await loadPlan(db, profileId, pin.request);
  if (exists()) return { recorded: true, retry: true };
  const issued = db
    .prepare("SELECT payload, issued_at FROM craft_batches WHERE goal_id = ? AND revision = ?")
    .get(id, revision) as { payload: string; issued_at: string } | undefined;
  const progress =
    view.revision === revision
      ? progressFor(view)
      : issued
        ? (JSON.parse(issued.payload) as Progress)
        : null;
  if (pin.generation !== view.accountGeneration || !progress || view.changed || !view.hasActor) {
    throw new ProfileError("The batch changed. Open the latest plan before confirming.", 409);
  }
  if (
    view.revision !== revision &&
    issued &&
    progressRows(db, profileId).some((row) => row.confirmed_at >= issued.issued_at)
  ) {
    throw new ProfileError(
      "Another batch was confirmed after this plan was shown. Use the latest batch.",
      409,
    );
  }
  progress.reportedRating = reportedRating;
  db.prepare(
    `INSERT INTO craft_confirmations (goal_id, revision, payload, confirmed_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(goal_id, revision) DO NOTHING`,
  ).run(id, revision, JSON.stringify(progress), new Date().toISOString());
  return { recorded: true, retry: false };
}
