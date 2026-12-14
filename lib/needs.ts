import type { DatabaseSync } from "node:sqlite";
import catalogJson from "@/lib/armorsmith-catalog.json";
import { applyCraftXp, craftExperience, rarityBonus, xpKind } from "@/lib/craft-xp";
import { summarizeHoldings } from "@/lib/holdings";
import { snapshotMap } from "@/lib/snapshots";
import { profileFreshness } from "@/lib/view";

type CatalogRecipe = {
  id: number;
  outputItemId: number;
  outputCount: number;
  minRating: number;
  type: string;
  ingredients: { itemId: number; count: number }[];
};

type CatalogItem = {
  id: number;
  name: string;
  icon: string | null;
  rarity: string | null;
};

type CatalogStep = {
  itemId: number;
  recipeId: number;
  crafts: number;
  discover: boolean;
};

type Catalog = {
  recipeSheetId: number;
  steps: CatalogStep[];
  recipes: Record<string, CatalogRecipe>;
  items: Record<string, CatalogItem>;
};

const EXPAND = new Set(["Refinement", "Component", "Insignia", "Inscription"]);
const INTRICATE_INSIGNIA = 19885;
const catalog = catalogJson as Catalog;
const CRAFT_OUTPUTS = new Set(Object.values(catalog.recipes).map((recipe) => recipe.outputItemId));

export function namedItem(itemId: number) {
  return catalog.items[String(itemId)] ?? null;
}

export function itemMethod(itemId: number, name: string): ItemMethod | null {
  if (CRAFT_OUTPUTS.has(itemId)) return "craft";
  if (itemId === catalog.recipeSheetId || name.startsWith("Recipe:")) return "purchase";
  return null;
}

export type ItemMethod = "craft" | "purchase";

export type NeedRow = {
  itemId: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  need: number;
  have: number | null;
  short: number;
  method: ItemMethod | null;
};

export type NeedList = {
  supported: boolean;
  done: boolean;
  ratingKnown: boolean;
  fromRating: number;
  toRating: number | null;
  inventory: "known" | "partial" | "missing";
  rows: NeedRow[];
};

export function armorsmithNeeds(input: {
  discipline: string | null;
  fromRating: number | null;
  toRating: number | null;
  owned: Map<number, number> | null;
  inventory: NeedList["inventory"];
}): NeedList {
  const toRating = input.toRating;
  const base = {
    supported: input.discipline === "Armorsmith" && toRating !== null,
    done: false,
    ratingKnown: input.fromRating !== null,
    fromRating: input.fromRating ?? 0,
    toRating,
    inventory: input.inventory,
    rows: [] as NeedRow[],
  };
  if (!base.supported || toRating === null) return base;
  if (input.fromRating !== null && input.fromRating >= toRating) return { ...base, done: true };

  const demand = leafDemand(base.fromRating, toRating, input.owned ?? new Map());
  const rows: NeedRow[] = [];
  for (const [itemId, need] of demand) {
    const have = input.owned?.get(itemId) ?? 0;
    const short = input.owned ? Math.max(0, need - have) : need;
    if (short <= 0) continue;
    const item = catalog.items[String(itemId)];
    const name = item?.name ?? `Item ${itemId}`;
    rows.push({
      itemId,
      name,
      icon: item?.icon ?? null,
      rarity: item?.rarity ?? null,
      need,
      have: input.owned ? have : null,
      short,
      method: itemMethod(itemId, name),
    });
  }
  rows.sort((a, b) => b.short - a.short || a.name.localeCompare(b.name));
  return { ...base, rows };
}

export function ownedForProfile(db: DatabaseSync, profileId: string, currentOnly = false) {
  const snapshots = snapshotMap(profileFreshness(db, profileId).rows);
  const payload = (resource: "characters" | "bank" | "materials" | "shared") =>
    currentOnly && snapshots.get(resource)?.error
      ? null
      : (snapshots.get(resource)?.payload ?? null);
  return ownedMaterials({
    characters: payload("characters"),
    bank: payload("bank"),
    materials: payload("materials"),
    shared: payload("shared"),
  });
}

export function ownedMaterials(input: {
  characters: unknown | null;
  bank: unknown | null;
  materials: unknown | null;
  shared: unknown | null;
}): { inventory: NeedList["inventory"]; counts: Map<number, number> } {
  const payloads = [input.characters, input.bank, input.materials, input.shared];
  const present = payloads.filter((payload) => payload !== null).length;
  if (present === 0) return { inventory: "missing", counts: new Map() };
  const rows = summarizeHoldings(input);
  const counts = new Map<number, number>();
  for (const row of rows) {
    const total = [row.bags, row.bank, row.materials, row.shared].reduce<number>(
      (sum, value) => sum + (value ?? 0),
      0,
    );
    if (total > 0) counts.set(row.id, total);
  }
  return { inventory: present === payloads.length ? "known" : "partial", counts };
}

