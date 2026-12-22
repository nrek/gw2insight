import type { DatabaseSync } from "node:sqlite";
import { CRAFTING_DISCIPLINES, INSIGHT_RECIPES, type CatalogRecipe } from "@/lib/insight/catalog";

export type Station = { discipline: (typeof CRAFTING_DISCIPLINES)[number]; rating: number };

export type CraftableRow = {
  recipeId: number;
  name: string;
  discipline: string;
  minRating: number;
  type: string;
  outputItemId: number;
  outputCount: number;
  crafts: number;
  unlockConfirmed: boolean;
  ingredients: Array<{ itemId: number; name: string; need: number; have: number }>;
};

export type CraftablesView = {
  rows: CraftableRow[];
  categories: [string, number][];
  category: string;
  total: number;
  truncated: boolean;
  coverage: "ready" | "loading" | "unavailable";
  stations: Station[];
};

export type DiscoveryPiece = { itemId: number; name: string; need: number; have: number };

export type DiscoveryMissing = DiscoveryPiece & {
  short: number;
  /** Cheapest active-station recipe that produces this piece and is unlock-confirmed. */
  producer: { discipline: string; minRating: number } | null;
};

export type DiscoveryRow = {
  recipeId: number;
  name: string;
  discipline: string;
  minRating: number;
  outputItemId: number;
  outputCount: number;
  ownedPieces: number;
  totalPieces: number;
  owned: DiscoveryPiece[];
  missing: DiscoveryMissing[];
};

export type DiscoveriesView = {
  rows: DiscoveryRow[];
  truncated: boolean;
  coverage: "ready" | "loading" | "unavailable";
  stations: Station[];
};

const LIMIT = 48;
const normalize = (text: string) =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase();

export function activeStations(crafting: unknown): Station[] {
  if (!Array.isArray(crafting)) return [];
  const stations: Station[] = [];
  for (const raw of crafting) {
    const row = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
    const discipline = CRAFTING_DISCIPLINES.find((name) => name === row?.discipline);
    if (!discipline || row?.active !== true) continue;
    if (typeof row.rating !== "number" || !Number.isSafeInteger(row.rating) || row.rating < 0)
      continue;
    stations.push({ discipline, rating: row.rating });
  }
  return stations.sort((a, b) => a.discipline.localeCompare(b.discipline));
}

/** A missing or outdated filter includes every active station. */
export function pickStation(stations: Station[], disciplineQuery?: string): Station | null {
  if (stations.length === 0) return null;
  return stations.find((station) => station.discipline === disciplineQuery) ?? null;
}

/** 50-point band floors reachable at this station rating, highest first, display-capped at 500. */
export function ratingBands(stationRating: number): number[] {
  const top = Math.min(500, Math.floor(stationRating / 50) * 50);
  const bands: number[] = [];
  for (let floor = top; floor >= 0; floor -= 50) bands.push(floor);
  return bands;
}

export function catalogCoverage(db: DatabaseSync): CraftablesView["coverage"] {
  const state = db
    .prepare("SELECT imported_at, failed FROM discipline_goal_catalog_state WHERE id = 1")
    .get() as { imported_at: number | null; failed: number } | undefined;
  return state?.imported_at != null ? "ready" : state?.failed ? "unavailable" : "loading";
}

/** Indexed plus curated recipes reachable at this station's rating, deduplicated by recipe id. */
export function stationRecipes(
  db: DatabaseSync,
  station: { discipline: string; rating: number },
): CatalogRecipe[] {
  const indexed = (
    db
      .prepare(
        "SELECT payload FROM discipline_goal_recipes WHERE discipline = ? AND min_rating <= ?",
      )
      .all(station.discipline, station.rating) as { payload: string }[]
  ).map(({ payload }) => JSON.parse(payload) as CatalogRecipe);
  const curated = INSIGHT_RECIPES.filter(
    (recipe) => recipe.discipline === station.discipline && recipe.minRating <= station.rating,
  );
  const seen = new Set<number>();
  return [...indexed, ...curated].filter(
    (recipe) => !seen.has(recipe.id) && (seen.add(recipe.id), true),
  );
}

