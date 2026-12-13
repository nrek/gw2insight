import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase } from "../lib/db";
import { achievementBitTitle } from "../lib/collections";
import {
  progressionCatalogStates,
  readProgressionFamily,
  replaceProgressionFamily,
} from "../lib/progression-catalog";
import {
  fractalProgress,
  loadCollectionDefinitions,
  loadFractalTiers,
  loadMountRoutes,
} from "../lib/progression";

test("migration seeds progression guidance into the database", () => {
  const db = openDatabase(":memory:");
  const mounts = loadMountRoutes(db);
  const collections = loadCollectionDefinitions(db);
  const tiers = loadFractalTiers(db);
  const states = progressionCatalogStates(db);

  assert.equal(mounts.length, 9);
  assert.deepEqual(mounts.map((mount) => mount.id).sort(), [
    "griffon",
    "jackal",
    "raptor",
    "roller_beetle",
    "siege_turtle",
    "skimmer",
    "skyscale",
    "springer",
    "warclaw",
  ]);
  assert.equal(
    mounts.every((mount) => typeof mount.icon === "string" && mount.icon.length > 0),
    true,
  );
  assert.equal(tiers.length, 4);
  assert.equal(collections.length, 795);
  assert.equal(collections.find((entry) => entry.id === 3634)?.name, "Open Skies: Crystal Oasis");
  const allBits = collections.flatMap((collection) => collection.bits);
  assert.equal(allBits.length, 10_675);
  assert.equal(
    allBits.every((bit) => achievementBitTitle(bit).length > 0),
    true,
  );
  assert.equal(
    allBits.some((bit) => /^Item \d+$/.test(achievementBitTitle(bit))),
    false,
  );
  for (const type of ["Item", "Skin", "Minipet", "Text", "Unknown"]) {
    assert.equal(
      allBits.some((bit) => bit.type === type),
      true,
      `expected ${type} objectives`,
    );
  }
  assert.equal(
    allBits
      .filter((bit) => bit.type === "Skin" || bit.type === "Minipet")
      .every((bit) => Boolean(bit.name)),
    true,
  );
  assert.equal(states.length, 4);
  assert.equal(fractalProgress(50, tiers)?.nextTierAt, 51);
  db.close();
});

test("family replacement is atomic and page reads use the database copy", () => {
  const db = openDatabase(":memory:");
  replaceProgressionFamily(db, {
    family: "fractal-scales",
    source: "fixture",
    sourceUrl: "https://example.test/fractals",
    revision: "fixture-1",
    checkedAt: "2026-12-12T12:00:00.000Z",
    refreshedAt: "2026-12-12T12:00:00.000Z",
    entries: [
      { id: "1", name: "Scale 1", payload: { level: 1, tier: 1, nextLevel: 2 } },
      { id: "2", name: "Scale 2", payload: { level: 2, tier: 1, nextLevel: 3 } },
    ],
  });

  const rows = readProgressionFamily<{ level: number }>(db, "fractal-scales");
  assert.deepEqual(
    rows.map((row) => row.payload.level),
    [1, 2],
  );
  assert.equal(
    progressionCatalogStates(db).find((state) => state.family === "fractal-scales")?.rowCount,
    2,
  );
  db.close();
});
