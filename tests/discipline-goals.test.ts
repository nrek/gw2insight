import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase } from "../lib/db";
import { craftRequest, nextBatch } from "../lib/insight/batch";
import { craftHref, pinCraft, readCraftPin, updateCraftRating } from "../lib/insight/craft-goals";
import {
  disciplineGoalId,
  disciplineRecipe,
  findGoalRecipes,
  goalCatalogDue,
  refreshGoalCatalog,
} from "../lib/insight/discipline-goals";
import { listInsightGoals } from "../lib/insight/goals";
import { planForProfile } from "../lib/insight/source";
import { createProfile } from "../lib/profiles";
import { saveSnapshot } from "../lib/snapshots";

const now = Date.parse("2026-12-08T20:00:00Z");
const nextWeek = now + 8 * 24 * 60 * 60_000;
const copper = { type: "Item", id: 19697, count: 2 };
const wire = (
  id: number,
  output: number,
  disciplines: string[],
  minRating = 0,
  ingredients = [copper],
) => ({
  id,
  output_item_id: output,
  output_item_count: 5,
  disciplines,
  min_rating: minRating,
  flags: ["AutoLearned"],
  type: "Refinement",
  ingredients,
});
const wires = [
  wire(11540, 72752, ["Armorsmith", "Tailor"], 200),
  wire(11541, 72752, ["Armorsmith"], 225),
  wire(99001, 99010, ["Chef"], 50),
  wire(99002, 99011, ["Chef"], 45, [{ type: "Currency", id: 1, count: 2 }]),
  wire(99003, 99012, ["Chef"], 25),
];
const items = [
  { id: 72752, name: "Cotton Patch" },
  { id: 99010, name: "Crème Example" },
  { id: 99011, name: "Unsupported Example" },
  { id: 99012, name: "" },
  { id: 19697, name: "Copper Ore" },
];

async function source(path: string) {
  if (path === "recipes") return wires.map((entry) => entry.id);
  if (path === "items") return items.map((entry) => entry.id);
  const [resource, query] = path.split("?ids=");
  const ids = query.split(",").map(Number);
  return (resource === "recipes" ? wires : items).filter((entry) => ids.includes(entry.id));
}

test("cached browse groups verified IDs by discipline and never treats output IDs as recipe IDs", async () => {
  const db = openDatabase(":memory:");
  try {
    assert.equal(findGoalRecipes(db, "Chef", "loaf", 0).recipes[0]?.name, "Loaf of Bread");
    assert.equal(findGoalRecipes(db, "Chef", "", 0).coverage, "loading");
    assert.equal(goalCatalogDue(db, now), true);
    assert.deepEqual(await refreshGoalCatalog(db, { now, fetcher: source }), {
      recipes: 4,
      excluded: 2,
    });
    assert.equal(findGoalRecipes(db, "Chef", "creme", 100).coverage, "ready");
    assert.deepEqual(
      findGoalRecipes(db, "Chef", "creme", 100).recipes.map((recipe) => recipe.id),
      [99001],
    );
    assert.deepEqual(
      findGoalRecipes(db, "Armorsmith", "patch cotton", 201).recipes.map((recipe) => recipe.id),
      [11540, 11541],
    );
    assert.deepEqual(
      findGoalRecipes(db, "Tailor", "#11540", 0).recipes.map((recipe) => recipe.id),
      [11540],
    );
    assert.deepEqual(findGoalRecipes(db, "Chef", "cotton patch", 201).recipes, []);
    assert.deepEqual(findGoalRecipes(db, "Chef", "unsupported", 100).recipes, []);
    assert.deepEqual(findGoalRecipes(db, "Armorsmith", "72752", 201).recipes, []);
    assert.equal(disciplineRecipe(db, "Chef", 11540), null);
    assert.equal(disciplineRecipe(db, "Tailor", 11540)?.outputCount, 5);
    assert.equal(goalCatalogDue(db, now + 1000), false);
  } finally {
    db.close();
  }
});

test("incomplete upstream data leaves the last complete generation untouched", async () => {
  const db = openDatabase(":memory:");
  try {
    await refreshGoalCatalog(db, { now, fetcher: source });
    await assert.rejects(
      refreshGoalCatalog(db, {
        now: nextWeek,
        fetcher: async (path) => (path.startsWith("items?ids=") ? [] : source(path)),
      }),
      /Incomplete ArenaNet items batch/,
    );
    assert.equal(findGoalRecipes(db, "Chef", "creme", 100).recipes[0]?.id, 99001);
    assert.equal(findGoalRecipes(db, "Chef", "", 0).coverage, "ready");
    assert.equal(goalCatalogDue(db, nextWeek + 1000), false);
    assert.ok(await refreshGoalCatalog(db, { now: nextWeek + 1001, fetcher: source, force: true }));
  } finally {
    db.close();
  }
});

test("a cold refresh is deduplicated and failure leaves verified starters available", async () => {
  const db = openDatabase(":memory:");
  try {
    let reject!: (error: Error) => void;
    const fetcher = () =>
      new Promise<never>((_, fail) => {
        reject = fail;
      });
    const pending = refreshGoalCatalog(db, { now, fetcher });
    assert.equal(
      await refreshGoalCatalog(db, { now: now + 100, fetcher: source, force: true }),
      null,
    );
    reject(new Error("ArenaNet unavailable"));
    await assert.rejects(pending, /ArenaNet unavailable/);
    const result = findGoalRecipes(db, "Chef", "", 0);
    assert.equal(result.coverage, "unavailable");
    assert.ok(result.recipes.some((recipe) => recipe.name === "Loaf of Bread"));
  } finally {
    db.close();
  }
});

