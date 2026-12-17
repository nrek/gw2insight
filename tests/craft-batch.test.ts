import assert from "node:assert/strict";
import test from "node:test";
import { craftExperience, xpRequired, milestoneXp, nextMilestone } from "../lib/craft-xp";
import { openDatabase } from "../lib/db";
import {
  milestoneCrafts,
  groupActions,
  nextBatch,
  sellFill,
  type CraftRequest,
  type Listing,
  type PlannerInput,
} from "../lib/insight/batch";
import { INSIGHT_RECIPES, type CatalogRecipe } from "../lib/insight/catalog";
import { confirmCraftBatch, craftHistory, issueBatch, pinCraft } from "../lib/insight/craft-goals";
import { exactProducers, hydrateRecipes, publicRecipes } from "../lib/insight/evidence";
import { listInsightGoals } from "../lib/insight/goals";
import {
  covered,
  materialProgress,
  materialRecipeProbeIds,
  progressPercent,
} from "../lib/insight/material-progress";
import { planForProfile, readCraftSource } from "../lib/insight/source";
import { createProfile } from "../lib/profiles";
import { saveSnapshot } from "../lib/snapshots";

const request: CraftRequest = {
  actor: "Enwrek Example",
  discipline: "Armorsmith",
  intent: "level",
  target: 400,
  checkpoint: 150,
  recipeId: null,
  quantity: 1,
  preference: "owned",
  protected: [],
};
const helm = INSIGHT_RECIPES.find((r) => r.id === 402)!;
const stock = (...pairs: [number, number][]) =>
  pairs.map(([itemId, count]) => ({ itemId, count, location: "Material storage" }));
const input = (partial: Partial<PlannerInput> = {}): PlannerInput => ({
  request,
  rating: 103,
  active: true,
  recipes: [helm],
  known: new Set(),
  unlockCoverage: true,
  inventoryComplete: true,
  stock: [],
  ...partial,
});
const components = stock([19808, 5], [13119, 5], [13118, 5]);

test("repeated action rows are grouped at their first dependency position", () => {
  const actions = groupActions([
    { tag: "Owned", name: "Thread", itemId: 1, count: 1, detail: "Bag 1" },
    { tag: "Craft", name: "Lining", recipeId: 2, count: 1, detail: "1 per craft" },
    { tag: "Owned", name: "Thread", itemId: 1, count: 1, detail: "Bag 1" },
    { tag: "Craft", name: "Lining", recipeId: 2, count: 1, detail: "1 per craft" },
  ]);
  assert.deepEqual(
    actions.map(({ tag, name, count }) => [tag, name, count]),
    [
      ["Owned", "Thread", 2],
      ["Craft", "Lining", 2],
    ],
  );
});

test("nested bill counts exact yields, allocates shared inputs once, and puts covered rows last", () => {
  const recipes = INSIGHT_RECIPES.filter((r) => [402, 55, 267, 275, 12].includes(r.id)).map((r) =>
    r.id === 12 ? { ...r, outputCount: 2 } : r,
  );
  const i = input({
    recipes,
    request: { ...request, intent: "item", recipeId: 402, quantity: 3 },
    stock: stock([10405, 1], [13119, 2], [19789, 2], [19739, 3], [24291, 6]),
    reserved: [[19739, 1]],
  });
  const plan = nextBatch(i);
  const root = materialProgress(i, plan.primary!);
  assert.deepEqual([root.have, root.need], [1, 3]);
  assert.equal(root.recipe?.crafts, 2);
  assert.deepEqual(
    root.children.map((r) => r.itemId),
    [19808, 13118, 13119],
  );
  assert.equal(covered(root.children[2]), true);
  assert.deepEqual(
    root.children[2].ownedRecipe?.ingredients.map((i) => [i.itemId, i.count]),
    [[19683, 1]],
  );
  assert.equal(root.children[2].children.length, 0);
  const [insignia, lining] = root.children;
  assert.deepEqual(
    lining.children.map((r) => r.itemId),
    [19740, 19789],
  );
  assert.equal(covered(lining.children[1]), true);
  assert.equal(insignia.children[0].recipe?.yield, 2);
  assert.equal(lining.children[0].recipe?.crafts, 2);
  const raw = [insignia, lining].map((r) => r.children[0].children[0]);
  assert.deepEqual(
    raw.map((row) => [row.have, row.need]),
    [
      [2, 2],
      [0, 4],
    ],
  );
  assert.equal(covered(insignia), false);
  assert.equal(covered(lining), false);
});

