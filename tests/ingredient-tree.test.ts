import { materialSteps } from "../lib/guide";
import assert from "node:assert/strict";
import test from "node:test";
import type { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../lib/db";
import { ingredientTrees, toMaterialProgress } from "../lib/ingredient-tree";
import { weaponTree } from "../lib/legendary-weapons";
import type { CatalogRecipe } from "../lib/insight/catalog";
import type { PriceRow } from "../lib/prices";
import type { CraftableRow } from "../lib/workshop-craftables";

function recipe(
  input: Partial<CatalogRecipe> & { id: number; name: string; outputItemId: number },
): CatalogRecipe {
  return {
    discipline: "Armorsmith",
    minRating: 0,
    type: "Component",
    rarity: "Basic",
    outputCount: 1,
    ingredients: [],
    unlock: "automatic",
    xpKind: "part",
    source: "fixture",
    ...input,
  };
}

function index(db: DatabaseSync, rows: CatalogRecipe[]) {
  const add = db.prepare(
    "INSERT INTO discipline_goal_recipes (discipline, recipe_id, search_name, min_rating, payload) VALUES (?, ?, ?, ?, ?)",
  );
  for (const row of rows)
    add.run(row.discipline, row.id, row.name.toLowerCase(), row.minRating, JSON.stringify(row));
}

function card(ingredients: CraftableRow["ingredients"]): CraftableRow {
  return {
    recipeId: 900,
    name: "Fixture Insignia",
    discipline: "Armorsmith",
    minRating: 175,
    type: "Insignia",
    outputItemId: 10900,
    outputCount: 1,
    crafts: 2,
    unlockConfirmed: true,
    ingredients,
  };
}

function quoteStub(sells: Map<number, number>, asked: number[][]) {
  return async (ids: number[]) => {
    asked.push([...ids].sort((a, b) => a - b));
    return new Map<number, PriceRow>(
      ids.map((id) => [id, { buy: null, sell: sells.get(id) ?? null }]),
    );
  };
}

test("Bolt expands missing gifts, skips owned branches and prices only deficits", async () => {
  const db = openDatabase(":memory:");
  const stock = new Map([
    [29181, 1],
    [19655, 1],
    [19672, 1],
    [19675, 5],
    [19721, 57],
  ]);
  const root = weaponTree("weapon-30699", stock)!;
  const asked: number[][] = [];
  const trees = await ingredientTrees(db, [root], stock, quoteStub(new Map([[19721, 20]]), asked));
  const [, gift, fortune, mastery] = trees.get(root.recipeId)!;
  assert.equal(gift.children.length, 0);
  const [clovers, ecto, magic, might] = fortune.children;
  assert.equal(clovers.short, 72);
  assert.equal(ecto.short, 193);
  assert.equal(ecto.sell, 20);
  const guide = materialSteps(trees.get(root.recipeId)!.map(toMaterialProgress));
  const purchase = guide.findIndex((step) => step.title === "Buy 193 × " + ecto.name);
  assert.ok(purchase >= 0);
  assert.match(guide[purchase].detail!, /3860 copper/);
  assert.ok(guide.findIndex((step) => step.title.startsWith("Make " + fortune.name)) > purchase);
  assert.equal(
    guide.some((step) => step.title.startsWith("Make " + gift.name)),
    false,
  );
  assert.equal(might.children.length, 0);
  assert.equal(magic.children.length, 4);
  assert.equal(magic.children.find((c) => c.itemId === 24277)?.children.length, 0);
  assert.equal(mastery.children.length, 4);
  assert.ok(!asked[0].includes(19672));
  assert.equal(stock.get(19721), 57);
  db.close();
});

test("a partially supplied Mystic Tribute scales subgifts to the remaining craft", async () => {
  const db = openDatabase(":memory:");
  const stock = new Map([[76530, 1]]);
  const root = weaponTree("weapon-76158", stock)!;
  const trees = await ingredientTrees(db, [root], stock, quoteStub(new Map(), []));
  const [magic, might] = trees.get(root.recipeId)![1].children;
  assert.equal(magic.recipe?.crafts, 1);
  assert.equal(magic.children[0].need, 1);
  assert.equal(might.children[0].need, 2);
  db.close();
});

test("Eternity reserves final dust before allocating Sunrise and Twilight materials", async () => {
  const db = openDatabase(":memory:");
  const stock = new Map([[24277, 255]]);
  const root = weaponTree("weapon-30689", stock)!;
  const trees = await ingredientTrees(db, [root], stock, quoteStub(new Map(), []));
  const [sunrise, twilight, dust] = trees.get(root.recipeId)!;
  const allocated = (item: typeof sunrise) =>
    item.children
      .find((c) => c.itemId === 19626)!
      .children.find((c) => c.itemId === 19673)!
      .children.find((c) => c.itemId === 24277)!.have;
  assert.equal(dust.have, 5);
  assert.equal(allocated(sunrise) + allocated(twilight), 250);
  db.close();
});

test("a chain expands to raw leaves and only short items are priced", async () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({
        id: 701,
        name: "Fixture Bolt",
        outputItemId: 300,
        type: "Refinement",
        ingredients: [{ itemId: 310, name: "Fixture Scrap", count: 2 }],
      }),
    ]);
    const counts = new Map([
      [300, 5],
      [301, 2],
      [310, 0],
    ]);
    const asked: number[][] = [];
    const trees = await ingredientTrees(
      db,
      [
        card([
          { itemId: 300, name: "Fixture Bolt", need: 1, have: 5 },
          { itemId: 301, name: "Fixture Scale", need: 3, have: 2 },
        ]),
      ],
      counts,
      quoteStub(new Map([[301, 128]]), asked),
    );

    const roots = trees.get(900);
    assert.ok(roots);
    const [bolt, scale] = roots;
    assert.deepEqual(
      { need: bolt.need, have: bolt.have, short: bolt.short, sell: bolt.sell },
      { need: 1, have: 5, short: 0, sell: null },
    );
    assert.equal(bolt.children.length, 1);
    assert.deepEqual(
      {
        itemId: bolt.children[0].itemId,
        need: bolt.children[0].need,
        have: bolt.children[0].have,
        short: bolt.children[0].short,
      },
      { itemId: 310, need: 2, have: 0, short: 2 },
    );
    assert.equal(bolt.children[0].sell, null);
    assert.deepEqual({ short: scale.short, sell: scale.sell }, { short: 1, sell: 128 });
    assert.deepEqual(asked, [[301, 310]]);
  } finally {
    db.close();
  }
});