export function nextCraftStep(fromRating: number, toRating: number, knownRecipes: number[]) {
  const known = new Set(knownRecipes);
  const list = armorsmithChecklist({ discipline: "Armorsmith", fromRating, toRating });
  const step = list.rows.find((row) => !row.discover || !known.has(row.recipeId));
  if (!step) return null;
  return step.discover ? `Discover ${step.name}` : step.name;
}

export function guideReaches(fromRating: number, toRating: number) {
  return walk(fromRating, toRating).rating;
}

export type CraftRow = {
  itemId: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  crafts: number;
  produced: number;
  discover: boolean;
  method: ItemMethod;
  recipeId: number;
};

export type InsightLine = {
  itemId: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  method: ItemMethod | null;
  count: number;
  note: string;
  copper: number | null;
};

export function armorsmithStepInsights(input: {
  discipline: string | null;
  fromRating: number | null;
  toRating: number | null;
  owned: Map<number, number> | null;
  places: Map<
    number,
    { bags: number | null; bank: number | null; materials: number | null; shared: number | null }
  > | null;
}): { supported: boolean; owned: InsightLine[]; buy: InsightLine[]; craft: InsightLine[] } {
  const checklist = armorsmithChecklist(input);
  const needs = armorsmithNeeds({ ...input, inventory: input.owned ? "known" : "missing" });
  if (!checklist.supported || checklist.done) {
    return { supported: checklist.supported, owned: [], buy: [], craft: [] };
  }

  const recipes = new Map(Object.values(catalog.recipes).map((recipe) => [recipe.id, recipe]));
  const consumed = new Map<number, number>();
  for (const row of checklist.rows) {
    const recipe = recipes.get(row.recipeId);
    if (!recipe) continue;
    for (const ingredient of recipe.ingredients) {
      consumed.set(
        ingredient.itemId,
        (consumed.get(ingredient.itemId) ?? 0) + ingredient.count * row.crafts,
      );
    }
  }

  const owned: InsightLine[] = [];
  for (const [itemId, need] of consumed) {
    const have = input.owned?.get(itemId) ?? 0;
    if (have <= 0) continue;
    const item = catalog.items[String(itemId)];
    const name = item?.name ?? `Item ${itemId}`;
    const place = input.places?.get(itemId) ?? null;
    owned.push({
      itemId,
      name,
      icon: item?.icon ?? null,
      rarity: item?.rarity ?? null,
      method: itemMethod(itemId, name),
      count: Math.min(have, need),
      note: [placeNote(place), `use ${Math.min(have, need)} of ${need}`]
        .filter(Boolean)
        .join(" · "),
      copper: null,
    });
  }
  owned.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  const buy = needs.rows.map((row) => ({
    itemId: row.itemId,
    name: row.name,
    icon: row.icon,
    rarity: row.rarity,
    method: row.method,
    count: row.short,
    note:
      row.have === null
        ? `need ${row.need}`
        : row.have > 0
          ? `have ${row.have} · short ${row.short}`
          : `short ${row.short}`,
    copper: null,
  }));

  const craft = checklist.rows.map((row) => ({
    itemId: row.itemId,
    name: row.name,
    icon: row.icon,
    rarity: row.rarity,
    method: row.method,
    count: row.crafts,
    note: row.discover ? "Discover" : `Make ${row.crafts}`,
    copper: null,
  }));

  return { supported: true, owned, buy, craft };
}

function placeNote(
  place: {
    bags: number | null;
    bank: number | null;
    materials: number | null;
    shared: number | null;
  } | null,
) {
  if (!place) return "";
  const parts = [
    place.bags ? `Bags ${place.bags}` : "",
    place.bank ? `Bank ${place.bank}` : "",
    place.materials ? `Materials ${place.materials}` : "",
    place.shared ? `Shared ${place.shared}` : "",
  ].filter(Boolean);
  return parts.join(" · ");
}

export function armorsmithChecklist(input: {
  discipline: string | null;
  fromRating: number | null;
  toRating: number | null;
}): {
  supported: boolean;
  done: boolean;
  ratingKnown: boolean;
  fromRating: number;
  toRating: number | null;
  rows: CraftRow[];
} {
  const supported = input.discipline === "Armorsmith" && input.toRating !== null;
  const fromRating = input.fromRating ?? 0;
  const base = {
    supported,
    done: false,
    ratingKnown: input.fromRating !== null,
    fromRating,
    toRating: input.toRating,
    rows: [] as CraftRow[],
  };
  if (!supported || input.toRating === null) return base;
  if (input.fromRating !== null && input.fromRating >= input.toRating)
    return { ...base, done: true };
  const recipes = new Map(Object.values(catalog.recipes).map((recipe) => [recipe.id, recipe]));
  const rows = walk(fromRating, input.toRating).steps.map((step) => {
    const item = catalog.items[String(step.itemId)];
    const recipe = recipes.get(step.recipeId);
    const name = item?.name ?? `Item ${step.itemId}`;
    return {
      itemId: step.itemId,
      name,
      icon: item?.icon ?? null,
      rarity: item?.rarity ?? null,
      crafts: step.crafts,
      produced: step.crafts * (recipe?.outputCount ?? 1),
      discover: step.discover,
      method: "craft" as const,
      recipeId: step.recipeId,
    };
  });
  return { ...base, rows };
}

