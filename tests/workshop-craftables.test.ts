import assert from "node:assert/strict";
import test from "node:test";
import type { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../lib/db";
import type { CatalogRecipe } from "../lib/insight/catalog";
import { consumersFor, rawMaterialRows } from "../lib/raw-materials";
import type { RefinementView } from "../lib/refinements";
import {
  activeStations,
  listCraftables,
  listDisciplineRecipes,
  recipeView,
  listDiscoveries,
  pickStation,
  ratingBands,
} from "../lib/workshop-craftables";

function recipe(
  input: Partial<CatalogRecipe> & {
    id: number;
    name: string;
    discipline: CatalogRecipe["discipline"];
  },
): CatalogRecipe {
  return {
    minRating: 0,
    type: "Component",
    rarity: "Basic",
    outputItemId: input.id + 10_000,
    outputCount: 1,
    ingredients: [{ itemId: 1, name: "Ore", count: 2 }],
    unlock: "automatic",
    xpKind: "part",
    source: "fixture",
    ...input,
  };
}

function index(db: DatabaseSync, rows: CatalogRecipe[], imported = true) {
  const add = db.prepare(
    "INSERT INTO discipline_goal_recipes (discipline, recipe_id, search_name, min_rating, payload) VALUES (?, ?, ?, ?, ?)",
  );
  for (const row of rows)
    add.run(row.discipline, row.id, row.name.toLowerCase(), row.minRating, JSON.stringify(row));
  db.prepare(
    `INSERT INTO discipline_goal_catalog_state (id, attempted_at, imported_at, excluded, failed) VALUES (1, 1, ?, 0, 0)
     ON CONFLICT(id) DO UPDATE SET imported_at = excluded.imported_at`,
  ).run(imported ? 1 : null);
}

test("active stations ignore inactive, unknown, and malformed disciplines", () => {
  const stations = activeStations([
    { discipline: "Chef", rating: 400, active: true },
    { discipline: "Armorsmith", rating: 201, active: false },
    { discipline: "Cooking", rating: 10, active: true },
    { discipline: "Tailor", rating: "high", active: true },
    null,
  ]);
  assert.deepEqual(stations, [{ discipline: "Chef", rating: 400 }]);
});

test("both active stations contribute recipes and discoveries at their own ratings", () => {
  const db = openDatabase(":memory:");
  try {
    const stations = activeStations([
      { discipline: "Chef", rating: 0, active: true },
      { discipline: "Tailor", rating: 120, active: true },
      { discipline: "Jeweler", rating: 500, active: false },
    ]);
    const rows = [
      recipe({ id: 99001, name: "Apple", discipline: "Chef" }),
      recipe({ id: 99002, name: "Cloth", discipline: "Tailor", minRating: 110 }),
      recipe({ id: 99003, name: "Soup", discipline: "Chef", minRating: 10 }),
    ];
    index(db, [
      ...rows,
      ...rows.map((r) => ({
        ...r,
        id: r.id + 10,
        unlock: "discoverable" as const,
        ingredients: [...r.ingredients, { itemId: 2, name: "Fiber", count: 1 }],
      })),
    ]);
    const params = {
      stations,
      counts: new Map([[1, 4]]),
      known: new Set<number>(),
      unlockCoverage: true,
    };
    assert.deepEqual(
      listCraftables(db, params).rows.map((r) => r.discipline),
      ["Tailor", "Chef"],
    );
    assert.deepEqual(
      listDiscoveries(db, { ...params, station: null }).rows.map((r) => r.discipline),
      ["Tailor", "Chef"],
    );
    assert.deepEqual(
      listDiscoveries(db, { ...params, station: pickStation(stations, "Chef") }).rows.map(
        (r) => r.discipline,
      ),
      ["Chef"],
    );
  } finally {
    db.close();
  }
});

test("discipline filters count eligible outputs before paging and preserve level and name order", () => {
  const db = openDatabase(":memory:");
  try {
    const chef = { discipline: "Chef" as const, minRating: 50 };
    index(db, [
      recipe({ ...chef, id: 81, type: "Snack", name: "Zesty apple" }),
      recipe({ ...chef, id: 82, type: "Meal", name: "Baked apple" }),
      recipe({ ...chef, id: 83, type: "Soup", name: "Apple soup", minRating: 25 }),
      recipe({ ...chef, id: 84, type: "Refinement", name: "Salt" }),
      recipe({ ...chef, id: 85, type: "Feast", name: "Banquet", minRating: 150 }),
      recipe({
        ...chef,
        id: 86,
        type: "Potion",
        name: "Tonic",
        ingredients: [{ itemId: 9, name: "Water", count: 1 }],
      }),
      recipe({
        discipline: "Armorsmith",
        id: 87,
        type: "UpgradeComponent",
        name: "Superior Rune of the Trapper",
      }),
    ]);
    const base = {
      stations: [{ discipline: chef.discipline, rating: 100 }],
      counts: new Map([[1, 5]]),
      known: new Set<number>(),
      unlockCoverage: true,
      includeRefinements: true,
      category: "Food",
      limit: 2,
    };
    const first = listCraftables(db, base);
    assert.deepEqual(first.categories, [
      ["Crafting Material", 1],
      ["Food", 3],
    ]);
    assert.equal(first.total, 4);
    assert.deepEqual(
      first.rows.map((r) => r.name),
      ["Baked apple", "Zesty apple"],
    );
    assert.equal(first.truncated, true);
    assert.deepEqual(
      listCraftables(db, { ...base, offset: 2 }).rows.map((r) => r.name),
      ["Apple soup"],
    );
    const empty = listCraftables(db, { ...base, query: "salt" });
    assert.equal(empty.category, "Food");
    assert.equal(empty.rows.length, 0);
    assert.equal(empty.total, 1);
    const armor = listCraftables(db, {
      ...base,
      stations: [{ discipline: "Armorsmith", rating: 100 }],
    });
    assert.equal(armor.category, "");
    assert.deepEqual(armor.categories, [["Rune", 1]]);
  } finally {
    db.close();
  }
});

test("craftables honor rating, stock, and refinement exclusion, sorted rating desc then name", () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({ id: 1, name: "Zesty Stew", discipline: "Chef", minRating: 350 }),
      recipe({ id: 2, name: "Apple Tart", discipline: "Chef", minRating: 350 }),
      recipe({ id: 3, name: "Basic Dough", discipline: "Chef", minRating: 25, outputCount: 2 }),
      recipe({ id: 4, name: "Grandmaster Feast", discipline: "Chef", minRating: 450 }),
      recipe({ id: 5, name: "Cotton Bolt", discipline: "Chef", minRating: 25, type: "Refinement" }),
      recipe({
        id: 6,
        name: "Empty Plate",
        discipline: "Chef",
        minRating: 25,
        ingredients: [{ itemId: 9, name: "Clay", count: 5 }],
      }),
    ]);
    const view = listCraftables(db, {
      stations: [{ discipline: "Chef", rating: 400 }],
      counts: new Map([[1, 5]]),
      known: new Set(),
      unlockCoverage: false,
    });
    assert.deepEqual(
      view.rows.map((row) => row.name),
      ["Apple Tart", "Zesty Stew", "Basic Dough"],
    );
    const page = listCraftables(db, {
      stations: [{ discipline: "Chef", rating: 400 }],
      counts: new Map([[1, 5]]),
      known: new Set(),
      unlockCoverage: true,
      includeRefinements: true,
      offset: 2,
      limit: 2,
    });
    assert.deepEqual(
      page.rows.map((row) => row.name),
      ["Basic Dough", "Cotton Bolt"],
    );
    assert.equal(page.truncated, false);
    assert.equal(view.rows[0]?.crafts, 2);
    assert.equal(view.rows[2]?.outputCount, 2);
    assert.equal(view.coverage, "ready");
    assert.equal(view.truncated, false);
  } finally {
    db.close();
  }
});