test("observed completion is distinct from partial coverage and planned output", () => {
  const i = input({
    inventoryComplete: false,
    stock: [
      { itemId: 19808, count: 99, location: "Bank", boundTo: "Alt" },
      ...stock([10405, 1], [13119, 1], [13118, 1]),
    ],
  });
  const plan = nextBatch(i);
  const goal = materialProgress(i, plan.blocked[0]);
  assert.equal(goal.have, 0); // A finished helm cannot satisfy a leveling batch.
  assert.equal(goal.children[0].have, null);
  assert.equal(goal.children[0].partial, true);
  assert.equal(covered(goal.children[0]), false);
  assert.equal(covered(goal.children[1]), true);
  const item = { ...i, request: { ...request, intent: "item" as const, recipeId: 402 } };
  const owned = materialProgress(item, nextBatch(item).primary!);
  assert.equal(covered(owned), true);
  assert.equal(owned.children.length, 0);
  assert.equal(owned.ownedRecipe?.ingredients.length, 3);
  assert.equal(progressPercent(399, 400), 99);
  assert.equal(progressPercent(401, 400), 100);
});

test("recipe references look up owned and missing exact outputs without probing the batch product", () => {
  const i = input({ stock: components });
  const plan = nextBatch(i);
  assert.deepEqual(materialRecipeProbeIds(i, plan.primary!), [19808, 13119, 13118]);
  const enriched = { ...i, recipes: [...i.recipes, INSIGHT_RECIPES.find((r) => r.id === 267)!] };
  assert.deepEqual(materialRecipeProbeIds(enriched, plan.primary!), [19808, 13118]);
  const view = materialProgress(enriched, plan.primary!);
  const casing = view.children.find((r) => r.itemId === 13119)!;
  assert.equal(casing.have, casing.need);
  assert.ok(casing.ownedRecipe?.source.endsWith("/267"));
});

test("cached exact recipes explain owned cotton bolts without treating thread as craftable", async () => {
  const db = openDatabase(":memory:");
  try {
    const now = Date.now();
    const put = (kind: string, id: number, data: unknown) =>
      db
        .prepare(
          "INSERT INTO craft_evidence (kind, resource_id, payload, checked_at) VALUES (?, ?, ?, ?)",
        )
        .run(kind, id, JSON.stringify(data), new Date(now).toISOString());
    put("output", 19742, [7]);
    put("output", 19794, []);
    put("recipe", 7, {
      id: 7,
      output_item_id: 19742,
      output_item_count: 1,
      min_rating: 150,
      type: "Refinement",
      disciplines: ["Armorsmith"],
      flags: ["AutoLearned"],
      ingredients: [{ type: "Item", id: 19741, count: 2 }],
    });
    put("item", 19742, { name: "Bolt of Cotton", rarity: "Basic" });
    put("item", 19741, { name: "Cotton Scrap", rarity: "Basic" });
    const patch: CatalogRecipe = {
      ...helm,
      id: 11540,
      name: "Cotton Patch",
      outputItemId: 72752,
      outputCount: 5,
      minRating: 200,
      unlock: "automatic",
      ingredients: [
        { itemId: 19742, name: "Bolt of Cotton", count: 4 },
        { itemId: 19794, name: "Spool of Cotton Thread", count: 25 },
      ],
    };
    const i = input({
      request: { ...request, intent: "item", recipeId: patch.id, quantity: 5 },
      rating: 201,
      recipes: [patch],
      stock: stock([19742, 4], [19794, 25], [19741, 12]),
    });
    const batch = nextBatch(i).primary!;
    const refs = await publicRecipes(
      db,
      request.discipline,
      201,
      i.known,
      new Set(),
      materialRecipeProbeIds(i, batch),
      now,
      null,
      "reference",
    );
    const [bolt, thread] = materialProgress(
      {
        ...i,
        recipes: [...i.recipes, ...refs.recipes],
        producerStatus: refs.status,
      },
      batch,
    ).children;
    assert.deepEqual([bolt.have, bolt.need, bolt.ownedRecipe?.yield], [4, 4, 1]);
    assert.deepEqual(bolt.ownedRecipe?.ingredients, [
      { itemId: 19741, name: "Cotton Scrap", count: 2 },
    ]);
    assert.equal(bolt.children.length, 0);
    assert.equal(thread.ownedRecipe, undefined);
    assert.match(thread.recipeStatus!, /No producer in the public recipe index/);
  } finally {
    db.close();
  }
});

