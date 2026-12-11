import type { DatabaseSync } from "node:sqlite";
import { CRAFTING_DISCIPLINES, INSIGHT_RECIPES, type CatalogRecipe } from "@/lib/insight/catalog";
import { hydrateRecipes } from "@/lib/insight/evidence";
import { RECIPE_SCHEMA } from "@/lib/recipes";

const REFRESH_INTERVAL = 7 * 24 * 60 * 60_000;
const RETRY_INTERVAL = 10 * 60_000;
const CHUNK = 150;
const LIMIT = 40;
const normalize = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase();
const positive = (id: unknown): id is number =>
  typeof id === "number" && Number.isSafeInteger(id) && id > 0;
const record = (input: unknown) =>
  input && typeof input === "object" ? (input as Record<string, unknown>) : null;

export type GoalRecipe = Pick<
  CatalogRecipe,
  "id" | "name" | "outputItemId" | "outputCount" | "minRating" | "type" | "unlock"
>;
type State = { attempted_at: number; imported_at: number | null; excluded: number; failed: number };
type FetchPublic = (path: string) => Promise<unknown>;
type Item = { name: string; rarity: string | null };

export const isDiscipline = (value: string): value is CatalogRecipe["discipline"] =>
  CRAFTING_DISCIPLINES.some((discipline) => discipline === value);

export function disciplineGoalId(value: unknown): number | null {
  if (value === undefined || value === "") return 0;
  if (value === "trapper") return 9796;
  return typeof value === "string" && /^\d+$/.test(value) && Number.isSafeInteger(Number(value))
    ? Number(value)
    : null;
}

export function goalRecipe({
  id,
  name,
  outputItemId,
  outputCount,
  minRating,
  type,
  unlock,
}: CatalogRecipe): GoalRecipe {
  return { id, name, outputItemId, outputCount, minRating, type, unlock };
}

export function disciplineRecipe(
  db: DatabaseSync,
  discipline: string,
  id: number,
): CatalogRecipe | null {
  const curated = INSIGHT_RECIPES.find(
    (recipe) => recipe.id === id && recipe.discipline === discipline,
  );
  if (curated) return curated;
  const hit = db
    .prepare("SELECT payload FROM discipline_goal_recipes WHERE discipline = ? AND recipe_id = ?")
    .get(discipline, id) as { payload: string } | undefined;
  return hit ? (JSON.parse(hit.payload) as CatalogRecipe) : null;
}

function state(db: DatabaseSync) {
  return db
    .prepare(
      "SELECT attempted_at, imported_at, excluded, failed FROM discipline_goal_catalog_state WHERE id = 1",
    )
    .get() as State | undefined;
}

export function goalCatalogDue(db: DatabaseSync, now = Date.now()) {
  const previous = state(db);
  return (
    !previous ||
    ((previous.imported_at === null || previous.imported_at <= now - REFRESH_INTERVAL) &&
      previous.attempted_at <= now - RETRY_INTERVAL)
  );
}

export function findGoalRecipes(
  db: DatabaseSync,
  discipline: string,
  query: string,
  rating: number,
) {
  const search = normalize(query).slice(0, 100);
  const parsedId = /^#?\d+$/.test(search) ? Number(search.replace("#", "")) : 0;
  const exactId = positive(parsedId) ? parsedId : 0;
  const terms = search.split(/\s+/).filter(Boolean).slice(0, 8);
  const station = state(db);
  const rank = Number.isInteger(rating) && rating >= 0 && rating <= 500 ? rating : 0;
  const predicate = exactId
    ? "recipe_id = ?"
    : terms.length
      ? terms.map(() => "instr(search_name, ?) > 0").join(" AND ")
      : "1";
  const rows = db
    .prepare(
      `SELECT payload FROM discipline_goal_recipes WHERE discipline = ? AND (${predicate})
    ORDER BY search_name <> ?, min_rating > ?, CASE WHEN min_rating <= ? THEN -min_rating ELSE min_rating END,
      search_name, recipe_id LIMIT ?`,
    )
    .all(discipline, ...(exactId ? [exactId] : terms), search, rank, rank, LIMIT + 1) as {
    payload: string;
  }[];
  const recipes = new Map<number, GoalRecipe>(
    rows.map(({ payload }) => {
      const option = goalRecipe(JSON.parse(payload) as CatalogRecipe);
      return [option.id, option];
    }),
  );
  for (const recipe of INSIGHT_RECIPES) {
    if (
      recipe.discipline !== discipline ||
      (exactId
        ? exactId !== recipe.id
        : !terms.every((term) => normalize(recipe.name).includes(term)))
    )
      continue;
    recipes.set(recipe.id, goalRecipe(recipe));
  }
  const ranked = [...recipes.values()].sort(
    (a, b) =>
      Number(normalize(b.name) === search) - Number(normalize(a.name) === search) ||
      Number(a.minRating > rank) - Number(b.minRating > rank) ||
      (a.minRating <= rank ? b.minRating - a.minRating : a.minRating - b.minRating) ||
      normalize(a.name).localeCompare(normalize(b.name)) ||
      a.id - b.id,
  );
  return {
    recipes: ranked.slice(0, LIMIT),
    more: ranked.length > LIMIT,
    coverage:
      station?.imported_at != null
        ? ("ready" as const)
        : station?.failed
          ? ("unavailable" as const)
          : ("loading" as const),
    excluded: station?.excluded ?? 0,
  };
}

