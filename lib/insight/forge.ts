export type ForgeSlot = {
  itemId: number;
  name: string;
  count: number;
};

export type ForgeRecipe = {
  id: string;
  name: string;
  outputItemId: number | null;
  outputName: string | null;
  random: boolean;
  slots: ForgeSlot[];
  restriction: string | null;
  source: string;
  verifiedOn: string;
};

export const FORGE_CATALOG: ForgeRecipe[] = [
  {
    id: "gift-of-fortune",
    name: "Gift of Fortune",
    outputItemId: 19626,
    outputName: "Gift of Fortune",
    random: false,
    slots: [
      { itemId: 19675, name: "Mystic Clover", count: 77 },
      { itemId: 19721, name: "Glob of Ectoplasm", count: 250 },
      { itemId: 19672, name: "Gift of Might", count: 1 },
      { itemId: 19673, name: "Gift of Magic", count: 1 },
    ],
    restriction: null,
    source: "https://wiki.guildwars2.com/wiki/Gift_of_Fortune",
    verifiedOn: "2026-12-07",
  },
  {
    id: "gift-of-magic",
    name: "Gift of Magic",
    outputItemId: 19673,
    outputName: "Gift of Magic",
    random: false,
    slots: [
      { itemId: 24295, name: "Vial of Powerful Blood", count: 250 },
      { itemId: 24283, name: "Powerful Venom Sac", count: 250 },
      { itemId: 24300, name: "Elaborate Totem", count: 250 },
      { itemId: 24277, name: "Pile of Crystalline Dust", count: 250 },
    ],
    restriction: null,
    source: "https://api.guildwars2.com/v2/items/19673",
    verifiedOn: "2026-12-07",
  },
  {
    id: "gift-of-might",
    name: "Gift of Might",
    outputItemId: 19672,
    outputName: "Gift of Might",
    random: false,
    slots: [
      { itemId: 24357, name: "Vicious Fang", count: 250 },
      { itemId: 24289, name: "Armored Scale", count: 250 },
      { itemId: 24351, name: "Vicious Claw", count: 250 },
      { itemId: 24358, name: "Ancient Bone", count: 250 },
    ],
    restriction: null,
    source: "https://wiki.guildwars2.com/wiki/Gift_of_Might",
    verifiedOn: "2026-12-08",
  },
  {
    id: "mystic-salvage-kit",
    name: "Mystic Salvage Kit",
    outputItemId: 23045,
    outputName: "Mystic Salvage Kit",
    random: false,
    slots: [
      { itemId: 23041, name: "Fine Salvage Kit", count: 1 },
      { itemId: 23042, name: "Journeyman's Salvage Kit", count: 1 },
      { itemId: 23043, name: "Master's Salvage Kit", count: 1 },
      { itemId: 19983, name: "Mystic Forge Stone", count: 3 },
    ],
    restriction: "Every kit in the recipe must still have all 25 uses.",
    source: "https://wiki.guildwars2.com/wiki/Mystic_Salvage_Kit",
    verifiedOn: "2026-12-08",
  },
  {
    id: "gift-of-condensed-magic",
    name: "Gift of Condensed Magic",
    outputItemId: 76530,
    outputName: "Gift of Condensed Magic",
    random: false,
    slots: [
      { itemId: 71655, name: "Gift of Blood", count: 1 },
      { itemId: 71787, name: "Gift of Venom", count: 1 },
      { itemId: 73236, name: "Gift of Totems", count: 1 },
      { itemId: 73196, name: "Gift of Dust", count: 1 },
    ],
    restriction: null,
    source: "https://wiki.guildwars2.com/wiki/Gift_of_Condensed_Magic",
    verifiedOn: "2026-12-08",
  },
  {
    id: "gift-of-condensed-might",
    name: "Gift of Condensed Might",
    outputItemId: 70867,
    outputName: "Gift of Condensed Might",
    random: false,
    slots: [
      { itemId: 70801, name: "Gift of Claws", count: 1 },
      { itemId: 75299, name: "Gift of Scales", count: 1 },
      { itemId: 71123, name: "Gift of Bones", count: 1 },
      { itemId: 75744, name: "Gift of Fangs", count: 1 },
    ],
    restriction: null,
    source: "https://wiki.guildwars2.com/wiki/Gift_of_Condensed_Might",
    verifiedOn: "2026-12-08",
  },
  {
    id: "mystic-tribute",
    name: "Mystic Tribute",
    outputItemId: 71820,
    outputName: "Mystic Tribute",
    random: false,
    slots: [
      { itemId: 76530, name: "Gift of Condensed Magic", count: 2 },
      { itemId: 70867, name: "Gift of Condensed Might", count: 2 },
      { itemId: 19675, name: "Mystic Clover", count: 77 },
      { itemId: 19976, name: "Mystic Coin", count: 250 },
    ],
    restriction: null,
    source: "https://wiki.guildwars2.com/wiki/Mystic_Tribute",
    verifiedOn: "2026-12-08",
  },
  {
    id: "gift-of-mastery",
    name: "Gift of Mastery",
    outputItemId: 19674,
    outputName: "Gift of Mastery",
    random: false,
    slots: [
      { itemId: 20797, name: "Bloodstone Shard", count: 1 },
      { itemId: 19925, name: "Obsidian Shard", count: 250 },
      { itemId: 19677, name: "Gift of Exploration", count: 1 },
      { itemId: 19678, name: "Gift of Battle", count: 1 },
    ],
    restriction: null,
    source: "https://wiki.guildwars2.com/wiki/Gift_of_Mastery",
    verifiedOn: "2026-12-08",
  },
];