test("automatic leveling targets the next milestone and stops at available stock", () => {
  const plan = nextBatch(input({ request: { ...request, checkpoint: null }, stock: components }));
  assert.equal(plan.checkpoint, 125);
  assert.equal(plan.primary?.crafts, 5);
  assert.equal(plan.primary?.fulfilled, false);
  assert.equal(nextMilestone(390, 500), 400);
  assert.equal(nextMilestone(400, 500), 425);
  assert.equal(nextMilestone(390, 395), 395);
  assert.equal(nextMilestone(390, 500, 393), 393);
  assert.equal(nextMilestone(400, 500, 400), 425);
  assert.equal(
    milestoneXp(390, 400),
    Array.from({ length: 10 }, (_, i) => xpRequired(391 + i)).reduce((a, b) => a + b, 0),
  );
});

test("a milestone batch multiplies the parent recipe by crafts, not output yield", () => {
  const recipe = {
    ...helm,
    xpKind: "part" as const,
    rarity: null,
    minRating: 390,
    unlock: "automatic" as const,
    outputCount: 2,
    ingredients: [{ itemId: 42, name: "Component", count: 10 }],
  };
  const i = input({
    rating: 390,
    request: { ...request, checkpoint: null, target: 500 },
    recipes: [recipe],
    stock: stock([42, 40]),
  });
  const plan = nextBatch(i);
  assert.equal(plan.checkpoint, 400);
  assert.equal(plan.primary?.crafts, 4);
  const projected = milestoneCrafts(plan.primary!, 390, 400)!;
  assert.ok(projected > 4);
  const supplied = nextBatch({ ...i, stock: stock([42, projected * 10]) });
  assert.equal(supplied.primary?.crafts, projected);
  assert.equal(supplied.primary?.fulfilled, true);
  assert.equal(milestoneCrafts(plan.primary!, 390, 425), null);
  assert.equal(materialProgress(i, plan.primary!).children[0].need, 40);
  assert.equal(plan.primary?.actions.find((a) => a.itemId === 42)?.count, 40);
});

test("103 → checkpoint 150 → target 400: five crafts, finished stock affects only an item goal", () => {
  const withHelm = nextBatch(input({ stock: [...components, ...stock([10405, 1])] }));
  assert.equal(withHelm.checkpoint, 150);
  assert.equal(withHelm.primary?.crafts, 5);
  assert.equal(withHelm.primary?.discovered, 1);
  assert.equal(withHelm.primary?.blocker?.itemId, 19808);
  assert.deepEqual(withHelm.primary, nextBatch(input({ stock: components })).primary);
  const item = nextBatch(
    input({
      request: { ...request, intent: "item", recipeId: 402, quantity: 1 },
      stock: stock([10405, 1]),
    }),
  );
  assert.equal(item.primary?.crafts, 0);
  assert.equal(item.primary?.fulfilled, true);
});

test("one discovery uses one craft; already known and unknown are not presumed discoverable", () => {
  const discovered = nextBatch(input({ stock: components })).primary!;
  const known = nextBatch(input({ stock: components, known: new Set([402]) })).primary!;
  assert.equal(known.discovered, 0);
  assert.ok(discovered.xp > known.xp);
  assert.notEqual(known.xp, 5 * 1696);
  assert.equal(xpRequired(104), 1310);
  assert.equal(craftExperience(103, 100, "item", 1), 1696);
  assert.equal(craftExperience(103, 100, "item", 2), 3393);
  assert.equal(craftExperience(99, 100, "item", 1), 0);
  assert.equal(craftExperience(400, 400, "exotic", 1), 44452);
  const noUnlock = nextBatch(input({ stock: components, unlockCoverage: false }));
  assert.equal(noUnlock.primary, null);
  assert.match(noUnlock.blocked[0].blocker!.detail, /unverified/);
  const shortCheckpoint = nextBatch(
    input({ request: { ...request, checkpoint: 104 }, stock: components }),
  );
  assert.equal(shortCheckpoint.primary?.crafts, 1);
  assert.equal(shortCheckpoint.primary?.fulfilled, true);
});

