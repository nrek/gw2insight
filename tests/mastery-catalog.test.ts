import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase } from "../lib/db";
import {
  listMasteryAchievements,
  listMasteryRegions,
  masteryCatalogDue,
  masteryOpportunities,
  masteryRegionLabel,
  refreshMasteryCatalog,
} from "../lib/insight/mastery-catalog";
import { scoreMastery } from "../lib/insight/mastery";

const WIRE = [
  {
    id: 367,
    name: "Hidden Garden",
    requirement: "Complete the jumping puzzle (API wording).",
    tiers: [{ count: 1, points: 10 }],
    rewards: [{ type: "Mastery", region: "Tyria", id: 211 }],
  },
  {
    id: 3000,
    name: "Zephyrite Scavenger",
    requirement: "Collect the lost crates.",
    tiers: [{ count: 1, points: 5 }],
    rewards: [{ type: "Mastery", region: "Tyria", id: 999 }],
  },
  {
    id: 3001,
    name: "Ley Line Gliding",
    requirement: "Glide the ley line.",
    tiers: [
      { count: 1, points: 5 },
      { count: 3, points: 10 },
    ],
    rewards: [{ type: "Mastery", region: "Maguuma", id: 500 }],
  },
  {
    id: 3002,
    name: "No Mastery Here",
    requirement: "Just coins.",
    tiers: [{ count: 1, points: 5 }],
    rewards: [{ type: "Coins", count: 100 }],
  },
  {
    id: 3003,
    name: "No Rewards At All",
    requirement: "Nothing.",
    tiers: [{ count: 1, points: 5 }],
  },
];

function stubFetcher(path: string): Promise<unknown> {
  if (path === "achievements") return Promise.resolve(WIRE.map((row) => row.id));
  const ids = new Set(new URL(`https://x/${path}`).searchParams.get("ids")!.split(",").map(Number));
  return Promise.resolve(WIRE.filter((row) => ids.has(row.id)));
}

test("refresh keeps only mastery-reward achievements with region, points, and tiers", async () => {
  const db = openDatabase(":memory:");
  assert.equal(masteryCatalogDue(db), true);
  const result = await refreshMasteryCatalog(db, { fetcher: stubFetcher });
  assert.equal(result?.achievements, 3);
  assert.equal(masteryCatalogDue(db), false);

  const tyria = listMasteryAchievements(db, "Tyria");
  assert.deepEqual(
    tyria.map((row) => row.achievementId).sort((a, b) => a - b),
    [367, 3000],
  );
  const gliding = listMasteryAchievements(db, "Maguuma")[0];
  assert.equal(gliding.points, 1);
  assert.equal(gliding.tierCount, 2);
  assert.deepEqual(listMasteryRegions(db), ["Tyria", "Maguuma"]);
  assert.equal(masteryRegionLabel("Maguuma"), "Heart of Thorns");
  db.close();
});

test("curated depth merges onto API rows by achievement id; other regions are API-only", async () => {
  const db = openDatabase(":memory:");
  await refreshMasteryCatalog(db, { fetcher: stubFetcher });

  const tyria = masteryOpportunities(db, "Tyria");
  const garden = tyria.find((row) => row.achievementId === 367);
  assert.ok(garden);
  // Curated depth survives; API requirement text wins.
  assert.equal(garden.map, "Mount Maelstrom, Dierdre's Steps");
  assert.equal(garden.masteryPointId, 211);
  assert.equal(garden.requirement, "Complete the jumping puzzle (API wording).");
  // Curated entries missing from the stub index are still appended (e.g. Tequatl 910).
  assert.ok(tyria.some((row) => row.achievementId === 910));
  // Pure API row gets wiki fallback and no curated depth.
  const scavenger = tyria.find((row) => row.achievementId === 3000);
  assert.equal(scavenger?.map, "");
  assert.equal(scavenger?.wiki, "https://wiki.guildwars2.com/wiki/Zephyrite_Scavenger");

  const maguuma = masteryOpportunities(db, "Maguuma");
  assert.deepEqual(
    maguuma.map((row) => row.achievementId),
    [3001],
  );
  db.close();
});

test("scoreMastery filters by region and keeps completion from account progress", async () => {
  const db = openDatabase(":memory:");
  await refreshMasteryCatalog(db, { fetcher: stubFetcher });
  const maguuma = scoreMastery({
    catalog: masteryOpportunities(db, "Maguuma"),
    progress: [{ id: 3001, done: false, current: 1, max: 3 }],
    progressKnown: true,
    region: "Maguuma",
  });
  assert.equal(maguuma.length, 1);
  assert.equal(maguuma[0].status, "in-progress");
  assert.equal(maguuma[0].current, 1);

  const tyriaOnly = scoreMastery({
    catalog: masteryOpportunities(db, "Maguuma"),
    progress: [],
    progressKnown: true,
  });
  assert.equal(tyriaOnly.length, 0);
  db.close();
});

test("an empty cache falls back to the curated catalog", () => {
  const db = openDatabase(":memory:");
  const rows = masteryOpportunities(db, "Tyria");
  assert.ok(rows.some((row) => row.achievementId === 367));
  assert.ok(rows.some((row) => row.achievementId === 1342));
  assert.deepEqual(listMasteryRegions(db), ["Tyria"]);
  db.close();
});
