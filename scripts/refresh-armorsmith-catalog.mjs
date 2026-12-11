import { writeFileSync } from "node:fs";

const steps = [
  ["refine", 19738, 100],
  ["refine", 19720, 94],
  ["refine", 19679, 5],
  ["part", 13103, 2],
  ["part", 13108, 2],
  ["part", 19795, 2],
  ["discover", 10268, 364],
  ["make", 10268, 364, 1],
  ["part", 13101, 20],
  ["part", 13102, 20],
  ["part", 19796, 10],
  ["discover", 10398, 518],
  ["make", 10398, 518, 9],
  ["refine", 71307, 2],
  ["part", 19799, 10],
  ["discover", 10396, 525],
  ["make", 10396, 525, 9],
  ["refine", 19740, 117],
  ["refine", 19733, 100],
  ["refine", 19683, 29],
  ["part", 13118, 29],
  ["part", 13119, 29],
  ["part", 19808, 19],
  ["discover", 10405, 402],
  ["make", 10405, 402, 18],
  ["refine", 71225, 2],
  ["part", 19873, 10],
  ["discover", 10477, 405],
  ["make", 10477, 405, 9],
  ["refine", 19742, 117],
  ["refine", 19734, 100],
  ["refine", 19688, 29],
  ["part", 13130, 29],
  ["part", 13131, 29],
  ["part", 19813, 19],
  ["discover", 10420, 414],
  ["make", 10420, 414, 18],
  ["refine", 72752, 2],
  ["part", 19815, 10],
  ["discover", 10413, 418],
  ["make", 10413, 418, 9],
  ["refine", 19744, 117],
  ["refine", 19736, 100],
  ["refine", 19681, 29],
  ["part", 13142, 29],
  ["part", 13143, 29],
  ["part", 19852, 19],
  ["discover", 10656, 710],
  ["make", 10656, 710, 18],
  ["refine", 76216, 2],
  ["part", 19908, 10],
  ["discover", 10664, 716],
  ["make", 10664, 716, 9],
  ["refine", 19747, 126],
  ["refine", 19735, 110],
  ["refine", 19684, 36],
  ["part", 13154, 30],
  ["part", 13155, 30],
  ["part", 13148, 1],
  ["part", 13158, 1],
  ["part", 13147, 1],
  ["part", 13149, 1],
  ["part", 13152, 1],
  ["part", 13153, 1],
  ["part", 19863, 19],
  ["discover", 10678, 724],
  ["make", 10678, 724, 18],
  ["refine", 72194, 4],
  ["part", 19858, 9],
  ["discover", 10668, 730],
  ["make", 10668, 730, 8],
  ["part", 19885, 4],
  ["part", 19884, 1],
  ["discover", 10693, 779],
  ["discover", 10707, 611],
  ["discover", 10714, 653],
  ["discover", 10727, 736],
  ["discover", 10728, 737],
];

const EXPAND = new Set(["Refinement", "Component", "Insignia", "Inscription"]);