async function fetchPublic(path: string) {
  const resource = path.split("?")[0];
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(`https://api.guildwars2.com/v2/${path}`, {
        headers: { "X-Schema-Version": RECIPE_SCHEMA, "Accept-Language": "en" },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) {
        const data = (await response.json()) as unknown;
        const total = response.headers.get("X-Result-Total");
        if (
          path === resource &&
          (response.status !== 200 ||
            (total !== null && (!Array.isArray(data) || data.length !== Number(total))))
        ) {
          throw new Error(`Incomplete ArenaNet ${resource} index.`);
        }
        return data;
      }
    } catch (error) {
      if (attempt === 2) throw new Error(`ArenaNet ${resource} request failed.`, { cause: error });
      await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
      continue;
    }
    const retryAfter = response.headers.get("Retry-After");
    const delay =
      retryAfter === null
        ? 0
        : /^\d+$/.test(retryAfter)
          ? Number(retryAfter) * 1000
          : Date.parse(retryAfter) - Date.now();
    if (attempt === 2 || (response.status < 500 && response.status !== 429) || delay > 5000) {
      throw new Error(`ArenaNet ${resource} returned HTTP ${response.status}.`);
    }
    await new Promise((resolve) => setTimeout(resolve, Math.max(delay || 0, 750 * (attempt + 1))));
  }
}

async function idsFrom(fetcher: FetchPublic, resource: string) {
  const data = await fetcher(resource);
  if (
    !Array.isArray(data) ||
    data.length === 0 ||
    !data.every(positive) ||
    new Set(data).size !== data.length
  ) {
    throw new Error(`Invalid ArenaNet ${resource} index.`);
  }
  return data as number[];
}

async function batches(fetcher: FetchPublic, resource: string, ids: number[]) {
  let next = 0;
  let failure: Error | undefined;
  const results: Record<string, unknown>[] = [];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (!failure && next < ids.length) {
        const start = next;
        next += CHUNK;
        const chunk = ids.slice(start, start + CHUNK);
        try {
          const values = await fetcher(`${resource}?ids=${chunk.join(",")}`);
          const expected = new Set(chunk);
          if (!Array.isArray(values)) throw new Error(`Invalid ArenaNet ${resource} batch.`);
          for (const value of values) {
            const entry = record(value);
            if (!entry || !positive(entry.id) || !expected.delete(entry.id))
              throw new Error(`Unexpected ArenaNet ${resource} record.`);
            results.push(entry);
          }
          if (expected.size) throw new Error(`Incomplete ArenaNet ${resource} batch.`);
        } catch (error) {
          failure =
            error instanceof Error ? error : new Error(`Unable to load ArenaNet ${resource}.`);
        }
      }
    }),
  );
  if (failure) throw failure;
  return results;
}

export async function refreshGoalCatalog(
  db: DatabaseSync,
  {
    now = Date.now(),
    fetcher = fetchPublic,
    force = false,
  }: { now?: number; fetcher?: FetchPublic; force?: boolean } = {},
) {
  // Claim the refresh before the first await, including when a CLI and the server share a DB.
  // A stale claim can be retried, but an older importer cannot publish over its replacement.
  const claim = db
    .prepare(
      `INSERT INTO discipline_goal_catalog_state (id, attempted_at) VALUES (1, ?)
    ON CONFLICT(id) DO UPDATE SET attempted_at = excluded.attempted_at, failed = 0
    WHERE (attempted_at <= ? OR (? = 1 AND failed = 1)) AND (? = 1 OR imported_at IS NULL OR imported_at <= ?)`,
    )
    .run(now, now - RETRY_INTERVAL, force ? 1 : 0, force ? 1 : 0, now - REFRESH_INTERVAL);
  if (!claim.changes) return null;

  try {
    const recipeIds = await idsFrom(fetcher, "recipes");
    const wires = await batches(fetcher, "recipes", recipeIds);
    const wanted = new Set<number>();
    for (const wire of wires) {
      if (positive(wire.output_item_id)) wanted.add(wire.output_item_id);
      if (Array.isArray(wire.ingredients))
        for (const ingredient of wire.ingredients) {
          const r = record(ingredient);
          if (r?.type === "Item" && positive(r.id)) wanted.add(r.id);
        }
    }
    const itemIds = (await idsFrom(fetcher, "items")).filter((id) => wanted.has(id));
    const items = new Map<number, Item>();
    for (const item of await batches(fetcher, "items", itemIds)) {
      // Some records in the public item index do not have a usable display name.
      // These are not searchable outputs; missing ingredient names fall back to their IDs.
      if (!positive(item.id) || typeof item.name !== "string" || !item.name.trim()) continue;
      items.set(item.id, {
        name: item.name,
        rarity: typeof item.rarity === "string" ? item.rarity : null,
      });
    }
    const recipes = wires.flatMap((wire) => hydrateRecipes(wire, items));
    if (!recipes.length) throw new Error("No usable discipline recipes returned.");
    const excluded = recipeIds.length - new Set(recipes.map((recipe) => recipe.id)).size;

    db.exec("BEGIN IMMEDIATE");
    try {
      if (state(db)?.attempted_at !== now) {
        db.exec("ROLLBACK");
        return null;
      }
      db.exec("DELETE FROM discipline_goal_recipes");
      const add =
        db.prepare(`INSERT INTO discipline_goal_recipes (discipline, recipe_id, search_name, min_rating, payload)
        VALUES (?, ?, ?, ?, ?)`);
      for (const recipe of recipes) {
        add.run(
          recipe.discipline,
          recipe.id,
          normalize(recipe.name),
          recipe.minRating,
          JSON.stringify(recipe),
        );
      }
      db.prepare(
        "UPDATE discipline_goal_catalog_state SET imported_at = ?, excluded = ?, failed = 0 WHERE id = 1",
      ).run(now, excluded);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return { recipes: recipes.length, excluded };
  } catch (error) {
    db.prepare(
      "UPDATE discipline_goal_catalog_state SET failed = 1 WHERE id = 1 AND attempted_at = ?",
    ).run(now);
    throw error;
  }
}
