import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../lib/armorsmith-catalog.json";
import { craftExperience, xpRequired } from "../lib/craft-xp";
import {
  armorsmithChecklist,
  armorsmithNeeds,
  armorsmithStepInsights,
  guideReaches,
} from "../lib/needs";

const items = catalog.items as Record<string, { name: string }>;

function idNamed(name: string) {
  const found = Object.entries(items).find(([, item]) => item.name === name);
  assert.ok(found, name);
  return Number(found[0]);
}

test("crafting xp matches the wiki example", () => {
  assert.equal(xpRequired(60), 864);
  assert.equal(xpRequired(76), 1003);
  assert.equal(craftExperience(59, 50, "part", 1), 332);
  let total = 0;
  for (let level = 1; level <= 400; level += 1) total += xpRequired(level);
  assert.equal(total, 2396677);
});

test("the armorsmith route reaches 400 and skips bronze once rating is 40", () => {
  assert.equal(guideReaches(0, 400), 400);
  const copper = idNamed("Copper Ore");
  const mithril = idNamed("Mithril Ore");
  const fromStart = armorsmithNeeds({
    discipline: "Armorsmith",
    fromRating: 0,
    toRating: 400,
    owned: new Map(),
    inventory: "known",
  });
  const fromForty = armorsmithNeeds({
    discipline: "Armorsmith",
    fromRating: 40,
    toRating: 400,
    owned: new Map(),
    inventory: "known",
  });
  const amount = (rows: { itemId: number; short: number }[], itemId: number) =>
    rows.find((row) => row.itemId === itemId)?.short ?? 0;
  assert.ok(amount(fromStart.rows, copper) > amount(fromForty.rows, copper));
  assert.equal(amount(fromForty.rows, copper), 0);
  assert.equal(amount(fromForty.rows, idNamed("Jute Scrap")), 0);
  assert.ok(amount(fromForty.rows, mithril) > 0);
});

test("the recipe checklist is the remaining crafts in order", () => {
  const list = armorsmithChecklist({ discipline: "Armorsmith", fromRating: 40, toRating: 400 });
  assert.equal(list.rows[0]?.name, "Bronze Helmet Casing");
  assert.equal(list.rows[0]?.crafts, 3);
  assert.equal(list.rows[0]?.discover, false);
  assert.ok(list.rows.some((row) => row.discover));
  const tailor = armorsmithChecklist({ discipline: "Tailor", fromRating: 10, toRating: 400 });
  assert.equal(tailor.supported, false);
  assert.equal(tailor.rows.length, 0);
});

test("owned materials drop off the list and a covered stack is omitted", () => {
  const mithril = idNamed("Mithril Ore");
  const empty = armorsmithNeeds({
    discipline: "Armorsmith",
    fromRating: 40,
    toRating: 400,
    owned: new Map(),
    inventory: "known",
  });
  const need = empty.rows.find((row) => row.itemId === mithril);
  assert.ok(need);
  const covered = armorsmithNeeds({
    discipline: "Armorsmith",
    fromRating: 40,
    toRating: 400,
    owned: new Map([[mithril, need.need]]),
    inventory: "known",
  });
  assert.equal(
    covered.rows.some((row) => row.itemId === mithril),
    false,
  );
  const partial = armorsmithNeeds({
    discipline: "Armorsmith",
    fromRating: 40,
    toRating: 400,
    owned: new Map([[mithril, 1]]),
    inventory: "partial",
  });
  const row = partial.rows.find((item) => item.itemId === mithril);
  assert.equal(row?.short, need.need - 1);
  assert.equal(row?.have, 1);
});

test("a missing inventory is not stored as owning zero", () => {
  const list = armorsmithNeeds({
    discipline: "Armorsmith",
    fromRating: 40,
    toRating: 400,
    owned: null,
    inventory: "missing",
  });
  assert.equal(list.inventory, "missing");
  assert.ok(list.rows.length > 0);
  assert.ok(list.rows.every((row) => row.have === null));
});

test("step insights split owned ingredients, shorts, and the craft order", () => {
  const list = armorsmithChecklist({ discipline: "Armorsmith", fromRating: 40, toRating: 400 });
  const recipe = Object.values(
    catalog.recipes as Record<
      string,
      { id: number; ingredients: { itemId: number; count: number }[] }
    >,
  ).find((row) => row.id === list.rows[0]?.recipeId);
  const ingredient = recipe?.ingredients[0]?.itemId;
  assert.equal(typeof ingredient, "number");
  const insights = armorsmithStepInsights({
    discipline: "Armorsmith",
    fromRating: 40,
    toRating: 400,
    owned: new Map([[ingredient!, 4]]),
    places: new Map([[ingredient!, { bags: 0, bank: 0, materials: 4, shared: 0 }]]),
  });
  const held = insights.owned.find((line) => line.itemId === ingredient);
  assert.ok(held);
  assert.match(held.note, /Materials 4/);
  assert.equal(insights.craft[0]?.name, "Bronze Helmet Casing");
  assert.ok(insights.buy.length > 0);
  const tailor = armorsmithStepInsights({
    discipline: "Tailor",
    fromRating: 10,
    toRating: 400,
    owned: new Map(),
    places: new Map(),
  });
  assert.equal(tailor.supported, false);
  assert.equal(tailor.owned.length, 0);
});

test("other disciplines and a finished rating do not invent a shopping list", () => {
  const tailor = armorsmithNeeds({
    discipline: "Tailor",
    fromRating: 10,
    toRating: 400,
    owned: new Map(),
    inventory: "known",
  });
  assert.equal(tailor.supported, false);
  assert.equal(tailor.rows.length, 0);
  const done = armorsmithNeeds({
    discipline: "Armorsmith",
    fromRating: 400,
    toRating: 400,
    owned: new Map(),
    inventory: "known",
  });
  assert.equal(done.done, true);
  assert.equal(done.rows.length, 0);
});