async function getJson(url) {
  const response = await fetch(url, {
    headers: { "Accept-Language": "en", "user-agent": "gw2insight" },
  });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

const recipes = new Map();

async function recipeById(id) {
  if (recipes.has(id)) return recipes.get(id);
  const row = await getJson(`https://api.guildwars2.com/v2/recipes/${id}`);
  recipes.set(id, normalize(row));
  return recipes.get(id);
}

function normalize(row) {
  return {
    id: row.id,
    outputItemId: row.output_item_id,
    outputCount: row.output_item_count,
    minRating: row.min_rating,
    type: row.type,
    disciplines: row.disciplines,
    ingredients: row.ingredients.map((ingredient) => ({
      itemId: ingredient.item_id,
      count: ingredient.count,
    })),
  };
}

async function recipeForOutput(itemId) {
  const ids = await getJson(`https://api.guildwars2.com/v2/recipes/search?output=${itemId}`);
  if (!Array.isArray(ids) || ids.length === 0) return null;
  const rows = [];
  for (let offset = 0; offset < ids.length; offset += 150) {
    const chunk = ids.slice(offset, offset + 150);
    const fetched = await getJson(`https://api.guildwars2.com/v2/recipes?ids=${chunk.join(",")}`);
    rows.push(...fetched);
  }
  const ranked = rows
    .map(normalize)
    .filter((recipe) => EXPAND.has(recipe.type))
    .sort((a, b) => a.minRating - b.minRating || a.id - b.id);
  return ranked[0] ?? null;
}

const byOutput = new Map();
for (const step of steps) {
  const recipe =
    step[0] === "refine" || step[0] === "part"
      ? await recipeForOutput(step[1])
      : await recipeById(step[2]);
  if (!recipe) throw new Error(`no recipe for ${step.join(" ")}`);
  recipes.set(recipe.id, recipe);
  if (!byOutput.has(recipe.outputItemId)) byOutput.set(recipe.outputItemId, recipe);
}

const pending = [...byOutput.values()];
const seen = new Set(pending.map((recipe) => recipe.outputItemId));
while (pending.length > 0) {
  const recipe = pending.pop();
  for (const ingredient of recipe.ingredients) {
    if (seen.has(ingredient.itemId)) continue;
    seen.add(ingredient.itemId);
    const child = await recipeForOutput(ingredient.itemId);
    if (!child) continue;
    recipes.set(child.id, child);
    byOutput.set(child.outputItemId, child);
    pending.push(child);
  }
}

const itemIds = [
  ...new Set([
    ...byOutput.keys(),
    ...[...recipes.values()].flatMap((recipe) => recipe.ingredients.map((row) => row.itemId)),
    9844,
  ]),
];
const items = {};
for (let offset = 0; offset < itemIds.length; offset += 150) {
  const chunk = itemIds.slice(offset, offset + 150);
  const rows = await getJson(`https://api.guildwars2.com/v2/items?ids=${chunk.join(",")}`);
  for (const row of rows) {
    items[row.id] = {
      id: row.id,
      name: row.name,
      icon: row.icon ?? null,
      rarity: row.rarity ?? null,
    };
  }
}

const catalogSteps = steps.map((step) => {
  if (step[0] === "refine" || step[0] === "part") {
    const recipe = byOutput.get(step[1]);
    return { itemId: step[1], recipeId: recipe.id, crafts: step[2], discover: false };
  }
  if (step[0] === "discover")
    return { itemId: step[1], recipeId: step[2], crafts: 1, discover: true };
  return { itemId: step[1], recipeId: step[2], crafts: step[3], discover: false };
});

const catalog = {
  source: "https://gw2crafts.net/f2p/armorcraft_fast.html",
  xpSource: "https://wiki.guildwars2.com/wiki/Crafting",
  recipeSheetId: 9844,
  steps: catalogSteps,
  recipes: Object.fromEntries([...recipes.values()].map((recipe) => [recipe.id, recipe])),
  items,
};

writeFileSync(new URL("../lib/armorsmith-catalog.json", import.meta.url), JSON.stringify(catalog));
console.log(
  `recipes ${recipes.size} items ${Object.keys(items).length} steps ${catalogSteps.length}`,
);

function xpRequired(level) {
  if (level > 400) return 24028;
  let value = 500;
  for (let current = 2; current <= level; current += 1) value = Math.floor(value * 1.01);
  return value;
}
function xpKind(recipe, rarity) {
  if (recipe.type === "Refinement") return "refinement";
  if (recipe.type === "Component" || recipe.type === "Insignia" || recipe.type === "Inscription")
    return "part";
  if (rarity === "Exotic") return "exotic";
  return "item";
}
function bonus(kind, rarity, discover) {
  if (kind === "exotic") return discover ? 2 : 1;
  if (rarity === "Rare") return discover ? 4.25 : 3.25;
  if (rarity === "Masterwork") return discover ? 3 : 2;
  return discover ? 2 : 1;
}
let rating = 0;
let bank = 0;
const marks = new Set([40, 75, 150, 225, 300, 400]);
for (const step of catalogSteps) {
  const recipe = recipes.get(step.recipeId);
  const rarity = items[step.itemId]?.rarity;
  const kind = xpKind(recipe, rarity);
  const before = rating;
  for (let n = 0; n < step.crafts; n += 1) {
    if (rating >= 400) break;
    const over = Math.max(0, rating - recipe.minRating);
    const span = kind === "item" ? 40 : kind === "exotic" ? 250 : 25;
    const multiplier =
      kind === "refinement" ? 0.3 : kind === "part" ? 0.6 : kind === "exotic" ? 1.85 : 1.4;
    const progress = 1 - over / span;
    const gain =
      progress <= 0
        ? 0
        : Math.round(
            xpRequired(rating + 1) * multiplier * progress * bonus(kind, rarity, step.discover),
          );
    bank += gain;
    while (rating < 400 && bank >= xpRequired(rating + 1)) {
      bank -= xpRequired(rating + 1);
      rating += 1;
    }
  }
  if ([...marks].some((mark) => before < mark && rating >= mark)) {
    console.log(`${items[step.itemId]?.name} -> ${rating} (${recipe.type} ${rarity} ${kind})`);
  }
}
console.log("final", rating, "bank", bank);