// The API describes the recipe process, so several types share one output filter.
const categoryByType = new Map<string, string>();
for (const [label, types] of Object.entries({
  "Crafting Material":
    "CraftingMaterial Refinement RefinementEctoplasm RefinementObsidian Component Insignia Inscription Ingredient Seasoning",
  Food: "Dessert Feast Meal Snack Soup",
  Armor: "Boots Coat Gloves Helm Leggings Shoulders HelmAquatic",
  Weapon:
    "Axe Dagger Focus Greatsword Hammer Harpoon LongBow Mace Pistol Rifle Scepter Shield ShortBow Speargun Staff Sword Torch Trident Warhorn",
  Trinket: "Amulet Earring Ring",
  Upgrade: "UpgradeComponent Gem",
  "Guild Decoration": "GuildDecoration GuildDecorationWvW",
})) {
  for (const type of types.split(" ")) categoryByType.set(type, label);
}

export function recipeCategory({ type, name }: Pick<CraftableRow, "type" | "name">) {
  if (type === "UpgradeComponent") {
    if (/\brune\b/i.test(name)) return "Rune";
    if (/\bsigil\b/i.test(name)) return "Sigil";
  }
  return categoryByType.get(type) ?? (type.replace(/([a-z])([A-Z])/g, "$1 $2") || "Other");
}

function recipeRow(
  recipe: CatalogRecipe,
  counts: Map<number, number>,
  unlockConfirmed: boolean,
): CraftableRow {
  const crafts = recipe.ingredients.reduce(
    (least, ingredient) =>
      Math.min(least, Math.floor((counts.get(ingredient.itemId) ?? 0) / ingredient.count)),
    Number.POSITIVE_INFINITY,
  );
  return {
    recipeId: recipe.id,
    name: recipe.name,
    discipline: recipe.discipline,
    minRating: recipe.minRating,
    type: recipe.type,
    outputItemId: recipe.outputItemId,
    outputCount: recipe.outputCount,
    crafts,
    unlockConfirmed,
    ingredients: recipe.ingredients.map((ingredient) => ({
      itemId: ingredient.itemId,
      name: ingredient.name,
      need: ingredient.count,
      have: counts.get(ingredient.itemId) ?? 0,
    })),
  };
}

function byLevel(a: CraftableRow, b: CraftableRow) {
  return (
    b.minRating - a.minRating ||
    normalize(a.name).localeCompare(normalize(b.name)) ||
    a.recipeId - b.recipeId
  );
}

export type RecipeView = "ready" | "materials" | "type" | "unlocked" | "needed";

export function recipeView(value: unknown, category: unknown): RecipeView {
  if (value === "materials" || value === "type" || value === "unlocked" || value === "needed")
    return value;
  return !value && category ? "type" : "ready";
}