test("stored unlock coverage excludes unconfirmed recipes; missing coverage keeps them with a note", () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({ id: 11, name: "Sheet Recipe", discipline: "Chef", unlock: "recipe-sheet" }),
      recipe({ id: 12, name: "Known Sheet", discipline: "Chef", unlock: "recipe-sheet" }),
      recipe({ id: 13, name: "Auto Recipe", discipline: "Chef", unlock: "automatic" }),
    ]);
    const base = {
      stations: [{ discipline: "Chef" as const, rating: 100 }],
      counts: new Map([[1, 10]]),
      known: new Set([12]),
    };
    const strict = listCraftables(db, { ...base, unlockCoverage: true });
    assert.deepEqual(strict.rows.map((row) => row.name).sort(), ["Auto Recipe", "Known Sheet"]);
    const loose = listCraftables(db, { ...base, unlockCoverage: false });
    assert.equal(loose.rows.length, 3);
    assert.equal(loose.rows.find((row) => row.name === "Sheet Recipe")?.unlockConfirmed, false);
    assert.equal(loose.rows.find((row) => row.name === "Known Sheet")?.unlockConfirmed, true);
  } finally {
    db.close();
  }
});

test("two stations deduplicate shared recipes, filter by query, and cap with a truncation flag", () => {
  const db = openDatabase(":memory:");
  try {
    const shared = recipe({ id: 21, name: "Shared Component", discipline: "Chef", minRating: 50 });
    index(db, [
      shared,
      { ...shared, discipline: "Armorsmith" },
      recipe({ id: 22, name: "Shared Plate", discipline: "Armorsmith", minRating: 75 }),
    ]);
    const counts = new Map([[1, 100]]);
    const both = listCraftables(db, {
      stations: [
        { discipline: "Armorsmith", rating: 500 },
        { discipline: "Chef", rating: 500 },
      ],
      counts,
      known: new Set(),
      unlockCoverage: false,
    });
    assert.deepEqual(
      both.rows.map((row) => `${row.discipline}:${row.recipeId}`),
      ["Armorsmith:22", "Armorsmith:21"],
    );
    const searched = listCraftables(db, {
      stations: [{ discipline: "Chef", rating: 500 }],
      counts,
      known: new Set(),
      unlockCoverage: false,
      query: "component",
    });
    assert.deepEqual(
      searched.rows.map((row) => row.recipeId),
      [21],
    );
    const capped = listCraftables(db, {
      stations: [
        { discipline: "Armorsmith", rating: 500 },
        { discipline: "Chef", rating: 500 },
      ],
      counts,
      known: new Set(),
      unlockCoverage: false,
      limit: 1,
    });
    assert.equal(capped.rows.length, 1);
    assert.equal(capped.truncated, true);
  } finally {
    db.close();
  }
});

