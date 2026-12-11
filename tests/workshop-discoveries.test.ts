import assert from "node:assert/strict";
import test from "node:test";
import type { DatabaseSync } from "node:sqlite";
import { openDatabase } from "../lib/db";
import type { CatalogRecipe } from "../lib/insight/catalog";
import { listDiscoveries, type Station } from "../lib/workshop-craftables";

function recipe(
  input: Partial<CatalogRecipe> & {
    id: number;
    name: string;
    discipline: CatalogRecipe["discipline"];
  },
): CatalogRecipe {
  return {
    minRating: 0,
    type: "Insignia",
    rarity: "Fine",
    outputItemId: input.id + 10_000,
    outputCount: 1,
    ingredients: [
      { itemId: 1, name: "Jute Patch", count: 1 },
      { itemId: 2, name: "Glob of Gelatin", count: 3 },
    ],
    unlock: "unknown",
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

const chef: Station = { discipline: "Chef", rating: 400 };

function base(db: DatabaseSync, overrides: Partial<Parameters<typeof listDiscoveries>[1]> = {}) {
  return listDiscoveries(db, {
    station: chef,
    stations: [chef],
    counts: new Map([
      [1, 5],
      [2, 5],
    ]),
    known: new Set<number>(),
    ...overrides,
  });
}

test("only undiscovered discovery-unlock recipes qualify", () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({ id: 1, name: "Open Discovery", discipline: "Chef", unlock: "unknown" }),
      recipe({ id: 2, name: "Curated Discovery", discipline: "Chef", unlock: "discoverable" }),
      recipe({ id: 3, name: "Already Known", discipline: "Chef", unlock: "unknown" }),
      recipe({ id: 4, name: "Auto Learned", discipline: "Chef", unlock: "automatic" }),
      recipe({ id: 5, name: "Sheet Recipe", discipline: "Chef", unlock: "recipe-sheet" }),
      recipe({
        id: 6,
        name: "Refined Thing",
        discipline: "Chef",
        unlock: "unknown",
        type: "Refinement",
      }),
      recipe({
        id: 7,
        name: "Single Part",
        discipline: "Chef",
        unlock: "unknown",
        ingredients: [{ itemId: 1, name: "Jute Patch", count: 1 }],
      }),
      recipe({ id: 8, name: "Too High", discipline: "Chef", unlock: "unknown", minRating: 425 }),
    ]);
    const view = base(db, { known: new Set([3]) });
    assert.deepEqual(view.rows.map((row) => row.name).sort(), [
      "Curated Discovery",
      "Open Discovery",
    ]);
  } finally {
    db.close();
  }
});

test("piece math counts full pieces only and keeps rows with at most two missing", () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({
        id: 11,
        name: "All Parts",
        discipline: "Chef",
        ingredients: [
          { itemId: 1, name: "Jute Patch", count: 2 },
          { itemId: 2, name: "Glob of Gelatin", count: 3 },
        ],
      }),
      recipe({
        id: 12,
        name: "One Short",
        discipline: "Chef",
        ingredients: [
          { itemId: 1, name: "Jute Patch", count: 2 },
          { itemId: 3, name: "Spool of Thread", count: 4 },
        ],
      }),
      recipe({
        id: 13,
        name: "Boundary Short",
        discipline: "Chef",
        ingredients: [
          { itemId: 1, name: "Jute Patch", count: 2 },
          { itemId: 4, name: "Venom Sac", count: 6 },
        ],
      }),
      recipe({
        id: 14,
        name: "Three Missing",
        discipline: "Chef",
        ingredients: [
          { itemId: 1, name: "Jute Patch", count: 2 },
          { itemId: 5, name: "Claw", count: 1 },
          { itemId: 6, name: "Fang", count: 1 },
          { itemId: 7, name: "Totem", count: 1 },
        ],
      }),
      recipe({
        id: 15,
        name: "Nothing Owned",
        discipline: "Chef",
        ingredients: [
          { itemId: 8, name: "Bone", count: 1 },
          { itemId: 9, name: "Dust", count: 1 },
        ],
      }),
    ]);
    const view = base(db, {
      counts: new Map([
        [1, 2],
        [2, 3],
        [3, 1],
        [4, 5],
      ]),
    });
    assert.deepEqual(
      view.rows.map((row) => row.name),
      ["All Parts", "Boundary Short", "One Short"],
    );
    const ready = view.rows[0];
    assert.equal(ready?.ownedPieces, 2);
    assert.equal(ready?.missing.length, 0);
    const boundary = view.rows.find((row) => row.name === "Boundary Short");
    assert.deepEqual(
      boundary?.missing.map((piece) => ({ have: piece.have, short: piece.short })),
      [{ have: 5, short: 1 }],
    );
  } finally {
    db.close();
  }
});