export type ForgeMatch = {
  recipe: ForgeRecipe;
  state: "ready" | "almost" | "refine" | "short";
  missingSlots: number;
  missingUnits: number;
  slots: Array<ForgeSlot & { have: number; short: number }>;
  chain: ForgeMatch | null;
};

export function matchForge(recipes: ForgeRecipe[], usable: Map<number, number>): ForgeMatch[] {
  const byOutput = new Map(
    recipes
      .filter((recipe) => recipe.outputItemId != null)
      .map((recipe) => [recipe.outputItemId as number, recipe]),
  );
  return recipes
    .map((recipe) => scoreRecipe(recipe, usable, byOutput, new Set()))
    .sort(
      (a, b) =>
        rank(a) - rank(b) || a.missingSlots - b.missingSlots || a.missingUnits - b.missingUnits,
    );
}

function scoreRecipe(
  recipe: ForgeRecipe,
  usable: Map<number, number>,
  byOutput: Map<number, ForgeRecipe>,
  visiting: Set<string>,
): ForgeMatch {
  const slots = recipe.slots.map((slot) => {
    const have = usable.get(slot.itemId) ?? 0;
    return { ...slot, have, short: Math.max(0, slot.count - have) };
  });
  const missingSlots = slots.filter((slot) => slot.short > 0).length;
  const missingUnits = slots.reduce((sum, slot) => sum + slot.short, 0);
  let chain: ForgeMatch | null = null;
  if (!visiting.has(recipe.id) && missingSlots > 0) {
    visiting.add(recipe.id);
    for (const slot of slots) {
      if (slot.short === 0) continue;
      const child = byOutput.get(slot.itemId);
      if (!child || visiting.has(child.id)) continue;
      const childScore = scoreRecipe(child, usable, byOutput, visiting);
      if (childScore.state === "ready") {
        chain = childScore;
        break;
      }
    }
    visiting.delete(recipe.id);
  }
  let state: ForgeMatch["state"] = "short";
  if (missingUnits === 0) state = "ready";
  else if (chain) state = "refine";
  else if (missingSlots === 1 || (missingSlots > 0 && slots.some((slot) => slot.have > 0)))
    state = "almost";
  return { recipe, state, missingSlots, missingUnits, slots, chain };
}

function rank(match: ForgeMatch) {
  if (match.state === "ready") return 0;
  if (match.state === "almost") return 1;
  if (match.state === "refine") return 2;
  return 3;
}

export function forgeOutputLabel(recipe: ForgeRecipe) {
  if (recipe.random || recipe.outputName == null)
    return "Random result. A specific output is not promised.";
  return recipe.outputName;
}
