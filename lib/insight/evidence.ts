import type { DatabaseSync } from "node:sqlite";
import guide from "@/lib/armorsmith-catalog.json";
import { xpKind } from "@/lib/craft-xp";
import { RECIPE_SCHEMA } from "@/lib/recipes";
import { type Listing } from "@/lib/insight/batch";
import { CRAFTING_DISCIPLINES, INSIGHT_RECIPES, type CatalogRecipe } from "@/lib/insight/catalog";

type Cached = { payload: string; checked_at: string };
const PUBLIC = "https://api.guildwars2.com/v2";
const HOUR = 3600_000;
const pending = new Map<string, Promise<unknown>>();

async function publicData(path: string) {
  const running = pending.get(path);
  if (running) return running;
  const job = (async () => {
    try {
      const response = await fetch(`${PUBLIC}/${path}`, {
        headers: { "X-Schema-Version": RECIPE_SCHEMA, "Accept-Language": "en" },
        cache: "no-store",
        signal: AbortSignal.timeout(2500),
      });
      return response.ok ? ((await response.json()) as unknown) : null;
    } catch {
      return null;
    }
  })().finally(() => pending.delete(path));
  pending.set(path, job);
  return job;
}

function read(db: DatabaseSync, kind: string, id: number) {
  const row = db
    .prepare("SELECT payload, checked_at FROM craft_evidence WHERE kind = ? AND resource_id = ?")
    .get(kind, id) as Cached | undefined;
  if (!row) return null;
  try {
    return { data: JSON.parse(row.payload) as unknown, at: row.checked_at };
  } catch {
    return null;
  }
}

function write(db: DatabaseSync, kind: string, id: number, data: unknown, at: string) {
  db.prepare(
    `INSERT INTO craft_evidence (kind, resource_id, payload, checked_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(kind, resource_id) DO UPDATE SET payload=excluded.payload, checked_at=excluded.checked_at
    WHERE craft_evidence.checked_at <= excluded.checked_at`,
  ).run(kind, id, JSON.stringify(data), at);
}

export async function exactProducers(
  db: DatabaseSync,
  ids: number[],
  now: number,
  fetchPublic = publicData,
) {
  const at = new Date(now).toISOString();
  return Promise.all(
    [...new Set(ids)].slice(0, 8).map(async (id) => {
      const old = read(db, "output", id);
      if (old && now - Date.parse(old.at) <= (old.data === null ? 60_000 : 24 * HOUR)) {
        return [id, numberList(old.data)] as const;
      }
      const result = numberList(await fetchPublic(`recipes/search?output=${id}`));
      if (result !== null || !old || old.data === null) write(db, "output", id, result, at);
      return [id, result] as const;
    }),
  );
}

function numberList(value: unknown): number[] | null {
  return Array.isArray(value) && value.every((v) => Number.isSafeInteger(v) && v > 0)
    ? value
    : null;
}

const row = (value: unknown) =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : null;
const positive = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const templates = new Map(INSIGHT_RECIPES.map((r) => [r.id, r]));

export function hydrateRecipes(
  value: unknown,
  items: Map<number, { name: string; rarity: string | null }>,
): CatalogRecipe[] {
  const r = row(value);
  if (
    !r ||
    !positive(r.id) ||
    !positive(r.output_item_id) ||
    !positive(r.output_item_count) ||
    !Number.isInteger(r.min_rating) ||
    typeof r.type !== "string" ||
    !Array.isArray(r.flags) ||
    !Array.isArray(r.ingredients) ||
    !r.ingredients.length ||
    !Array.isArray(r.disciplines)
  )
    return [];
  const output = items.get(r.output_item_id);
  if (!output) return [];
  const ingredients: CatalogRecipe["ingredients"] = [];
  for (const raw of r.ingredients) {
    const i = row(raw);
    if (i?.type !== "Item" || !positive(i.id) || !positive(i.count)) return [];
    ingredients.push({
      itemId: i.id,
      count: i.count,
      name: items.get(i.id)?.name ?? `Item ${i.id}`,
    });
  }
  const base = templates.get(r.id);
  const unlocked = r.flags.includes("AutoLearned")
    ? "automatic"
    : r.flags.includes("LearnedFromItem")
      ? "recipe-sheet"
      : base?.unlock === "discoverable"
        ? "discoverable"
        : "unknown";
  const id = r.id;
  const type = r.type;
  const outputItemId = r.output_item_id;
  const outputCount = r.output_item_count;
  const allowed: unknown[] = r.disciplines;
  return CRAFTING_DISCIPLINES.filter((discipline) => allowed.includes(discipline)).map(
    (discipline) => ({
      id,
      name: output.name,
      discipline,
      minRating: r.min_rating as number,
      type,
      rarity: output.rarity,
      outputItemId,
      outputCount,
      ingredients,
      unlock: unlocked,
      xpKind: xpKind(type, output.rarity),
      sheetItemId: base?.sheetItemId,
      sheetName: base?.sheetName,
      source: `${PUBLIC}/recipes/${id}`,
    }),
  );
}

const guideRecipes = Object.values(guide.recipes);

