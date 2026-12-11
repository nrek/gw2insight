import type { XpKind } from "@/lib/craft-xp";

export const CRAFTING_DISCIPLINES = [
  "Armorsmith",
  "Artificer",
  "Chef",
  "Huntsman",
  "Jeweler",
  "Leatherworker",
  "Scribe",
  "Tailor",
  "Weaponsmith",
] as const;

export type Unlock = "automatic" | "learned" | "discoverable" | "recipe-sheet" | "unknown";

export type CatalogIngredient = {
  itemId: number;
  name: string;
  count: number;
};

export type CatalogRecipe = {
  id: number;
  name: string;
  discipline: (typeof CRAFTING_DISCIPLINES)[number];
  minRating: number;
  type: string;
  rarity: string | null;
  outputItemId: number;
  outputCount: number;
  ingredients: CatalogIngredient[];
  unlock: Unlock;
  xpKind: XpKind;
  sheetItemId?: number;
  sheetName?: string;
  transferable?: boolean;
  source: string;
};

const armorsmith = "https://api.guildwars2.com/v2/recipes";
const wikiCraft = "https://wiki.guildwars2.com/wiki/Crafting";

export const INSIGHT_RECIPES: CatalogRecipe[] = [
  {
    id: 16,
    name: "Bronze Ingot",
    discipline: "Armorsmith",
    minRating: 0,
    type: "Refinement",
    rarity: "Basic",
    outputItemId: 19679,
    outputCount: 5,
    ingredients: [
      { itemId: 19697, name: "Copper Ore", count: 10 },
      { itemId: 19704, name: "Lump of Tin", count: 1 },
    ],
    unlock: "automatic",
    xpKind: "refinement",
    source: `${armorsmith}/16`,
  },
  {
    id: 9,
    name: "Bolt of Jute",
    discipline: "Armorsmith",
    minRating: 0,
    type: "Refinement",
    rarity: "Basic",
    outputItemId: 19720,
    outputCount: 1,
    ingredients: [{ itemId: 19718, name: "Jute Scrap", count: 2 }],
    unlock: "automatic",
    xpKind: "refinement",
    source: `${armorsmith}/9`,
  },
  {
    id: 12,
    name: "Bolt of Wool",
    discipline: "Armorsmith",
    minRating: 75,
    type: "Refinement",
    rarity: "Basic",
    outputItemId: 19740,
    outputCount: 1,
    ingredients: [{ itemId: 19739, name: "Wool Scrap", count: 2 }],
    unlock: "automatic",
    xpKind: "refinement",
    source: `${armorsmith}/12`,
  },
  {
    id: 19,
    name: "Iron Ingot",
    discipline: "Armorsmith",
    minRating: 75,
    type: "Refinement",
    rarity: "Basic",
    outputItemId: 19683,
    outputCount: 1,
    ingredients: [{ itemId: 19699, name: "Iron Ore", count: 3 }],
    unlock: "automatic",
    xpKind: "refinement",
    source: `${armorsmith}/19`,
  },
  {
    id: 40,
    name: "Malign Jute Insignia",
    discipline: "Armorsmith",
    minRating: 0,
    type: "Insignia",
    rarity: "Fine",
    outputItemId: 19870,
    outputCount: 1,
    ingredients: [
      { itemId: 19720, name: "Bolt of Jute", count: 1 },
      { itemId: 24278, name: "Tiny Venom Sac", count: 3 },
    ],
    unlock: "automatic",
    xpKind: "part",
    source: `${armorsmith}/40`,
  },
  {
    id: 48,
    name: "Mighty Embroidered Jute Insignia",
    discipline: "Armorsmith",
    minRating: 50,
    type: "Insignia",
    rarity: "Masterwork",
    outputItemId: 19799,
    outputCount: 1,
    ingredients: [
      { itemId: 71307, name: "Jute Patch", count: 1 },
      { itemId: 24290, name: "Vial of Weak Blood", count: 8 },
    ],
    unlock: "automatic",
    xpKind: "part",
    source: `${armorsmith}/48`,
  },
  {
    id: 265,
    name: "Bronze Pauldron Casing",
    discipline: "Armorsmith",
    minRating: 50,
    type: "Component",
    rarity: "Basic",
    outputItemId: 13109,
    outputCount: 1,
    ingredients: [{ itemId: 19679, name: "Bronze Ingot", count: 2 }],
    unlock: "automatic",
    xpKind: "part",
    source: `${armorsmith}/265`,
  },
  {
    id: 266,
    name: "Bronze Pauldron Lining",
    discipline: "Armorsmith",
    minRating: 50,
    type: "Component",
    rarity: "Basic",
    outputItemId: 13104,
    outputCount: 1,
    ingredients: [
      { itemId: 19720, name: "Bolt of Jute", count: 1 },
      { itemId: 19792, name: "Spool of Jute Thread", count: 1 },
    ],
    unlock: "automatic",
    xpKind: "part",
    source: `${armorsmith}/266`,
  },
  {
    id: 529,
    name: "Malign Chain Pauldrons",
    discipline: "Armorsmith",
    minRating: 50,
    type: "Shoulders",
    rarity: "Fine",
    outputItemId: 10424,
    outputCount: 1,
    ingredients: [
      { itemId: 19870, name: "Malign Jute Insignia", count: 1 },
      { itemId: 13109, name: "Bronze Pauldron Casing", count: 1 },
      { itemId: 13104, name: "Bronze Pauldron Lining", count: 1 },
    ],
    unlock: "discoverable",
    xpKind: "item",
    source: `${armorsmith}/529`,
  },
  {
    id: 525,
    name: "Mighty Chain Helm",
    discipline: "Armorsmith",
    minRating: 50,
    type: "Helm",
    rarity: "Masterwork",
    outputItemId: 10396,
    outputCount: 1,
    ingredients: [
      { itemId: 19799, name: "Mighty Embroidered Jute Insignia", count: 1 },
      { itemId: 13102, name: "Bronze Helmet Casing", count: 1 },
      { itemId: 13101, name: "Bronze Helmet Lining", count: 1 },
    ],
    unlock: "discoverable",
    xpKind: "item",
    source: `${armorsmith}/525`,
  },
  {
    id: 55,
    name: "Strong Wool Insignia",
    discipline: "Armorsmith",
    minRating: 100,
    type: "Insignia",
    rarity: "Fine",
    outputItemId: 19808,
    outputCount: 1,
    ingredients: [
      { itemId: 19740, name: "Bolt of Wool", count: 1 },
      { itemId: 24291, name: "Vial of Thin Blood", count: 3 },
    ],
    unlock: "automatic",
    xpKind: "part",
    transferable: true,
    source: `${armorsmith}/55`,
  },
  {
    id: 267,
    name: "Iron Casque Casing",
    discipline: "Armorsmith",
    minRating: 75,
    type: "Component",
    rarity: "Basic",
    outputItemId: 13119,
    outputCount: 1,
    ingredients: [{ itemId: 19683, name: "Iron Ingot", count: 1 }],
    unlock: "automatic",
    xpKind: "part",
    transferable: true,
    source: `${armorsmith}/267`,
  },
  {
    id: 275,
    name: "Iron Casque Lining",
    discipline: "Armorsmith",
    minRating: 75,
    type: "Component",
    rarity: "Basic",
    outputItemId: 13118,
    outputCount: 1,
    ingredients: [
      { itemId: 19740, name: "Bolt of Wool", count: 2 },
      { itemId: 19789, name: "Spool of Wool Thread", count: 1 },
    ],
    unlock: "automatic",
    xpKind: "part",
    transferable: true,
    source: `${armorsmith}/275`,
  },
  {
    id: 402,
    name: "Strong Scale Helm",
    discipline: "Armorsmith",
    minRating: 100,
    type: "Helm",
    rarity: "Fine",
    outputItemId: 10405,
    outputCount: 1,
    ingredients: [
      { itemId: 19808, name: "Strong Wool Insignia", count: 1 },
      { itemId: 13119, name: "Iron Casque Casing", count: 1 },
      { itemId: 13118, name: "Iron Casque Lining", count: 1 },
    ],
    unlock: "discoverable",
    xpKind: "item",
    source: `${armorsmith}/402`,
  },
  {
    id: 9796,
    name: "Superior Rune of the Trapper",
    discipline: "Armorsmith",
    minRating: 400,
    type: "UpgradeComponent",
    rarity: "Exotic",
    outputItemId: 67339,
    outputCount: 1,
    ingredients: [
      { itemId: 89271, name: "Pile of Lucent Crystal", count: 12 },
      { itemId: 24358, name: "Ancient Bone", count: 5 },
      { itemId: 19721, name: "Glob of Ectoplasm", count: 5 },
      { itemId: 89216, name: "Charm of Skill", count: 1 },
    ],
    unlock: "recipe-sheet",
    xpKind: "exotic",
    sheetItemId: 67177,
    sheetName: "Recipe: Superior Rune of the Trapper",
    source: "https://wiki.guildwars2.com/wiki/Superior_Rune_of_the_Trapper",
  },
  {
    id: 2861,
    name: "Loaf of Bread",
    discipline: "Chef",
    minRating: 0,
    type: "Snack",
    rarity: "Fine",
    outputItemId: 12132,
    outputCount: 1,
    ingredients: [
      { itemId: 12136, name: "Bag of Flour", count: 1 },
      { itemId: 12152, name: "Packet of Yeast", count: 1 },
      { itemId: 12156, name: "Jug of Water", count: 1 },
    ],
    unlock: "automatic",
    xpKind: "item",
    source: "https://wiki.guildwars2.com/wiki/Loaf_of_Bread",
  },
];

export const CATALOG_XP_SOURCE = wikiCraft;

export function recipesForDiscipline(discipline: string, recipes = INSIGHT_RECIPES) {
  return recipes.filter((recipe) => recipe.discipline === discipline);
}

export function disciplineCoverage(recipes = INSIGHT_RECIPES) {
  return CRAFTING_DISCIPLINES.map((discipline) => ({
    discipline,
    recipes: recipes.filter((recipe) => recipe.discipline === discipline).length,
  }));
}

export function recipeById(id: number, recipes = INSIGHT_RECIPES) {
  return recipes.find((recipe) => recipe.id === id) ?? null;
}