test("pickStation only narrows active stations with a valid filter", () => {
  const stations = [
    { discipline: "Armorsmith" as const, rating: 400 },
    { discipline: "Weaponsmith" as const, rating: 225 },
  ];
  assert.deepEqual(pickStation(stations, "Weaponsmith"), {
    discipline: "Weaponsmith",
    rating: 225,
  });
  assert.equal(pickStation(stations, "Chef"), null);
  assert.equal(pickStation(stations, undefined), null);
  assert.equal(pickStation([], "Armorsmith"), null);
});

test("rating bands step down by 50 from the station rating and cap at 500", () => {
  assert.deepEqual(ratingBands(201), [200, 150, 100, 50, 0]);
  assert.deepEqual(ratingBands(49), [0]);
  assert.deepEqual(ratingBands(500), [500, 450, 400, 350, 300, 250, 200, 150, 100, 50, 0]);
  assert.deepEqual(ratingBands(525), [500, 450, 400, 350, 300, 250, 200, 150, 100, 50, 0]);
});

test("a rating band keeps only recipes with minRating in [band, band+50)", () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({ id: 41, name: "Low Dish", discipline: "Chef", minRating: 25 }),
      recipe({ id: 42, name: "Band Floor Dish", discipline: "Chef", minRating: 350 }),
      recipe({ id: 43, name: "Band Top Dish", discipline: "Chef", minRating: 399 }),
      recipe({ id: 44, name: "Above Band Dish", discipline: "Chef", minRating: 400 }),
    ]);
    const base = {
      stations: [{ discipline: "Chef" as const, rating: 450 }],
      counts: new Map([[1, 100]]),
      known: new Set<number>(),
      unlockCoverage: false,
    };
    const banded = listCraftables(db, { ...base, minRatingMin: 350, minRatingMaxExclusive: 400 });
    assert.deepEqual(
      banded.rows.map((row) => row.name),
      ["Band Top Dish", "Band Floor Dish"],
    );
    const all = listCraftables(db, base);
    assert.deepEqual(
      all.rows.map((row) => row.recipeId),
      [44, 43, 42, 41],
    );
  } finally {
    db.close();
  }
});

