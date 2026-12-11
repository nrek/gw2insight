export type RecipeIngredient = { itemId: number; count: number };

export type StoredRecipe = {
  id: number;
  type: string;
  outputId: number;
  outputCount: number;
  ingredients: RecipeIngredient[];
};

export type CatalogName = { name: string; icon: string | null };

export type RefinementView = {
  recipeId: number;
  outputId: number;
  outputName: string;
  outputIcon: string | null;
  outputCount: number;
  canMake: number;
  usesShard: boolean;
  kind: "refinement" | "combination";
  ingredients: Array<{
    id: number;
    name: string;
    icon: string | null;
    need: number;
    owned: number;
    short: number;
  }>;
};

const SHARD = /\b(shards?|fragments?)\b/i;

export function refinementViews(
  recipes: StoredRecipe[],
  owned: Map<number, number>,
  catalog: Map<number, CatalogName>,
): RefinementView[] {
  const rows: RefinementView[] = [];
  for (const recipe of recipes) {
    if (recipe.ingredients.length === 0) continue;
    const named = recipe.ingredients.map((ingredient) => {
      const have = owned.get(ingredient.itemId) ?? 0;
      const known = catalog.get(ingredient.itemId);
      return {
        id: ingredient.itemId,
        name: known?.name ?? `Item ${ingredient.itemId}`,
        icon: known?.icon ?? null,
        need: ingredient.count,
        owned: have,
        short: Math.max(0, ingredient.count - have),
      };
    });
    if (named.every((ingredient) => ingredient.owned === 0)) continue;
    const output = catalog.get(recipe.outputId);
    const outputName = output?.name ?? `Item ${recipe.outputId}`;
    const usesShard =
      SHARD.test(outputName) || named.some((ingredient) => SHARD.test(ingredient.name));
    const refinement = recipe.type === "Refinement";
    if (!refinement && !usesShard) continue;
    const canMake = named.reduce((count, ingredient) => {
      if (ingredient.need <= 0) return count;
      return Math.min(count, Math.floor(ingredient.owned / ingredient.need));
    }, Number.POSITIVE_INFINITY);
    rows.push({
      recipeId: recipe.id,
      outputId: recipe.outputId,
      outputName,
      outputIcon: output?.icon ?? null,
      outputCount: recipe.outputCount,
      canMake: Number.isFinite(canMake) ? canMake : 0,
      usesShard,
      kind: refinement ? "refinement" : "combination",
      ingredients: named,
    });
  }
  rows.sort((a, b) => {
    if (b.canMake !== a.canMake) return b.canMake - a.canMake;
    const shortA = a.ingredients.reduce((sum, ingredient) => sum + ingredient.short, 0);
    const shortB = b.ingredients.reduce((sum, ingredient) => sum + ingredient.short, 0);
    if (shortA !== shortB) return shortA - shortB;
    return a.outputName.localeCompare(b.outputName) || a.recipeId - b.recipeId;
  });
  return rows;
}
