import type { DatabaseSync } from "node:sqlite";
import type { InventoryItem } from "@/lib/view";
import {
  refinementViews,
  type CatalogName,
  type RefinementView,
  type StoredRecipe,
} from "@/lib/refinements";
import { loadCatalog, saveCatalogItems } from "@/lib/snapshots";

const GW2_API = "https://api.guildwars2.com";
export const RECIPE_SCHEMA = "2022-03-09T02:00:00.000Z";
const SEARCH_LIMIT = 6;
const PER_VIEW = 24;

export type RefinementBoard = {
  rows: RefinementView[];
  pending: number;
  truncated: boolean;
};

export async function loadRefinements(
  db: DatabaseSync,
  items: InventoryItem[],
  ownedOverride?: Map<number, number>,
  lookupBudget = SEARCH_LIMIT * 2,
): Promise<RefinementBoard> {
  const owned = ownedOverride ?? new Map<number, number>();
  const seeds: number[] = [];
  for (const item of items) {
    const count = ownedOverride
      ? (ownedOverride.get(item.id) ?? ownedCount(item))
      : ownedCount(item);
    if (!ownedOverride && count > 0) owned.set(item.id, count);
    if (count <= 0 && (ownedOverride?.get(item.id) ?? 0) <= 0) continue;
    if (isMaterial(item)) seeds.push(item.id);
  }
  if (seeds.length === 0) return { rows: [], pending: 0, truncated: false };

  let pending = 0;
  const recipeIds = new Set<number>();
  // Limit cold lookups to two waves per visit. Cached materials always participate.
  let budget = lookupBudget;
  await mapPool(seeds, SEARCH_LIMIT, async (itemId) => {
    const cached = readInput(db, itemId);
    if (cached === null && budget-- <= 0) {
      pending++;
      return;
    }
    const ids = cached ?? (await searchInput(itemId));
    if (ids === null) {
      pending += 1;
      return;
    }
    if (cached === null) writeInput(db, itemId, ids);
    for (const id of ids) recipeIds.add(id);
  });

  await ensureRecipes(db, [...recipeIds]);
  const recipes = readRecipes(db, [...recipeIds]);
  const catalogIds = new Set<number>(seeds);
  for (const recipe of recipes) {
    catalogIds.add(recipe.outputId);
    for (const ingredient of recipe.ingredients) catalogIds.add(ingredient.itemId);
  }
  const catalog = await ensureCatalog(db, [...catalogIds]);
  const views = refinementViews(recipes, owned, catalog);
  const ready = views.filter((row) => row.kind === "refinement" && row.canMake > 0);
  const short = views
    .filter((row) => row.kind === "refinement" && row.canMake === 0)
    .sort((a, b) => shortTotal(a) - shortTotal(b) || a.outputName.localeCompare(b.outputName));
  const combinations = views.filter((row) => row.kind === "combination");
  const seen = new Set<number>();
  const rows = [
    ...ready.slice(0, PER_VIEW),
    ...short.slice(0, PER_VIEW),
    ...combinations.slice(0, PER_VIEW),
  ].filter((row) => {
    if (seen.has(row.recipeId)) return false;
    seen.add(row.recipeId);
    return true;
  });
  return {
    rows,
    pending,
    truncated: ready.length > PER_VIEW || short.length > PER_VIEW || combinations.length > PER_VIEW,
  };
}

function shortTotal(row: RefinementView) {
  return row.ingredients.reduce((sum, ingredient) => sum + ingredient.short, 0);
}

function ownedCount(item: InventoryItem) {
  const parts = [item.bags, item.bank, item.materials, item.shared];
  if (parts.every((part) => part === null)) return 0;
  let total = 0;
  for (const part of parts) total += part ?? 0;
  return total;
}

function isMaterial(item: InventoryItem) {
  return (
    (item.materials ?? 0) > 0 ||
    item.itemType === "CraftingMaterial" ||
    /\b(shards?|fragments?)\b/i.test(item.name)
  );
}

function readInput(db: DatabaseSync, itemId: number) {
  const row = db.prepare("SELECT recipe_ids FROM recipe_inputs WHERE item_id = ?").get(itemId) as
    { recipe_ids: string } | undefined;
  if (!row) return null;
  try {
    const parsed = JSON.parse(row.recipe_ids) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is number => typeof id === "number");
  } catch {
    return [];
  }
}

function writeInput(db: DatabaseSync, itemId: number, ids: number[]) {
  db.prepare(
    `INSERT INTO recipe_inputs (item_id, recipe_ids, checked_at) VALUES (?, ?, ?)
     ON CONFLICT(item_id) DO UPDATE SET recipe_ids = excluded.recipe_ids, checked_at = excluded.checked_at`,
  ).run(itemId, JSON.stringify(ids), new Date().toISOString());
}

