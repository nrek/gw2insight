import type { DatabaseSync } from "node:sqlite";
import { INSIGHT_RECIPES, type CatalogRecipe } from "@/lib/insight/catalog";
import { FORGE_CATALOG } from "@/lib/insight/forge";
import type { MaterialProgress } from "@/lib/insight/material-progress";
import { pricesFor } from "@/lib/prices";

export type IngredientNode = {
  itemId: number;
  name: string;
  /** Units needed for one craft of the card's recipe. */
  need: number;
  have: number;
  short: number;
  /** Lowest trading post sell listing in copper; null when the item is short but not listed. */
  sell: number | null;
  /** The maker that expanded this node, for the shared drill-down's evidence line and recipe popover. */
  recipe: {
    source: string;
    crafts: number;
    yield: number;
    suppliedCrafts: number;
    note?: string;
  } | null;
  children: IngredientNode[];
};

export type TreeRoot = {
  recipeId: number | string;
  ingredients: Array<{ itemId: number; name: string; need: number }>;
  /** Allocate one shared stock pool and expand only deficits along this route. */
  plan?: (itemId: number) => Maker | null;
};

type Maker = {
  id: number | string;
  discipline?: string;
  minRating: number;
  outputCount: number;
  ingredients: Array<{ itemId: number; name: string; count: number }>;
  source: string;
};

const MAX_DEPTH = 6;
const SCAN = 40;

/**
 * Expand each card's ingredients down to raw leaves. A child recipe is the
 * indexed or curated crafting recipe with the lowest rating that outputs the
 * ingredient, or failing that a deterministic Mystic Forge catalog entry;
 * needs scale by whole crafts of that recipe. Only short items are priced,
 * with the lowest trading post sell listing.
 */
export async function ingredientTrees(
  db: DatabaseSync,
  rows: TreeRoot[],
  counts: Map<number, number>,
  quote = (ids: number[]) => pricesFor(db, ids),
): Promise<Map<number | string, IngredientNode[]>> {
  const lookup = new Map<number, Maker | null>();
  const trees = new Map<number | string, IngredientNode[]>();
  for (const row of rows) {
    // Reserve final slots before expanding subrecipes (e.g. Eternity also needs dust).
    const stock = row.plan ? new Map(counts) : counts;
    const reserved = row.ingredients.map(({ itemId, need }) =>
      row.plan ? take(stock, itemId, need) : undefined,
    );
    trees.set(
      row.recipeId,
      row.ingredients.map((ingredient, index) =>
        node(
          db,
          lookup,
          stock,
          ingredient.itemId,
          ingredient.name,
          ingredient.need,
          new Set([row.recipeId]),
          1,
          row.plan,
          reserved[index],
        ),
      ),
    );
  }
  const shorts = new Set<number>();
  for (const roots of trees.values())
    walk(roots, (entry) => {
      if (entry.short > 0) shorts.add(entry.itemId);
    });
  if (shorts.size > 0) {
    const prices = await quote([...shorts]);
    for (const roots of trees.values())
      walk(roots, (entry) => {
        if (entry.short > 0) entry.sell = prices.get(entry.itemId)?.sell ?? null;
      });
  }
  return trees;
}

function take(stock: Map<number, number>, id: number, need: number) {
  const available = stock.get(id) ?? 0;
  const used = Math.min(available, need);
  stock.set(id, available - used);
  return used;
}