test("needs scale by whole crafts of a multi-output recipe", async () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({
        id: 702,
        name: "Fixture Ingot",
        outputItemId: 400,
        outputCount: 2,
        ingredients: [{ itemId: 410, name: "Fixture Ore", count: 3 }],
      }),
    ]);
    const trees = await ingredientTrees(
      db,
      [card([{ itemId: 400, name: "Fixture Ingot", need: 3, have: 3 }])],
      new Map([
        [400, 3],
        [410, 0],
      ]),
      quoteStub(new Map(), []),
    );
    const ore = trees.get(900)![0].children[0];
    // 3 needed at 2 per craft = 2 crafts = 6 ore
    assert.deepEqual(
      { itemId: ore.itemId, need: ore.need, short: ore.short },
      { itemId: 410, need: 6, short: 6 },
    );
  } finally {
    db.close();
  }
});

test("a recipe cycle stops instead of recursing forever", async () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({
        id: 703,
        name: "Fixture Alpha",
        outputItemId: 500,
        ingredients: [{ itemId: 501, name: "Fixture Beta", count: 1 }],
      }),
      recipe({
        id: 704,
        name: "Fixture Beta",
        outputItemId: 501,
        ingredients: [{ itemId: 500, name: "Fixture Alpha", count: 1 }],
      }),
    ]);
    const trees = await ingredientTrees(
      db,
      [card([{ itemId: 500, name: "Fixture Alpha", need: 1, have: 1 }])],
      new Map([[500, 1]]),
      quoteStub(new Map(), []),
    );
    const alpha = trees.get(900)![0];
    const beta = alpha.children[0];
    assert.equal(beta.itemId, 501);
    const alphaAgain = beta.children[0];
    assert.equal(alphaAgain.itemId, 500);
    assert.deepEqual(alphaAgain.children, []);
  } finally {
    db.close();
  }
});

test("the lowest-rating maker wins when two recipes output the same item", async () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({
        id: 705,
        name: "Costly Fixture",
        outputItemId: 600,
        minRating: 400,
        ingredients: [{ itemId: 610, name: "Rare Fixture Part", count: 9 }],
      }),
      recipe({
        id: 706,
        name: "Cheap Fixture",
        outputItemId: 600,
        minRating: 25,
        ingredients: [{ itemId: 611, name: "Common Fixture Part", count: 1 }],
      }),
    ]);
    const trees = await ingredientTrees(
      db,
      [card([{ itemId: 600, name: "Fixture", need: 1, have: 1 }])],
      new Map([
        [600, 1],
        [611, 4],
      ]),
      quoteStub(new Map(), []),
    );
    const fixture = trees.get(900)![0];
    assert.equal(fixture.children.length, 1);
    assert.equal(fixture.children[0].itemId, 611);
  } finally {
    db.close();
  }
});