export function listDisciplineRecipes(
  db: DatabaseSync,
  input: {
    station: Station;
    counts: Map<number, number>;
    known: Set<number>;
    view: RecipeView;
    category: string;
    query: string;
    page: number;
    limit: number;
  },
) {
  const terms = normalize(input.query).split(/\s+/).filter(Boolean).slice(0, 8);
  const totals = { ready: 0, materials: 0, type: 0, unlocked: 0, needed: 0 };
  const types = new Map<string, number>();
  const matches = [];
  for (const recipe of stationRecipes(db, input.station)) {
    if (!recipe.ingredients.length) continue;
    const group = recipeCategory(recipe);
    const subtype = recipe.type.replace(/([a-z])([A-Z])/g, "$1 $2");
    const labels =
      group === subtype || recipe.type === "UpgradeComponent" ? [group] : [group, subtype];
    const match = terms.every((term) => normalize(recipe.name).includes(term));
    for (const label of labels) types.set(label, (types.get(label) ?? 0) + Number(match));
    if (!match) continue;
    const unlocked = recipe.unlock === "automatic" || input.known.has(recipe.id);
    const row = recipeRow(recipe, input.counts, unlocked);
    const views = {
      ready: unlocked && row.crafts > 0,
      materials: group === "Crafting Material",
      type: true,
      unlocked,
      needed: !unlocked,
    };
    for (const key of Object.keys(views) as RecipeView[]) if (views[key]) totals[key]++;
    if (views[input.view]) matches.push({ ...row, unlock: recipe.unlock, labels });
  }
  const category = input.view === "type" && types.has(input.category) ? input.category : "";
  const rows = matches.filter((row) => !category || row.labels.includes(category)).sort(byLevel);
  const pages = Math.max(1, Math.ceil(rows.length / input.limit));
  const page = Math.min(input.page, pages);
  return {
    totals,
    types: [...types].sort(([a], [b]) => a.localeCompare(b)),
    category,
    page,
    pages,
    coverage: catalogCoverage(db),
    rows: rows.slice((page - 1) * input.limit, page * input.limit),
  };
}

/**
 * Recipes the selected character can finish right now: an active station at or
 * above the required rating, unlock evidence that does not contradict it, and
 * every ingredient covered by eligible stock. Refinements stay on Raw Materials.
 */