test("shared wool is not counted twice; real recipe actions precede parent production", () => {
  const recipes = INSIGHT_RECIPES.filter((r) => [402, 55, 267, 275, 12, 19].includes(r.id));
  const raw = stock([19739, 6], [24291, 3], [19699, 3], [19789, 1]);
  const plan = nextBatch(input({ recipes, stock: raw }));
  assert.equal(plan.primary?.recipe.id, 402);
  assert.equal(plan.primary?.crafts, 1);
  assert.equal(
    plan.primary?.actions.filter((a) => a.itemId === 19739).reduce((n, a) => n + a.count, 0),
    6,
  );
  assert.equal(plan.primary?.actions.at(-1)?.recipeId, 402);
  for (const id of [55, 267, 275, 12, 19])
    assert.ok(
      plan.primary?.actions.some((a) => a.recipeId === id),
      String(id),
    );
  const protectedWool = nextBatch(input({ recipes, stock: raw, reserved: [[19739, 1]] }));
  assert.notEqual(protectedWool.primary?.recipe.id, 402);
});

test("a selected alternative becomes the focused leveling recipe", () => {
  const recipes = INSIGHT_RECIPES.filter((r) => [402, 55, 267, 275, 12, 19].includes(r.id));
  const raw = stock([19739, 6], [24291, 3], [19699, 3], [19789, 1]);
  const first = nextBatch(input({ recipes, stock: raw }));
  const alternative = first.alternative;
  assert.ok(alternative);
  const focused = nextBatch({
    ...input({ recipes, stock: raw }),
    request: { ...request, focusRecipeId: alternative.recipe.id },
  });
  assert.equal(focused.primary?.recipe.id, alternative.recipe.id);
});

test("an inactive actor and recipes above rating are never executable", () => {
  const inactive = nextBatch(input({ active: false, stock: components }));
  assert.equal(inactive.primary, null);
  assert.match(inactive.blocked[0].blocker!.detail, /Activate Armorsmith/);
  assert.equal(nextBatch(input({ rating: 99, stock: components })).primary, null);
});

test("Chef uses the same planner; unsupported stations and cyclic recipes stay blocked", () => {
  const bread = INSIGHT_RECIPES.find((r) => r.name === "Loaf of Bread")!;
  const supplies = stock(...bread.ingredients.map((i): [number, number] => [i.itemId, i.count]));
  const chef = input({
    request: { ...request, discipline: "Chef", checkpoint: 25 },
    recipes: INSIGHT_RECIPES,
    rating: 0,
    stock: supplies,
  });
  assert.equal(nextBatch(chef).primary?.recipe.id, bread.id);
  assert.equal(
    nextBatch({ ...chef, request: { ...chef.request, discipline: "Scribe" } }).primary,
    null,
  );
  const loop = {
    ...helm,
    unlock: "automatic",
    ingredients: [{ itemId: helm.outputItemId, name: helm.name, count: 1 }],
  } as CatalogRecipe;
  assert.match(nextBatch(input({ recipes: [loop] })).blocked[0].blocker!.detail, /Producer cycle/);
});

test("item goals learn a verified owned sheet or buy the output instead of claiming crafting XP", () => {
  const rune = INSIGHT_RECIPES.find((r) => r.id === 9796)!;
  const goal = { ...request, intent: "item" as const, recipeId: rune.id, quantity: 1 };
  const station = input({ request: goal, rating: 400, recipes: [rune] });
  const supplies = stock(
    [rune.sheetItemId!, 1],
    ...rune.ingredients.map((i): [number, number] => [i.itemId, i.count]),
  );
  const earned = nextBatch({ ...station, stock: supplies }).primary!;
  assert.equal(earned.crafts, 1);
  assert.ok(earned.actions.some((a) => a.tag === "Learn recipe"));
  const bought = nextBatch({
    ...station,
    active: false,
    wallet: new Map([[1, 150]]),
    listings: new Map([
      [
        rune.outputItemId,
        { checkedAt: new Date().toISOString(), offers: [{ count: 1, copper: 100 }] },
      ],
    ]),
  }).primary!;
  assert.equal(bought.purchasedOutput, 1);
  assert.equal(bought.xp, 0);
});

