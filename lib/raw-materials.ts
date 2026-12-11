import type { DatabaseSync } from "node:sqlite";
import { INSIGHT_RECIPES, type CatalogRecipe } from "@/lib/insight/catalog";
import type { RefinementView } from "@/lib/refinements";
import { catalogCoverage } from "@/lib/workshop-craftables";

export type ConversionRow = {
  recipeId: number;
  refinedId: number;
  refinedName: string;
  refinedIcon: string | null;
  yield: number;
  canMake: number;
  inputs: Array<{
    id: number;
    name: string;
    icon: string | null;
    need: number;
    owned: number;
    short: number;
  }>;
  usedIn: { items: Array<{ name: string; outputItemId: number }>; more: number } | null;
};

const SHOWN_USES = 4;
const SCAN = 200;

/**
 * Named recipes that consume this refined item, from the public recipe index
 * (plus the curated catalog). Returns null when nothing is indexed yet so the
 * view can say so instead of implying the item has no uses.
 */
export function consumersFor(db: DatabaseSync, outputItemId: number, excludeRecipeId: number) {
  const indexed = catalogCoverage(db) === "ready";
  const candidates = indexed
    ? (
        db
          .prepare(
            "SELECT payload FROM discipline_goal_recipes WHERE payload LIKE ? GROUP BY recipe_id LIMIT ?",
          )
          .all(`%"itemId":${outputItemId},%`, SCAN) as { payload: string }[]
      ).map(({ payload }) => JSON.parse(payload) as CatalogRecipe)
    : [];
  const names = new Set<string>();
  const verified: CatalogRecipe[] = [];
  for (const recipe of [...candidates, ...INSIGHT_RECIPES]) {
    if (recipe.id === excludeRecipeId || names.has(recipe.name)) continue;
    if (!recipe.ingredients.some((ingredient) => ingredient.itemId === outputItemId)) continue;
    names.add(recipe.name);
    verified.push(recipe);
  }
  if (verified.length === 0) return indexed ? { items: [], more: 0 } : null;
  verified.sort((a, b) => a.minRating - b.minRating || a.name.localeCompare(b.name) || a.id - b.id);
  return {
    items: verified
      .slice(0, SHOWN_USES)
      .map((recipe) => ({ name: recipe.name, outputItemId: recipe.outputItemId })),
    more: Math.max(0, verified.length - SHOWN_USES),
  };
}

/** Raw-to-refined conversions for materials the profile holds, with where each product is used next. */
export function rawMaterialRows(
  db: DatabaseSync,
  views: RefinementView[],
  query: string,
): ConversionRow[] {
  const needle = query.trim().toLowerCase();
  const rows = views
    .filter((view) => view.kind === "refinement")
    .filter(
      (view) =>
        !needle ||
        view.outputName.toLowerCase().includes(needle) ||
        view.ingredients.some((ingredient) => ingredient.name.toLowerCase().includes(needle)),
    )
    .map((view) => ({
      recipeId: view.recipeId,
      refinedId: view.outputId,
      refinedName: view.outputName,
      refinedIcon: view.outputIcon,
      yield: view.outputCount,
      canMake: view.canMake,
      inputs: view.ingredients.map(({ id, name, icon, need, owned, short }) => ({
        id,
        name,
        icon,
        need,
        owned,
        short,
      })),
      usedIn: consumersFor(db, view.outputId, view.recipeId),
    }));
  return rows.sort(
    (a, b) =>
      b.canMake - a.canMake ||
      a.refinedName.localeCompare(b.refinedName) ||
      a.recipeId - b.recipeId,
  );
}