test("the first page is capped but exact ID can still select recipes beyond it", async () => {
  const db = openDatabase(":memory:");
  try {
    const recipes = Array.from({ length: 45 }, (_, i) => wire(88000 + i, 88100 + i, ["Chef"], 80));
    const names = recipes.map((recipe, i) => ({
      id: recipe.output_item_id,
      name: `Fixture Dish ${String(i).padStart(2, "0")}`,
    }));
    await refreshGoalCatalog(db, {
      now,
      fetcher: async (path) => {
        if (path === "recipes") return recipes.map((recipe) => recipe.id);
        if (path === "items") return names.map((item) => item.id);
        return path.startsWith("recipes?") ? recipes : names;
      },
    });
    const results = findGoalRecipes(db, "Chef", "Fixture Dish", 100);
    assert.equal(results.more, true);
    assert.equal(results.recipes.length, 40);
    assert.ok(!results.recipes.some((recipe) => recipe.id === 88044));
    assert.equal(findGoalRecipes(db, "Chef", "#88044", 100).recipes[0]?.id, 88044);
  } finally {
    db.close();
  }
});

test("selected catalog recipes round-trip by exact ID and quantity through the planner and existing pin", async () => {
  const db = openDatabase(":memory:");
  try {
    await refreshGoalCatalog(db, { now, fetcher: source });
    assert.equal(disciplineGoalId("trapper"), 9796);
    assert.equal(disciplineGoalId(undefined), 0);
    assert.equal(disciplineGoalId("0"), 0);
    assert.equal(disciplineGoalId(["11540", "11541"]), null);
    assert.equal(disciplineGoalId("11540e1"), null);
    const request = craftRequest({
      actor: "Fixture",
      discipline: "Armorsmith",
      intent: "item",
      target: 400,
      checkpoint: null,
      recipeId: disciplineGoalId("11540"),
      quantity: 6,
      preference: "owned",
      protected: [],
    })!;
    const profile = createProfile(db, { name: "Fixture", apiKey: null, permissions: [] });
    const at = new Date(now).toISOString();
    const write = (resource: Parameters<typeof saveSnapshot>[2], payload: unknown) =>
      saveSnapshot(db, profile.id, resource, { ok: true, payload }, at);
    write("account", { id: "fixture" });
    write("characters", [
      {
        name: request.actor,
        level: 80,
        crafting: [{ discipline: "Armorsmith", rating: 200, active: true }],
        recipes: [],
        bags: [{ inventory: [] }],
      },
    ]);
    write("materials", [{ id: 19697, count: 4 }]);
    write("bank", []);
    write("shared", []);
    write("recipes", []);
    const result = await planForProfile(db, profile.id, request, now);
    assert.equal(result.plan.primary?.recipe.id, 11540);
    assert.equal(result.plan.primary?.crafts, 2);
    assert.equal(result.plan.primary?.fulfilled, true);
    const blocked = nextBatch({ ...result.input, rating: 199 });
    assert.equal(blocked.primary, null);
    assert.equal(blocked.blocked[0]?.recipe.id, 11540);
    const id = pinCraft(db, profile.id, request);
    assert.equal(pinCraft(db, profile.id, request), id);
    const fromPin = readCraftPin(listInsightGoals(db, profile.id)[0])?.request;
    assert.deepEqual(fromPin, request);
    assert.match(craftHref(request), /[?&]item=11540&quantity=6(?:&|$)/);
    assert.equal((await planForProfile(db, profile.id, fromPin!, now)).revision, result.revision);
  } finally {
    db.close();
  }
});

test("editing a pinned level plan preserves history and allows re-adding its original target", () => {
  const db = openDatabase(":memory:");
  try {
    const owner = createProfile(db, { name: "Fixture", apiKey: null, permissions: [] });
    saveSnapshot(
      db,
      owner.id,
      "characters",
      {
        ok: true,
        payload: [
          {
            name: "Fixture",
            level: 80,
            crafting: [{ discipline: "Chef", rating: 200, active: true }],
          },
        ],
      },
      new Date().toISOString(),
    );
    const request = craftRequest({
      actor: "Fixture",
      discipline: "Chef",
      intent: "level",
      target: 400,
      quantity: 1,
      checkpoint: 350,
      preference: "gold",
      protected: [[42, 3]],
    })!;
    const id = pinCraft(db, owner.id, request);
    db.prepare("INSERT INTO craft_batches VALUES (?, 'old', '{}', 'now')").run(id);
    db.prepare(
      "INSERT INTO craft_confirmations (goal_id,revision,payload,confirmed_at) VALUES (?, 'done', '{}','now')",
    ).run(id);
    assert.throws(() => updateCraftRating(db, "other", id, 250));
    updateCraftRating(db, owner.id, id, 250);
    const edited = listInsightGoals(db, owner.id)[0];
    assert.equal(edited.title, "Chef to 250");
    const lowered = { ...request, target: 250, checkpoint: null };
    assert.deepEqual(readCraftPin(edited)?.request, lowered);
    assert.ok(!db.prepare("SELECT 1 FROM craft_batches WHERE goal_id=?").get(id));
    assert.ok(db.prepare("SELECT 1 FROM craft_confirmations WHERE goal_id=?").get(id));
    db.prepare("DELETE FROM craft_confirmations").run();
    assert.equal(pinCraft(db, owner.id, lowered), id);
    assert.notEqual(pinCraft(db, owner.id, request), id);
    updateCraftRating(db, owner.id, id, 500);
    assert.equal(pinCraft(db, owner.id, { ...lowered, target: 500 }), id);
    assert.equal(listInsightGoals(db, owner.id).length, 2);
  } finally {
    db.close();
  }
});