test("paid planning recommends the full affordable quantity instead of one purchased craft", () => {
  const recipe: CatalogRecipe = {
    ...helm,
    unlock: "automatic",
    ingredients: [{ itemId: 999001, name: "Test Ingot", count: 1 }],
  };
  const batch = nextBatch(
    input({
      request: { ...request, intent: "item", recipeId: recipe.id, quantity: 10 },
      recipes: [recipe],
      listings: new Map([
        [999001, { checkedAt: new Date().toISOString(), offers: [{ count: 10, copper: 1 }] }],
      ]),
      wallet: new Map([[1, 10]]),
    }),
  ).primary!;
  assert.equal(batch.crafts, 10);
  assert.equal(batch.fulfilled, true);
  assert.equal(batch.copper, 10);
  assert.equal(batch.actions.find((action) => action.tag === "Buy")?.count, 10);
  assert.equal(batch.actions.find((action) => action.tag === "Craft")?.count, 10);
});

test("partial stock buys only the remaining inputs and stops at the requested yield", () => {
  const recipe = { ...helm, outputCount: 2, ingredients: [{ itemId: 123, name: "Ore", count: 2 }] };
  const batch = nextBatch(
    input({
      request: { ...request, intent: "item", recipeId: recipe.id, quantity: 6 },
      recipes: [recipe],
      stock: stock([recipe.outputItemId, 2], [123, 3]),
      listings: new Map([
        [123, { checkedAt: new Date().toISOString(), offers: [{ count: 50, copper: 7 }] }],
      ]),
      wallet: new Map([[1, 1000]]),
    }),
  ).primary!;
  assert.equal(batch.crafts, 2);
  assert.equal(batch.copper, 7);
  assert.equal(batch.actions.find((a) => a.tag === "Buy")?.count, 1);
  assert.deepEqual(
    batch.actions.filter((a) => a.tag !== "Owned").map((a) => a.tag),
    ["Discover", "Buy", "Craft"],
  );
});

test("an eligible alternate can make a transferable component without earning the target XP", () => {
  const component = INSIGHT_RECIPES.find((r) => r.id === 55)!;
  const gated = { ...component, minRating: 125 };
  const alternates = [
    { actor: "Alt Example", discipline: "Armorsmith", rating: 125, known: new Set<number>() },
  ];
  const holdings = stock([19740, 1], [24291, 3], [13119, 1], [13118, 1]);
  const plan = nextBatch(input({ recipes: [helm, gated], stock: holdings, alternates }));
  assert.equal(plan.primary?.crafts, 1);
  assert.equal(plan.primary?.xp, 3393);
  assert.equal(plan.primary?.actions[0]?.tag, "Switch");
  assert.ok(
    plan.primary?.actions.some(
      (a) => a.tag === "Retrieve" && a.detail.includes("switch to Enwrek"),
    ),
  );
  const bound = holdings.map((s) => (s.itemId === 24291 ? { ...s, boundTo: request.actor } : s));
  assert.equal(
    nextBatch(input({ recipes: [helm, gated], stock: bound, alternates })).primary,
    null,
  );
});