test("a cold index still offers craftable curated recipes and reports loading", () => {
  const db = openDatabase(":memory:");
  try {
    const view = listCraftables(db, {
      stations: [{ discipline: "Armorsmith", rating: 100 }],
      counts: new Map([
        [19720, 1],
        [24278, 3],
      ]),
      known: new Set(),
      unlockCoverage: false,
    });
    assert.equal(view.coverage, "loading");
    assert.ok(view.rows.some((row) => row.name === "Malign Jute Insignia"));
    assert.ok(!view.rows.some((row) => row.type === "Refinement"));
  } finally {
    db.close();
  }
});

test("raw material rows pair conversions with verified consumers and sort by capability", () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({
        id: 31,
        name: "Fixture Insignia",
        discipline: "Armorsmith",
        minRating: 25,
        ingredients: [{ itemId: 55501, name: "Fixture Weave", count: 1 }],
      }),
      recipe({
        id: 32,
        name: "Fixture Boots",
        discipline: "Armorsmith",
        minRating: 0,
        ingredients: [{ itemId: 55501, name: "Fixture Weave", count: 2 }],
      }),
      {
        ...recipe({
          id: 32,
          name: "Fixture Boots",
          discipline: "Tailor",
          minRating: 0,
          ingredients: [{ itemId: 55501, name: "Fixture Weave", count: 2 }],
        }),
      },
    ]);
    const views: RefinementView[] = [
      {
        recipeId: 9,
        outputId: 55501,
        outputName: "Fixture Weave",
        outputIcon: null,
        outputCount: 1,
        canMake: 32,
        usesShard: false,
        kind: "refinement",
        ingredients: [
          { id: 55500, name: "Fixture Scrap", icon: null, need: 2, owned: 64, short: 0 },
        ],
      },
      {
        recipeId: 16,
        outputId: 55502,
        outputName: "Fixture Ingot",
        outputIcon: null,
        outputCount: 5,
        canMake: 0,
        usesShard: false,
        kind: "refinement",
        ingredients: [
          { id: 55510, name: "Fixture Ore", icon: null, need: 10, owned: 4, short: 6 },
          { id: 55511, name: "Fixture Flux", icon: null, need: 1, owned: 0, short: 1 },
        ],
      },
      {
        recipeId: 40,
        outputId: 1,
        outputName: "Combo",
        outputIcon: null,
        outputCount: 1,
        canMake: 1,
        usesShard: true,
        kind: "combination",
        ingredients: [],
      },
    ];
    const rows = rawMaterialRows(db, views, "");
    assert.deepEqual(
      rows.map((row) => row.refinedName),
      ["Fixture Weave", "Fixture Ingot"],
    );
    assert.deepEqual(rows[0]?.usedIn, {
      items: [
        { name: "Fixture Boots", outputItemId: 10032 },
        { name: "Fixture Insignia", outputItemId: 10031 },
      ],
      more: 0,
    });
    assert.deepEqual(rows[1]?.usedIn, { items: [], more: 0 });
    assert.deepEqual(
      rawMaterialRows(db, views, "fixture ore").map((row) => row.refinedName),
      ["Fixture Ingot"],
    );
    assert.equal(consumersFor(db, 55501, 9)?.items.length, 2);
  } finally {
    db.close();
  }
});

