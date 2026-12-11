import { unreservedStock, type Batch, type PlannerInput } from "@/lib/insight/batch";
import type { CatalogIngredient, CatalogRecipe } from "@/lib/insight/catalog";

export type MaterialProgress = {
  itemId: number;
  name: string;
  have: number | null;
  need: number;
  partial: boolean;
  recipe?: {
    source: string;
    crafts: number;
    yield: number;
    suppliedCrafts: number;
    note: string | null;
  };
  ownedRecipe?: { source: string; yield: number; ingredients: CatalogIngredient[] };
  recipeStatus?: string;
  /** Trading post guidance for a short row; set by the workshop tree adapter, never by the goal planner. */
  shortfall?: { count: number; sell: number | null };
  children: MaterialProgress[];
};

const MAX_DEPTH = 6;

export function progressPercent(have: number, need: number) {
  return have >= need ? 100 : Math.floor((100 * have) / need);
}

export function covered(row: MaterialProgress) {
  return row.have !== null && row.have >= row.need;
}

export function materialRecipeProbeIds(input: PlannerInput, batch: Batch) {
  const knownOutputs = new Set(
    input.recipes
      .filter((r) => r.discipline === input.request.discipline)
      .map((r) => r.outputItemId),
  );
  const listed = new Set([
    ...batch.recipe.ingredients.map((i) => i.itemId),
    ...batch.actions.flatMap((step) => (step.itemId == null ? [] : [step.itemId])),
  ]);
  return [...listed]
    .filter((id) => !knownOutputs.has(id) && id !== batch.recipe.outputItemId)
    .slice(0, 8);
}

// A read-only view of the recipe bill, separate from the planner's execution order.
// Only observed stock contributes to a bar; a possible future craft or buy does not.
export function materialProgress(input: PlannerInput, batch: Batch): MaterialProgress {
  const { request } = input;
  const itemGoal = request.intent === "item";
  const stock = new Map<number, number>();
  for (const stack of unreservedStock(input)) {
    if (stack.boundTo && stack.boundTo !== request.actor) continue;
    stock.set(stack.itemId, (stock.get(stack.itemId) ?? 0) + stack.count);
  }
  const usedRecipes = new Set(
    batch.actions.flatMap((action) =>
      action.recipeId !== undefined && ["Craft", "Discover", "Refine"].includes(action.tag)
        ? [action.recipeId]
        : [],
    ),
  );
  const producers = new Map<number, CatalogRecipe[]>();
  for (const recipe of input.recipes) {
    if (recipe.discipline !== request.discipline) continue;
    const matches = producers.get(recipe.outputItemId) ?? [];
    matches.push(recipe);
    producers.set(recipe.outputItemId, matches);
  }
  const readyAt = (recipe: CatalogRecipe) =>
    input.rating !== null && input.rating >= recipe.minRating;
  const known = (recipe: CatalogRecipe) =>
    recipe.unlock === "automatic" ||
    input.known.has(recipe.id) ||
    (recipe.unlock === "discoverable" && input.unlockCoverage);
  for (const matches of producers.values()) {
    matches.sort(
      (a, b) =>
        Number(usedRecipes.has(b.id)) - Number(usedRecipes.has(a.id)) ||
        Number(readyAt(b) && known(b)) - Number(readyAt(a) && known(a)) ||
        a.minRating - b.minRating ||
        a.id - b.id,
    );
  }

  function allocate(ingredient: CatalogIngredient): MaterialProgress {
    const { itemId, name, count: need } = ingredient;
    const available = stock.get(itemId) ?? 0;
    const have = Math.min(available, need);
    stock.set(itemId, available - have);
    return {
      itemId,
      name,
      need,
      have: have || input.inventoryComplete ? have : null,
      partial: !input.inventoryComplete && have < need,
      children: [],
    };
  }

  let expansions = 0;
  function expand(row: MaterialProgress, recipe: CatalogRecipe, ancestors: Set<number>) {
    if (covered(row)) {
      // Reference only: an owned component does not consume any more stock.
      row.ownedRecipe = {
        source: recipe.source,
        yield: recipe.outputCount,
        ingredients: recipe.ingredients,
      };
      return;
    }
    if (ancestors.size >= MAX_DEPTH || expansions++ >= 40) return;
    const crafts = Math.ceil((row.need - (row.have ?? 0)) / recipe.outputCount);
    const path = new Set(ancestors).add(recipe.outputItemId);
    row.recipe = {
      source: recipe.source,
      crafts,
      yield: recipe.outputCount,
      suppliedCrafts: 0,
      note: !readyAt(recipe)
        ? `Requires ${recipe.discipline} ${recipe.minRating}.`
        : !known(recipe)
          ? "Check recipe unlock in game."
          : null,
    };
    const requirements = new Map<number, CatalogIngredient>();
    for (const ingredient of recipe.ingredients) {
      const old = requirements.get(ingredient.itemId);
      requirements.set(ingredient.itemId, {
        ...ingredient,
        count: (old?.count ?? 0) + ingredient.count * crafts,
      });
    }
    // Cover ingredients already held before allocating raw stock to the sibling recipes.
    row.children = [...requirements.values()].map(allocate);
    if (row.children.length) {
      row.recipe.suppliedCrafts = Math.min(
        ...row.children.map((child) => Math.floor((child.have ?? 0) / (child.need / crafts))),
      );
    }
    for (const child of row.children) {
      if (path.has(child.itemId)) continue;
      const producer = producers.get(child.itemId)?.at(0);
      if (producer) expand(child, producer, path);
      else
        child.recipeStatus =
          input.producerStatus?.get(child.itemId) ?? "No verified crafting recipe for this item.";
    }
    row.children.sort((a, b) => Number(covered(a)) - Number(covered(b)));
  }

  const { recipe } = batch;
  const root = itemGoal
    ? allocate({ itemId: recipe.outputItemId, name: recipe.name, count: request.quantity })
    : {
        itemId: recipe.outputItemId,
        name: recipe.name,
        have: 0,
        need: Math.max(1, batch.crafts) * recipe.outputCount,
        partial: false,
        children: [],
      };
  expand(root, recipe, new Set());
  return root;
}