test("partial depth and vendor bundles share the wallet ledger and keep surplus", () => {
  const listing = {
    checkedAt: new Date().toISOString(),
    offers: [
      { count: 1, copper: 10 },
      { count: 2, copper: 20 },
    ],
  };
  assert.deepEqual(sellFill(listing, 4), { filled: 3, copper: 50 });
  assert.deepEqual(sellFill(listing, 2, 1), { filled: 2, copper: 40 });
  const recipe = {
    ...helm,
    unlock: "automatic",
    ingredients: [
      { itemId: 1, name: "Thread", count: 3 },
      { itemId: 1, name: "Thread", count: 4 },
    ],
  } as CatalogRecipe;
  const sold: [number, Listing] = [1, { ...listing, offers: [{ count: 2, copper: 1 }] }];
  const i = input({
    recipes: [recipe],
    listings: new Map([sold]),
    vendor: [
      {
        itemId: 1,
        name: "Verified merchant",
        source: "fixture",
        bundle: 10,
        cost: 160,
        currency: 1,
        limit: 1,
        accessible: true,
      },
    ],
    wallet: new Map([[1, 160]]),
  });
  const batch = nextBatch(i).primary!;
  assert.equal(batch.copper, 160);
  assert.equal(batch.actions.filter((a) => a.tag === "Buy").length, 1);
  assert.equal(batch.actions[0].count, 10);
  assert.equal(nextBatch({ ...i, wallet: new Map([[1, 159]]) }).primary, null);
  assert.equal(nextBatch({ ...i, wallet: undefined }).primary, null);
  assert.match(
    nextBatch({ ...i, wallet: undefined }).blocked[0].blocker!.detail,
    /only shows 2 of 3/,
  );
});

test("typed exact-output lookup distinguishes a catalog miss from upstream failure", async () => {
  const db = openDatabase(":memory:");
  try {
    const calls: string[] = [];
    const mock = async (path: string) => {
      calls.push(path);
      return path.endsWith("19808") ? [55] : path.endsWith("13118") ? [] : null;
    };
    const now = Date.now();
    assert.deepEqual(await exactProducers(db, [19808, 13118, 13119], now, mock), [
      [19808, [55]],
      [13118, []],
      [13119, null],
    ]);
    await exactProducers(db, [19808, 13118, 13119], now + 1000, mock);
    assert.equal(calls.length, 3);
    const wire = {
      id: 55,
      output_item_id: 19808,
      output_item_count: 1,
      min_rating: 100,
      type: "Insignia",
      disciplines: ["Armorsmith", "Tailor"],
      flags: ["AutoLearned"],
      ingredients: [
        { type: "Item", id: 19740, count: 1 },
        { type: "Item", id: 24291, count: 3 },
      ],
    };
    const items = new Map([[19808, { name: "Strong Wool Insignia", rarity: "Fine" }]]);
    assert.deepEqual(
      hydrateRecipes(wire, items).map((r) => [r.id, r.discipline, r.unlock]),
      [
        [55, "Armorsmith", "automatic"],
        [55, "Tailor", "automatic"],
      ],
    );
    assert.deepEqual(
      hydrateRecipes(
        { ...wire, ingredients: [...wire.ingredients, { type: "Currency", id: 1, count: 3 }] },
        items,
      ),
      [],
    );
  } finally {
    db.close();
  }
});

function fixture() {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, {
    name: "Fixture",
    apiKey: "not-an-api-key",
    permissions: ["account", "characters", "inventories", "unlocks"],
  });
  const save = (rating: number, count: number, at: string) => {
    const write = (resource: Parameters<typeof saveSnapshot>[2], payload: unknown) =>
      saveSnapshot(db, profile.id, resource, { ok: true, payload }, at);
    write("account", { id: "fixture-account" });
    write("characters", [
      {
        name: request.actor,
        level: 80,
        crafting: [{ discipline: "Armorsmith", rating, active: true }],
        recipes: rating === 103 ? [] : [402],
        bags: [{ id: 999, inventory: [{ id: 10405, count: 1 }] }],
        equipment: [{ id: 19808 }],
      },
      {
        name: "Alt Example",
        level: 80,
        crafting: [{ discipline: "Armorsmith", rating: 280, active: true }],
        bags: [
          {
            inventory: [
              { id: 13118, count: 99, binding: "Character", bound_to: "Alt Example" },
              { id: 19789, count: 1, binding: "Account" },
            ],
          },
        ],
      },
    ]);
    write("bank", []);
    write("shared", []);
    write(
      "materials",
      components.map((s) => ({ id: s.itemId, count })),
    );
    write("recipes", rating === 103 ? [] : [402]);
  };
  save(103, 5, new Date().toISOString());
  return { db, profile, save };
}