function node(
  db: DatabaseSync,
  lookup: Map<number, Maker | null>,
  counts: Map<number, number>,
  itemId: number,
  name: string,
  need: number,
  ancestors: Set<number | string>,
  depth: number,
  plan?: TreeRoot["plan"],
  reserved?: number,
): IngredientNode {
  const have = reserved ?? (plan ? take(counts, itemId, need) : (counts.get(itemId) ?? 0));
  const base: IngredientNode = {
    itemId,
    name,
    need,
    have,
    short: Math.max(0, need - have),
    sell: null,
    recipe: null,
    children: [],
  };
  if (depth >= MAX_DEPTH || (plan && !base.short)) return base;
  const recipe = plan?.(itemId) ?? recipeForOutput(db, lookup, itemId);
  if (!recipe || ancestors.has(recipe.id)) return base;
  // Promotion recipes consume their own output and cannot guarantee a yield.
  if (plan && recipe.ingredients.some((part) => part.itemId === itemId)) return base;
  const crafts = Math.ceil((plan ? base.short : need) / Math.max(1, recipe.outputCount));
  const path = new Set(ancestors).add(recipe.id);
  base.children = recipe.ingredients.map((ingredient) =>
    node(
      db,
      lookup,
      counts,
      ingredient.itemId,
      ingredient.name,
      ingredient.count * crafts,
      path,
      depth + 1,
      plan,
    ),
  );
  base.recipe = {
    source: recipe.source,
    ...(plan
      ? {
          note: recipe.discipline
            ? `${recipe.discipline} · Rating ${recipe.minRating}`
            : "Mystic Forge",
        }
      : {}),
    crafts,
    yield: recipe.outputCount,
    suppliedCrafts: base.children.length
      ? Math.min(...base.children.map((child) => Math.floor(child.have / (child.need / crafts))))
      : 0,
  };
  return base;
}

/**
 * The lowest-rating crafting recipe producing this item, from the public index
 * plus the curated catalog; a deterministic Mystic Forge entry is the fallback.
 */
function recipeForOutput(
  db: DatabaseSync,
  lookup: Map<number, Maker | null>,
  itemId: number,
): Maker | null {
  const cached = lookup.get(itemId);
  if (cached !== undefined) return cached;
  const indexed = (
    db
      .prepare(
        "SELECT payload FROM discipline_goal_recipes WHERE payload LIKE ? GROUP BY recipe_id LIMIT ?",
      )
      .all(`%"outputItemId":${itemId}%`, SCAN) as { payload: string }[]
  ).map(({ payload }) => JSON.parse(payload) as CatalogRecipe);
  const makers: Maker[] = [...indexed, ...INSIGHT_RECIPES]
    .filter((recipe) => recipe.outputItemId === itemId && recipe.ingredients.length > 0)
    .sort((a, b) => a.minRating - b.minRating || a.id - b.id);
  const found = makers[0] ?? forgeMaker(itemId);
  lookup.set(itemId, found);
  return found;
}

function forgeMaker(itemId: number): Maker | null {
  const entry = FORGE_CATALOG.find(
    (recipe) => !recipe.random && recipe.outputItemId === itemId && recipe.slots.length > 0,
  );
  if (!entry) return null;
  return {
    id: `forge:${entry.id}`,
    minRating: 0,
    outputCount: 1,
    ingredients: entry.slots.map((slot) => ({
      itemId: slot.itemId,
      name: slot.name,
      count: slot.count,
    })),
    source: entry.source,
  };
}

/**
 * The shared drill-down row shape (goal cards' material progress), from one
 * workshop tree node: stock caps at the row's need, a short row carries its
 * trading post quote, and the expanding maker becomes the evidence line.
 */
export function toMaterialProgress(node: IngredientNode): MaterialProgress {
  return {
    itemId: node.itemId,
    name: node.name,
    have: Math.min(node.have, node.need),
    need: node.need,
    partial: false,
    ...(node.recipe ? { recipe: { ...node.recipe, note: node.recipe.note ?? null } } : {}),
    ...(node.short > 0 ? { shortfall: { count: node.short, sell: node.sell } } : {}),
    children: node.children.map(toMaterialProgress),
  };
}

/** Every item id in these trees, for icon and catalog lookups. */
export function treeItemIds(trees: Map<number | string, IngredientNode[]>) {
  const ids = new Set<number>();
  for (const roots of trees.values()) walk(roots, (entry) => ids.add(entry.itemId));
  return [...ids];
}

function walk(nodes: IngredientNode[], visit: (entry: IngredientNode) => void) {
  for (const entry of nodes) {
    visit(entry);
    walk(entry.children, visit);
  }
}