export function listCraftables(
  db: DatabaseSync,
  input: {
    stations: Station[];
    counts: Map<number, number>;
    known: Set<number>;
    unlockCoverage: boolean;
    query?: string;
    limit?: number;
    priorityItems?: ReadonlyMap<number, string>;
    includeRefinements?: boolean;
    category?: string;
    offset?: number;
    /** Rating band: keep recipes with minRatingMin <= minRating < minRatingMaxExclusive. */
    minRatingMin?: number;
    minRatingMaxExclusive?: number;
  },
): CraftablesView {
  const limit = input.limit ?? LIMIT;
  const bandMin = input.minRatingMin ?? 0;
  const bandMax = input.minRatingMaxExclusive ?? Number.POSITIVE_INFINITY;
  const terms = normalize(input.query ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8);
  const coverage = catalogCoverage(db);
  const seen = new Map<number, CraftableRow>();
  for (const station of input.stations) {
    for (const recipe of stationRecipes(db, station)) {
      if (
        seen.has(recipe.id) ||
        (!input.includeRefinements && recipe.type === "Refinement") ||
        recipe.ingredients.length === 0
      )
        continue;
      if (recipe.minRating < bandMin || recipe.minRating >= bandMax) continue;
      const unlockConfirmed = recipe.unlock === "automatic" || input.known.has(recipe.id);
      if (!unlockConfirmed && input.unlockCoverage) continue;
      const row = recipeRow(recipe, input.counts, unlockConfirmed);
      if (!Number.isFinite(row.crafts) || row.crafts < 1) continue;
      seen.set(recipe.id, row);
    }
  }
  const counts = new Map<string, number>();
  const matches: CraftableRow[] = [];
  for (const row of seen.values()) {
    const label = recipeCategory(row);
    if (!terms.every((term) => normalize(row.name).includes(term))) {
      if (label === input.category && !counts.has(label)) counts.set(label, 0);
      continue;
    }
    matches.push(row);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const category = input.category && counts.has(input.category) ? input.category : "";
  const rows = matches
    .filter((row) => !category || recipeCategory(row) === category)
    .sort(
      (a, b) =>
        Number(!!input.priorityItems?.has(b.outputItemId)) -
          Number(!!input.priorityItems?.has(a.outputItemId)) || byLevel(a, b),
    );
  return {
    categories: [...counts].sort(([a], [b]) => a.localeCompare(b)),
    category,
    total: matches.length,
    rows: rows.slice(input.offset ?? 0, (input.offset ?? 0) + limit),
    truncated: rows.length > (input.offset ?? 0) + limit,
    coverage,
    stations: input.stations,
  };
}

/**
 * Station discoveries within reach: recipes the account has not learned whose
 * unlock is discovery (no AutoLearned/LearnedFromItem flag), where the stock
 * already covers at least one full piece and at most two pieces are missing.
 * Search also matches ingredient names, so a material leads to its discoveries.
 */
export function listDiscoveries(
  db: DatabaseSync,
  input: {
    /** Optional filter. Null includes all active stations. */
    station: Station | null;
    /** Every active station; missing pieces may be craftable at a sibling station. */
    stations: Station[];
    counts: Map<number, number>;
    known: Set<number>;
    query?: string;
    limit?: number;
    /** Rating band: keep recipes with minRatingMin <= minRating < minRatingMaxExclusive. */
    minRatingMin?: number;
    minRatingMaxExclusive?: number;
  },
): DiscoveriesView {
  const limit = input.limit ?? LIMIT;
  const bandMin = input.minRatingMin ?? 0;
  const bandMax = input.minRatingMaxExclusive ?? Number.POSITIVE_INFINITY;
  const terms = normalize(input.query ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8);
  const coverage = catalogCoverage(db);
  const producers = new Map<number, { discipline: string; minRating: number }>();
  for (const station of input.stations) {
    for (const recipe of stationRecipes(db, station)) {
      if (recipe.unlock !== "automatic" && !input.known.has(recipe.id)) continue;
      const held = producers.get(recipe.outputItemId);
      if (!held || recipe.minRating < held.minRating) {
        producers.set(recipe.outputItemId, {
          discipline: station.discipline,
          minRating: recipe.minRating,
        });
      }
    }
  }
  const rows: DiscoveryRow[] = [];
  for (const station of input.station ? [input.station] : input.stations) {
    for (const recipe of stationRecipes(db, station)) {
      if (recipe.type === "Refinement" || recipe.ingredients.length < 2) continue;
      if (recipe.unlock !== "discoverable" && recipe.unlock !== "unknown") continue;
      if (input.known.has(recipe.id)) continue;
      if (recipe.minRating < bandMin || recipe.minRating >= bandMax) continue;
      if (
        terms.length &&
        !terms.every(
          (term) =>
            normalize(recipe.name).includes(term) ||
            recipe.ingredients.some((ingredient) => normalize(ingredient.name).includes(term)),
        )
      )
        continue;
      const owned: DiscoveryPiece[] = [];
      const missing: DiscoveryMissing[] = [];
      for (const ingredient of recipe.ingredients) {
        const have = input.counts.get(ingredient.itemId) ?? 0;
        const piece = {
          itemId: ingredient.itemId,
          name: ingredient.name,
          need: ingredient.count,
          have,
        };
        if (have >= ingredient.count) owned.push(piece);
        else
          missing.push({
            ...piece,
            short: ingredient.count - have,
            producer: producers.get(ingredient.itemId) ?? null,
          });
      }
      if (owned.length < 1 || missing.length > 2) continue;
      rows.push({
        recipeId: recipe.id,
        name: recipe.name,
        discipline: station.discipline,
        minRating: recipe.minRating,
        outputItemId: recipe.outputItemId,
        outputCount: recipe.outputCount,
        ownedPieces: owned.length,
        totalPieces: recipe.ingredients.length,
        owned,
        missing,
      });
    }
  }
  rows.sort(
    (a, b) =>
      a.missing.length - b.missing.length ||
      b.minRating - a.minRating ||
      normalize(a.name).localeCompare(normalize(b.name)) ||
      a.recipeId - b.recipeId,
  );
  return {
    rows: rows.slice(0, limit),
    truncated: rows.length > limit,
    coverage,
    stations: input.stations,
  };
}