function leafDemand(fromRating: number, toRating: number, owned: Map<number, number>) {
  const recipes = new Map(Object.values(catalog.recipes).map((recipe) => [recipe.id, recipe]));
  const byOutput = new Map<number, CatalogRecipe>();
  for (const recipe of recipes.values()) {
    if (!EXPAND.has(recipe.type)) continue;
    const current = byOutput.get(recipe.outputItemId);
    if (!current || recipe.minRating < current.minRating) byOutput.set(recipe.outputItemId, recipe);
  }

  const planned = walk(fromRating, toRating);
  const produce = new Map<number, number>();
  const consume = new Map<number, number>();
  for (const step of planned.steps) {
    const recipe = recipes.get(step.recipeId);
    if (!recipe) continue;
    produce.set(
      recipe.outputItemId,
      (produce.get(recipe.outputItemId) ?? 0) + recipe.outputCount * step.crafts,
    );
    for (const ingredient of recipe.ingredients) {
      consume.set(
        ingredient.itemId,
        (consume.get(ingredient.itemId) ?? 0) + ingredient.count * step.crafts,
      );
    }
    if (step.itemId === INTRICATE_INSIGNIA)
      consume.set(catalog.recipeSheetId, (consume.get(catalog.recipeSheetId) ?? 0) + 1);
  }

  const need = new Map<number, number>();
  for (const [itemId, count] of consume) {
    const unmet = count - (produce.get(itemId) ?? 0);
    if (unmet > 0) need.set(itemId, unmet);
  }

  const stock = new Map(planned.carried);
  for (const [itemId, count] of owned) stock.set(itemId, Math.max(stock.get(itemId) ?? 0, count));

  const leaves = new Map<number, number>();
  let guard = 0;
  while (need.size > 0 && guard < 1000) {
    guard += 1;
    const craftable = [...need.keys()].filter((itemId) => byOutput.has(itemId));
    if (craftable.length === 0) break;
    const blocked = new Set<number>();
    for (const itemId of craftable) {
      for (const ingredient of byOutput.get(itemId)?.ingredients ?? []) {
        if (craftable.includes(ingredient.itemId)) blocked.add(ingredient.itemId);
      }
    }
    const next = craftable.find((itemId) => !blocked.has(itemId));
    if (next === undefined) break;
    const count = need.get(next) ?? 0;
    need.delete(next);
    const have = stock.get(next) ?? 0;
    const use = Math.min(have, count);
    if (use > 0) stock.set(next, have - use);
    const left = count - use;
    if (left <= 0) continue;
    const recipe = byOutput.get(next);
    if (!recipe) continue;
    const crafts = Math.ceil(left / recipe.outputCount);
    for (const ingredient of recipe.ingredients) {
      need.set(ingredient.itemId, (need.get(ingredient.itemId) ?? 0) + ingredient.count * crafts);
    }
  }
  for (const [itemId, count] of need) {
    if (count > 0) leaves.set(itemId, (leaves.get(itemId) ?? 0) + count);
  }
  return leaves;
}

function walk(fromRating: number, toRating: number) {
  const recipes = new Map(Object.values(catalog.recipes).map((recipe) => [recipe.id, recipe]));
  let rating = 0;
  let bank = 0;
  const carried = new Map<number, number>();
  const steps: CatalogStep[] = [];
  for (const step of catalog.steps) {
    const recipe = recipes.get(step.recipeId);
    if (!recipe) continue;
    const item = catalog.items[String(step.itemId)];
    const kind = xpKind(recipe.type, item?.rarity ?? null);
    const bonus = rarityBonus(kind, item?.rarity ?? null, step.discover);
    let kept = 0;
    let passed = 0;
    for (let index = 0; index < step.crafts; index += 1) {
      if (rating >= toRating) break;
      if (rating >= fromRating) kept += 1;
      else passed += 1;
      const gain = craftExperience(rating, recipe.minRating, kind, bonus);
      const applied = applyCraftXp(rating, bank, gain);
      rating = applied.rating;
      bank = applied.bank;
    }
    if (passed > 0) {
      for (const ingredient of recipe.ingredients) {
        const have = carried.get(ingredient.itemId) ?? 0;
        carried.set(ingredient.itemId, Math.max(0, have - ingredient.count * passed));
      }
      carried.set(
        recipe.outputItemId,
        (carried.get(recipe.outputItemId) ?? 0) + recipe.outputCount * passed,
      );
    }
    if (kept > 0) steps.push({ ...step, crafts: kept });
    if (rating >= toRating) break;
  }
  for (const [itemId, count] of carried) {
    if (count <= 0) carried.delete(itemId);
  }
  return { rating, steps, carried };
}