test("an unindexed catalog returns null consumers unless the curated catalog knows a use", () => {
  const db = openDatabase(":memory:");
  try {
    assert.equal(consumersFor(db, 424242, 1), null);
    const curated = consumersFor(db, 19720, 9);
    assert.ok(curated && curated.items.some((use) => use.name === "Malign Jute Insignia"));
  } finally {
    db.close();
  }
});

test("discipline views separate level, unlock and material availability", () => {
  const db = openDatabase(":memory:");
  try {
    const chef = { discipline: "Chef" as const, minRating: 75 };
    index(db, [
      recipe({ ...chef, id: 881, name: "Fresh soup", type: "Soup" }),
      recipe({ ...chef, id: 882, name: "Apple tart", type: "Dessert", unlock: "recipe-sheet" }),
      recipe({
        ...chef,
        id: 883,
        name: "Dough",
        type: "Ingredient",
        ingredients: [{ itemId: 2, name: "Flour", count: 1 }],
      }),
      recipe({ ...chef, id: 884, name: "Spicy stew", type: "Meal", unlock: "discoverable" }),
      recipe({ ...chef, id: 885, name: "Feast", type: "Feast", minRating: 101 }),
      recipe({
        discipline: "Armorsmith",
        id: 886,
        type: "UpgradeComponent",
        name: "Superior Rune of Testing",
        unlock: "recipe-sheet",
      }),
      recipe({
        discipline: "Armorsmith",
        id: 887,
        type: "UpgradeComponent",
        name: "Superior Sigil of Testing",
        unlock: "recipe-sheet",
      }),
      recipe({ discipline: "Armorsmith", id: 888, type: "Sword", name: "Test blade" }),
    ]);
    const base = {
      station: { discipline: chef.discipline, rating: 100 },
      counts: new Map([[1, 2]]),
      known: new Set([882]),
      query: "",
      category: "",
      page: 1,
      limit: 12,
    };
    const list = (view: Parameters<typeof listDisciplineRecipes>[1]["view"], category = "") =>
      listDisciplineRecipes(db, { ...base, view, category });
    assert.deepEqual(
      list("ready").rows.map((r) => r.name),
      ["Apple tart", "Fresh soup"],
    );
    assert.deepEqual(
      list("materials").rows.map((r) => r.name),
      ["Dough"],
    );
    // The curated Chef catalog contributes an automatic level-zero recipe.
    assert.deepEqual(
      list("unlocked").rows.map((r) => r.name),
      ["Apple tart", "Dough", "Fresh soup", "Loaf of Bread"],
    );
    assert.equal(list("needed").rows[0]?.name, "Spicy stew");
    assert.equal(list("type", "Food").rows.length, 4);
    assert.equal(list("type", "Dessert").rows.length, 1);
    assert.equal(list("type").rows.length, 5);
    const armor = listDisciplineRecipes(db, {
      ...base,
      station: { discipline: "Armorsmith", rating: 100 },
      counts: new Map(),
      view: "type",
      category: "Rune",
    });
    assert.equal(armor.totals.ready, 0);
    assert.equal(armor.rows[0]?.recipeId, 886);
    assert.deepEqual(
      armor.types
        .map(([type]) => type)
        .filter((type) => ["Rune", "Sigil", "Sword", "Weapon", "Food"].includes(type)),
      ["Rune", "Sigil", "Sword", "Weapon"],
    );
    const searched = listDisciplineRecipes(db, {
      ...base,
      view: "type",
      query: "stew",
      category: "Food",
      page: 8,
      limit: 1,
    });
    assert.equal(searched.page, 1);
    assert.equal(searched.rows[0]?.unlockConfirmed, false);
    assert.equal(recipeView(undefined, "Rune"), "type");
    assert.equal(recipeView(undefined, undefined), "ready");
  } finally {
    db.close();
  }
});