export async function publicRecipes(
  db: DatabaseSync,
  discipline: string,
  rating: number,
  known: Set<number>,
  stock: Set<number>,
  outputIds: number[],
  now: number,
  desiredId: number | null = null,
  mode: "plan" | "reference" = "plan",
) {
  const checkedAt = new Date(now).toISOString();
  const outputs = await exactProducers(db, outputIds, now);
  const seed =
    mode === "plan" && discipline === "Armorsmith"
      ? guideRecipes.filter(
          (r) =>
            r.minRating <= rating + 10 &&
            r.minRating >= rating - 40 &&
            (r.ingredients.some((i) => stock.has(i.itemId)) || r.minRating >= rating - 25),
        )
      : [];
  // Workshop already indexes uses by input. Treat those IDs as leads only and hydrate before planning.
  const workshop = (mode === "plan" ? [...stock].sort((a, b) => a - b).slice(0, 40) : []).flatMap(
    (id) => {
      const hit = db.prepare("SELECT recipe_ids FROM recipe_inputs WHERE item_id = ?").get(id) as
        { recipe_ids: string } | undefined;
      if (!hit) return [];
      try {
        return (numberList(JSON.parse(hit.recipe_ids)) ?? []).slice(0, 2);
      } catch {
        return [];
      }
    },
  );
  const ids = [
    ...new Set([
      ...(desiredId ? [desiredId] : []),
      ...outputs.flatMap(([, found]) => found ?? []),
      ...seed.map((r) => r.id).sort((a, b) => Number(known.has(b)) - Number(known.has(a))),
      ...workshop,
    ]),
  ].slice(0, 55);
  const old = new Map(ids.map((id) => [id, read(db, "recipe", id)]));
  const missing = ids.filter((id) => {
    const hit = old.get(id);
    return !hit || now - Date.parse(hit.at) > (hit.data === null ? 60_000 : 24 * HOUR);
  });
  if (missing.length) {
    const response = await publicData(`recipes?ids=${missing.join(",")}`);
    const wires = Array.isArray(response) ? response : [];
    for (const id of missing) {
      const found = wires.find((wire) => row(wire)?.id === id);
      if (found || !old.get(id)?.data) write(db, "recipe", id, found ?? null, checkedAt);
    }
  }
  const wire = ids.map((id) => read(db, "recipe", id)?.data).filter(Boolean);
  const items = new Map<number, { name: string; rarity: string | null }>(
    Object.values(guide.items).map((i) => [i.id, { name: i.name, rarity: i.rarity }]),
  );
  const requested = new Set<number>();
  for (const entry of wire) {
    const r = row(entry);
    if (positive(r?.output_item_id)) requested.add(r.output_item_id);
    if (Array.isArray(r?.ingredients))
      for (const i of r.ingredients) {
        if (row(i)?.type === "Item" && positive(row(i)?.id)) requested.add(row(i)!.id as number);
      }
  }
  for (const id of requested) {
    const hit = row(read(db, "item", id)?.data);
    if (typeof hit?.name === "string")
      items.set(id, { name: hit.name, rarity: typeof hit.rarity === "string" ? hit.rarity : null });
  }
  const contents = [...requested]
    .filter((id) => !items.has(id) && !read(db, "item", id))
    .slice(0, 150);
  if (contents.length) {
    const result = await publicData(`items?ids=${contents.join(",")}`);
    if (Array.isArray(result))
      for (const item of result) {
        const i = row(item);
        if (positive(i?.id) && typeof i.name === "string") {
          const data = { name: i.name, rarity: typeof i.rarity === "string" ? i.rarity : null };
          items.set(i.id, data);
          write(db, "item", i.id, data, checkedAt);
        }
      }
  }
  const recipes = wire
    .flatMap((r) => hydrateRecipes(r, items))
    .filter((r) => r.discipline === discipline);
  const status = new Map<number, string>();
  for (const [id, found] of outputs) {
    status.set(
      id,
      found === null
        ? "Exact-output lookup unavailable."
        : found.length === 0
          ? "No producer in the public recipe index; check other acquisition sources."
          : recipes.some((recipe) => recipe.outputItemId === id)
            ? "A producer is indexed but cannot complete this route."
            : "Exact producer IDs exist, but no eligible item-only record was hydrated for this station.",
    );
  }
  return { recipes, status };
}

export async function sellListings(db: DatabaseSync, ids: number[], now: number) {
  const unique = [...new Set(ids)].slice(0, 24);
  const missing = unique.filter((id) => {
    const old = read(db, "listing", id);
    return !old || now - Date.parse(old.at) > (old.data === null ? 45_000 : 120_000);
  });
  if (missing.length) {
    const result = await publicData(`commerce/listings?ids=${missing.join(",")}`);
    const rows = Array.isArray(result) ? result : [];
    for (const id of missing) {
      const sellers = row(rows.find((entry) => row(entry)?.id === id))?.sells;
      const offers = Array.isArray(sellers)
        ? sellers.flatMap((entry) => {
            const tier = row(entry);
            return positive(tier?.quantity) && positive(tier.unit_price)
              ? [{ count: tier.quantity, copper: tier.unit_price }]
              : [];
          })
        : null;
      if (offers || !read(db, "listing", id)?.data)
        write(db, "listing", id, offers, new Date(now).toISOString());
    }
  }
  const listings = new Map<number, Listing>();
  for (const id of unique) {
    const hit = read(db, "listing", id);
    if (hit && Array.isArray(hit.data))
      listings.set(id, { checkedAt: hit.at, offers: hit.data as Listing["offers"] });
  }
  return listings;
}