test("a deterministic forge entry is the maker when no crafting recipe exists", async () => {
  const db = openDatabase(":memory:");
  try {
    // Mystic Tribute (forge) needs Gift of Condensed Magic 76530, which is only
    // makeable at the forge from four gifts; Gift of Blood 71655 has an indexed
    // crafting recipe, so the crafting maker wins below the forge maker.
    index(db, [
      recipe({
        id: 11736,
        name: "Gift of Blood",
        outputItemId: 71655,
        minRating: 400,
        ingredients: [{ itemId: 24294, name: "Vial of Potent Blood", count: 250 }],
      }),
    ]);
    const trees = await ingredientTrees(
      db,
      [
        {
          recipeId: "forge:mystic-tribute",
          ingredients: [{ itemId: 76530, name: "Gift of Condensed Magic", need: 2 }],
        },
      ],
      new Map(),
      quoteStub(new Map(), []),
    );
    const condensed = trees.get("forge:mystic-tribute")![0];
    assert.equal(condensed.children.length, 4);
    assert.equal(
      condensed.recipe?.source,
      "https://wiki.guildwars2.com/wiki/Gift_of_Condensed_Magic",
    );
    const blood = condensed.children.find((child) => child.itemId === 71655);
    assert.ok(blood);
    // 2 condensed needed → 2 of each gift → crafting recipe expands the blood gift.
    assert.equal(blood.need, 2);
    assert.equal(blood.children[0]?.itemId, 24294);
    assert.equal(blood.children[0]?.need, 500);
  } finally {
    db.close();
  }
});

test("nodes carry maker metadata and adapt to the shared drill-down shape", async () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({
        id: 707,
        name: "Fixture Lining",
        outputItemId: 650,
        outputCount: 2,
        ingredients: [
          { itemId: 651, name: "Fixture Bolt", count: 2 },
          { itemId: 652, name: "Fixture Thread", count: 1 },
        ],
      }),
    ]);
    const counts = new Map([
      [650, 1],
      [651, 9],
      [652, 0],
    ]);
    const trees = await ingredientTrees(
      db,
      [card([{ itemId: 650, name: "Fixture Lining", need: 3, have: 1 }])],
      counts,
      quoteStub(new Map([[652, 64]]), []),
    );
    const lining = trees.get(900)![0];
    // 3 needed at 2 per craft = 2 crafts; thread stock (0) limits supplied crafts.
    assert.deepEqual(lining.recipe, { source: "fixture", crafts: 2, yield: 2, suppliedCrafts: 0 });

    const progress = toMaterialProgress(lining);
    assert.deepEqual(
      { have: progress.have, need: progress.need, partial: progress.partial },
      { have: 1, need: 3, partial: false },
    );
    assert.deepEqual(progress.recipe, {
      source: "fixture",
      crafts: 2,
      yield: 2,
      suppliedCrafts: 0,
      note: null,
    });
    assert.deepEqual(progress.shortfall, { count: 2, sell: null });
    const bolt = progress.children.find((child) => child.itemId === 651)!;
    const thread = progress.children.find((child) => child.itemId === 652)!;
    // Stock on hand (9) caps at the row's need for the gauge.
    assert.deepEqual(
      { have: bolt.have, need: bolt.need, shortfall: bolt.shortfall },
      { have: 4, need: 4, shortfall: undefined },
    );
    assert.equal(thread.recipe, undefined);
    assert.deepEqual(thread.shortfall, { count: 2, sell: 64 });
  } finally {
    db.close();
  }
});

test("a long chain stops at the depth cap", async () => {
  const db = openDatabase(":memory:");
  try {
    const chain: CatalogRecipe[] = [];
    for (let step = 0; step < 10; step += 1) {
      chain.push(
        recipe({
          id: 720 + step,
          name: `Fixture Step ${step}`,
          outputItemId: 800 + step,
          ingredients: [{ itemId: 801 + step, name: `Fixture Step ${step + 1}`, count: 1 }],
        }),
      );
    }
    index(db, chain);
    const trees = await ingredientTrees(
      db,
      [card([{ itemId: 800, name: "Fixture Step 0", need: 1, have: 1 }])],
      new Map(),
      quoteStub(new Map(), []),
    );
    let depth = 0;
    let cursor = trees.get(900)![0];
    while (cursor.children.length > 0) {
      cursor = cursor.children[0];
      depth += 1;
    }
    assert.equal(depth, 5);
  } finally {
    db.close();
  }
});