test("rows sort by fewest missing pieces, then rating, then name", () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({ id: 21, name: "Zeta Complete", discipline: "Chef", minRating: 50 }),
      recipe({ id: 22, name: "Alpha Complete", discipline: "Chef", minRating: 50 }),
      recipe({ id: 23, name: "High Complete", discipline: "Chef", minRating: 300 }),
      recipe({
        id: 24,
        name: "One Missing",
        discipline: "Chef",
        minRating: 400,
        ingredients: [
          { itemId: 1, name: "Jute Patch", count: 1 },
          { itemId: 9, name: "Dust", count: 1 },
        ],
      }),
    ]);
    const view = base(db);
    assert.deepEqual(
      view.rows.map((row) => row.name),
      ["High Complete", "Alpha Complete", "Zeta Complete", "One Missing"],
    );
  } finally {
    db.close();
  }
});

test("search matches ingredient names so a material finds its discoveries", () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({ id: 31, name: "Gelatin Feast", discipline: "Chef" }),
      recipe({
        id: 32,
        name: "Plain Loaf",
        discipline: "Chef",
        ingredients: [
          { itemId: 1, name: "Jute Patch", count: 1 },
          { itemId: 9, name: "Flour", count: 1 },
        ],
      }),
    ]);
    const view = base(db, {
      counts: new Map([
        [1, 5],
        [2, 5],
        [9, 5],
      ]),
      query: "glob of gelatin",
    });
    assert.deepEqual(
      view.rows.map((row) => row.name),
      ["Gelatin Feast"],
    );
  } finally {
    db.close();
  }
});

test("a missing piece craftable at a sibling station names the cheapest confirmed producer", () => {
  const db = openDatabase(":memory:");
  try {
    const huntsman: Station = { discipline: "Huntsman", rating: 100 };
    index(db, [
      recipe({
        id: 41,
        name: "Needs Dowel",
        discipline: "Chef",
        ingredients: [
          { itemId: 1, name: "Jute Patch", count: 1 },
          { itemId: 50, name: "Green Wood Dowel", count: 2 },
        ],
      }),
      recipe({
        id: 42,
        name: "Dowel Recipe",
        discipline: "Huntsman",
        unlock: "automatic",
        minRating: 75,
        outputItemId: 50,
      }),
      recipe({
        id: 43,
        name: "Dowel Discovery",
        discipline: "Huntsman",
        unlock: "unknown",
        minRating: 25,
        outputItemId: 50,
      }),
      recipe({
        id: 44,
        name: "Sheet Dowel",
        discipline: "Huntsman",
        unlock: "recipe-sheet",
        minRating: 10,
        outputItemId: 50,
      }),
    ]);
    const view = base(db, { stations: [chef, huntsman], counts: new Map([[1, 5]]) });
    const piece = view.rows[0]?.missing.find((entry) => entry.itemId === 50);
    assert.deepEqual(piece?.producer, { discipline: "Huntsman", minRating: 75 });
    const bare = base(db, { stations: [chef], counts: new Map([[1, 5]]) });
    assert.equal(bare.rows[0]?.missing.find((entry) => entry.itemId === 50)?.producer, null);
  } finally {
    db.close();
  }
});

test("rating band and station gates apply to discoveries", () => {
  const db = openDatabase(":memory:");
  try {
    index(db, [
      recipe({ id: 51, name: "Low Band", discipline: "Chef", minRating: 25 }),
      recipe({ id: 52, name: "In Band", discipline: "Chef", minRating: 350 }),
      recipe({ id: 53, name: "Above Band", discipline: "Chef", minRating: 400 }),
    ]);
    const banded = base(db, { minRatingMin: 350, minRatingMaxExclusive: 400 });
    assert.deepEqual(
      banded.rows.map((row) => row.name),
      ["In Band"],
    );
    const empty = listDiscoveries(db, {
      station: null,
      stations: [],
      counts: new Map([
        [1, 5],
        [2, 5],
      ]),
      known: new Set(),
    });
    assert.deepEqual(empty.rows, []);
    assert.deepEqual(empty.stations, []);
  } finally {
    db.close();
  }
});