test("two active disciplines on one character retain separate pins and live ratings", () => {
  const { db, profile } = fixture();
  try {
    const second = { ...request, discipline: "Tailor" as const };
    function update(rating: number) {
      saveSnapshot(db, profile.id, "characters", {
        ok: true,
        payload: [
          {
            name: request.actor,
            crafting: [
              { discipline: "Artificer", rating: 500, active: false },
              { discipline: request.discipline, rating: 103, active: true },
              { discipline: second.discipline, rating, active: true },
            ],
          },
        ],
      });
    }
    update(0);
    const firstId = pinCraft(db, profile.id, request);
    const secondId = pinCraft(db, profile.id, second);
    assert.notEqual(firstId, secondId);
    assert.equal(readCraftSource(db, profile.id, second).input.rating, 0);
    update(87);
    assert.equal(readCraftSource(db, profile.id, request).input.rating, 103);
    assert.equal(readCraftSource(db, profile.id, second).input.rating, 87);
    assert.equal(listInsightGoals(db, profile.id).filter((g) => g.pinned).length, 2);
  } finally {
    db.close();
  }
});

test("actor-bound stacks, last-good storage, profile isolation, and idempotent pin/refresh", async () => {
  const { db, profile, save } = fixture();
  try {
    const actor = readCraftSource(db, profile.id, request);
    assert.equal(actor.input.stock.find((s) => s.itemId === 13118)?.count, 5);
    assert.ok(actor.input.stock.some((s) => s.itemId === 19789 && s.transfer));
    assert.equal(
      actor.input.stock.some((s) => s.itemId === 999),
      false,
    );
    assert.equal(
      readCraftSource(db, profile.id, { ...request, actor: "Alt Example" }).input.rating,
      280,
    );
    saveSnapshot(db, profile.id, "bank", { ok: false, error: "ArenaNet unavailable." });
    assert.equal(
      readCraftSource(db, profile.id, request).coverage.find((c) => c.source === "Bank")?.state,
      "stale",
    );
    const id = pinCraft(db, profile.id, request);
    assert.equal(pinCraft(db, profile.id, request), id);
    assert.equal(listInsightGoals(db, profile.id).length, 1);
    const otherProfile = createProfile(db, { name: "Other", apiKey: null, permissions: [] });
    assert.equal(readCraftSource(db, otherProfile.id, request).input.stock.length, 0);
    const view = await planForProfile(db, profile.id, request);
    assert.equal(view.plan.primary?.crafts, 5);
    issueBatch(db, id, view);
    const revision = view.revision!;
    const load = async () => view;
    await assert.rejects(
      confirmCraftBatch(db, otherProfile.id, id, revision, null, load),
      /not found/,
    );
    assert.deepEqual(await confirmCraftBatch(db, profile.id, id, revision, 110, load), {
      recorded: true,
      retry: false,
    });
    assert.deepEqual(await confirmCraftBatch(db, profile.id, id, revision, 120, load), {
      recorded: true,
      retry: true,
    });
    assert.equal(craftHistory(db, profile.id, id, view).pending, true);
    assert.equal(craftHistory(db, profile.id, id, view).reportedRating, 110);
    const projected = readCraftSource(db, profile.id, request);
    assert.equal(projected.input.rating, 110);
    assert.equal(
      projected.input.stock
        .filter((row) => components.some((component) => component.itemId === row.itemId))
        .reduce((total, row) => total + row.count, 0),
      0,
    );
    assert.ok((await planForProfile(db, profile.id, request)).plan.blocked.length > 0);
    const future = Date.now() + 11 * 60_000;
    save(104, 0, new Date(future).toISOString());
    assert.equal(readCraftSource(db, profile.id, request, future).input.rating, 104);
    const later = new Date(Date.now() + 1000).toISOString();
    save(view.plan.primary!.rating, 0, later);
    const fresh = readCraftSource(db, profile.id, request);
    const reconciled = { ...view, ...fresh, plan: nextBatch(fresh.input) };
    assert.equal(craftHistory(db, profile.id, id, reconciled).pending, false);
    save(view.plan.primary!.rating, 10, new Date(Date.now() + 2000).toISOString());
    assert.equal(
      craftHistory(db, profile.id, id, { ...view, ...readCraftSource(db, profile.id, request) })
        .pending,
      false,
    );
  } finally {
    db.close();
  }
});