async function searchInput(itemId: number) {
  try {
    const response = await fetch(`${GW2_API}/v2/recipes/search?input=${itemId}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 404) return [];
    if (!response.ok) return null;
    const data = (await response.json()) as unknown;
    if (!Array.isArray(data)) return [];
    return data.filter((id): id is number => typeof id === "number");
  } catch {
    return null;
  }
}

async function ensureRecipes(db: DatabaseSync, ids: number[]) {
  const cached = db.prepare("SELECT id FROM recipe_records WHERE id = ?");
  const missing = ids.filter((id) => !cached.get(id));
  for (let index = 0; index < missing.length; index += 100) {
    const chunk = missing.slice(index, index + 100);
    const parsed = await fetchRecipes(chunk);
    const insert = db.prepare(
      `INSERT INTO recipe_records (id, type, output_id, output_count, ingredients) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         type = excluded.type,
         output_id = excluded.output_id,
         output_count = excluded.output_count,
         ingredients = excluded.ingredients`,
    );
    for (const recipe of parsed) {
      insert.run(
        recipe.id,
        recipe.type,
        recipe.outputId,
        recipe.outputCount,
        JSON.stringify(recipe.ingredients),
      );
    }
  }
}

async function fetchRecipes(ids: number[]) {
  if (ids.length === 0) return [];
  try {
    const response = await fetch(`${GW2_API}/v2/recipes?ids=${ids.join(",")}`, {
      headers: { "X-Schema-Version": RECIPE_SCHEMA },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return [];
    const data = (await response.json()) as unknown;
    if (!Array.isArray(data)) return [];
    return data.flatMap((entry) => {
      const recipe = parseRecipe(entry);
      return recipe ? [recipe] : [];
    });
  } catch {
    return [];
  }
}

function parseRecipe(entry: unknown): StoredRecipe | null {
  if (!entry || typeof entry !== "object") return null;
  const row = entry as Record<string, unknown>;
  if (
    typeof row.id !== "number" ||
    typeof row.type !== "string" ||
    typeof row.output_item_id !== "number"
  )
    return null;
  if (!Array.isArray(row.ingredients)) return null;
  const ingredients: StoredRecipe["ingredients"] = [];
  for (const ingredient of row.ingredients) {
    if (!ingredient || typeof ingredient !== "object") return null;
    const item = ingredient as { type?: unknown; id?: unknown; item_id?: unknown; count?: unknown };
    const id = item.type === "Item" ? item.id : item.type == null ? item.item_id : null;
    if (typeof id !== "number" || typeof item.count !== "number" || item.count <= 0) return null;
    ingredients.push({ itemId: id, count: item.count });
  }
  if (ingredients.length === 0) return null;
  return {
    id: row.id,
    type: row.type,
    outputId: row.output_item_id,
    outputCount:
      typeof row.output_item_count === "number" && row.output_item_count > 0
        ? row.output_item_count
        : 1,
    ingredients,
  };
}

function readRecipes(db: DatabaseSync, ids: number[]) {
  const lookup = db.prepare(
    "SELECT id, type, output_id, output_count, ingredients FROM recipe_records WHERE id = ?",
  );
  const recipes: StoredRecipe[] = [];
  for (const id of ids) {
    const row = lookup.get(id) as
      | { id: number; type: string; output_id: number; output_count: number; ingredients: string }
      | undefined;
    if (!row) continue;
    try {
      const ingredients = JSON.parse(row.ingredients) as StoredRecipe["ingredients"];
      if (!Array.isArray(ingredients) || ingredients.length === 0) continue;
      recipes.push({
        id: row.id,
        type: row.type,
        outputId: row.output_id,
        outputCount: row.output_count,
        ingredients,
      });
    } catch {
      continue;
    }
  }
  return recipes;
}

async function ensureCatalog(db: DatabaseSync, ids: number[]) {
  return namesFrom(await ensureItems(db, ids));
}

/** Load catalog rows for these items, fetching and caching any that are missing. */
export async function ensureItems(db: DatabaseSync, ids: number[]) {
  const known = loadCatalog(db, ids);
  const missing = [...new Set(ids)].filter((id) => !known.has(id));
  if (missing.length === 0) return known;
  const fetched: Parameters<typeof saveCatalogItems>[1] = [];
  for (let index = 0; index < missing.length; index += 100) {
    const chunk = missing.slice(index, index + 100);
    try {
      const response = await fetch(`${GW2_API}/v2/items?ids=${chunk.join(",")}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) continue;
      const data = (await response.json()) as unknown;
      if (!Array.isArray(data)) continue;
      for (const entry of data) {
        if (!entry || typeof entry !== "object") continue;
        const row = entry as Record<string, unknown>;
        if (typeof row.id !== "number" || typeof row.name !== "string") continue;
        fetched.push({
          id: row.id,
          name: row.name,
          icon: typeof row.icon === "string" ? row.icon : null,
          rarity: typeof row.rarity === "string" ? row.rarity : null,
          description: typeof row.description === "string" ? row.description : null,
          itemType: typeof row.type === "string" ? row.type : null,
          vendorValue: typeof row.vendor_value === "number" ? row.vendor_value : 0,
          flags: Array.isArray(row.flags)
            ? row.flags.filter((flag): flag is string => typeof flag === "string")
            : [],
        });
      }
    } catch {
      continue;
    }
  }
  if (fetched.length > 0) saveCatalogItems(db, fetched);
  return loadCatalog(db, ids);
}

function namesFrom(catalog: ReturnType<typeof loadCatalog>) {
  const names = new Map<number, CatalogName>();
  for (const [id, item] of catalog) names.set(id, { name: item.name, icon: item.icon });
  return names;
}

async function mapPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  if (items.length === 0) return;
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = index;
      index += 1;
      await fn(items[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}
