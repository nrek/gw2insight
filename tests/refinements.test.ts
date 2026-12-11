import assert from "node:assert/strict";
import test from "node:test";
import { refinementViews, type StoredRecipe } from "../lib/refinements";
import { wikiPageUrl } from "../lib/wiki";

const catalog = new Map([
  [19697, { name: "Copper Ore", icon: null }],
  [19680, { name: "Copper Ingot", icon: null }],
  [19704, { name: "Lump of Tin", icon: null }],
  [19679, { name: "Bronze Ingot", icon: null }],
  [20796, { name: "Bloodstone Shard", icon: null }],
  [19685, { name: "Mystic Coin", icon: null }],
]);

function recipe(
  id: number,
  type: string,
  outputId: number,
  ingredients: Array<[number, number]>,
  outputCount = 1,
): StoredRecipe {
  return {
    id,
    type,
    outputId,
    outputCount,
    ingredients: ingredients.map(([itemId, count]) => ({ itemId, count })),
  };
}

test("owned ore becomes the ingots that recipe can make", () => {
  const rows = refinementViews(
    [recipe(15, "Refinement", 19680, [[19697, 2]])],
    new Map([[19697, 10]]),
    catalog,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.outputName, "Copper Ingot");
  assert.equal(rows[0]?.canMake, 5);
  assert.equal(rows[0]?.kind, "refinement");
  assert.equal(rows[0]?.ingredients[0]?.short, 0);
});

test("a refinement short one ingredient stays visible and names the gap", () => {
  const rows = refinementViews(
    [
      recipe(16, "Refinement", 19679, [
        [19697, 10],
        [19704, 1],
      ]),
    ],
    new Map([[19697, 10]]),
    catalog,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.canMake, 0);
  const tin = rows[0]?.ingredients.find((ingredient) => ingredient.name === "Lump of Tin");
  assert.equal(tin?.short, 1);
  assert.equal(tin?.owned, 0);
});

test("a recipe that uses nothing owned is left out", () => {
  const rows = refinementViews(
    [recipe(15, "Refinement", 19680, [[19697, 2]])],
    new Map([[19704, 4]]),
    catalog,
  );
  assert.equal(rows.length, 0);
});

test("a shard recipe that is not a refinement is a combination", () => {
  const rows = refinementViews(
    [
      recipe(99, "Component", 19685, [
        [20796, 1],
        [19697, 1],
      ]),
    ],
    new Map([[20796, 3]]),
    catalog,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0]?.kind, "combination");
  assert.equal(rows[0]?.usesShard, true);
  assert.equal(rows[0]?.canMake, 0);
  const ore = rows[0]?.ingredients.find((ingredient) => ingredient.id === 19697);
  assert.equal(ore?.short, 1);
});

test("wiki links use the page title and skip instructions", () => {
  assert.equal(
    wikiPageUrl("Portal Invasion Closer"),
    "https://wiki.guildwars2.com/wiki/Portal_Invasion_Closer",
  );
  assert.equal(wikiPageUrl("Wizard's Vault"), "https://wiki.guildwars2.com/wiki/Wizard's_Vault");
  assert.equal(wikiPageUrl("Unknown"), null);
  assert.equal(wikiPageUrl("Use materials you already own"), null);
  assert.equal(wikiPageUrl("Nothing further is open."), null);
});
