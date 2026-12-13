import assert from "node:assert/strict";
import test from "node:test";
import { discoverCollections, nearCompleteAchievementIds } from "../lib/collections";
import { openDatabase } from "../lib/db";
import { createGoalFromFacet } from "../lib/goals";
import { createProfile } from "../lib/profiles";
import {
  evaluateExploreForProfile,
  exploreRecommendations,
  recommendationFor,
} from "../lib/recommendations";

const definition = {
  id: 7,
  name: "Mystic Books",
  bits: [
    { type: "Item", id: 50, text: null },
    { type: "Item", id: 51, text: null },
    { type: "Text", id: null, text: "Read the plaque" },
  ],
};

test("cached collection objective metadata provides a concrete action without a catalog_items join", () => {
  const found = discoverCollections({
    progress: [{ id: 8, done: false, bits: [] }],
    definitions: [
      {
        id: 8,
        name: "Open Skies: Test Region",
        bits: [
          {
            type: "Item",
            id: 82724,
            name: "Icon of the Goddess",
            text: "Recover this rune from the corrupted facet legendary bounty.",
          },
        ],
      },
    ],
    itemNames: new Map(),
    owned: new Map(),
    inventory: "known",
  });
  assert.equal(found[0].next, "Icon of the Goddess");
  assert.match(found[0].steps[0].detail, /corrupted facet legendary bounty/);
  assert.match(found[0].steps[0].detail, /not in the synced storage/);
});

test("a near-complete collection names the missing item and keeps credit separate from ownership", () => {
  const found = discoverCollections({
    progress: [{ id: 7, done: false, bits: [0, 1] }],
    definitions: [definition],
    itemNames: new Map([[51, "Mystic Coin"]]),
    owned: new Map([[51, 4]]),
    inventory: "known",
  });
  assert.equal(found.length, 1);
  assert.equal(found[0].next, "Read the plaque");
  assert.equal(found[0].scope, "account");
  assert.match(found[0].why, /Mystic Books has 1 recorded entry left/);
  assert.equal(found[0].steps.at(-1)?.title, "Read the plaque");
});

test("an owned missing item is readiness, not credit", () => {
  const found = discoverCollections({
    progress: [{ id: 7, done: false, bits: [0, 2] }],
    definitions: [definition],
    itemNames: new Map([[51, "Mystic Coin"]]),
    owned: new Map([[51, 4]]),
    inventory: "known",
  });
  assert.equal(found[0].next, "Mystic Coin");
  assert.match(found[0].steps[0].detail, /not credited yet/);
  assert.equal(found[0].progress, "partial");
});

test("count-only progress never invents an entry, and completion removes the card", () => {
  const counted = discoverCollections({
    progress: [{ id: 7, done: false, current: 8, max: 10 }],
    definitions: [definition],
    itemNames: new Map([[51, "Mystic Coin"]]),
    owned: new Map([[51, 4]]),
    inventory: "known",
  });
  assert.equal(counted[0].next, "Unknown");
  assert.equal(JSON.stringify(counted).includes("Mystic Coin"), false);
  const finished = discoverCollections({
    progress: [{ id: 7, done: true }],
    definitions: [definition],
    itemNames: new Map(),
    owned: new Map(),
    inventory: "missing",
  });
  assert.equal(finished.length, 0);
  assert.deepEqual(nearCompleteAchievementIds([{ id: 7, done: false, current: 8, max: 10 }]), [7]);
  assert.deepEqual(nearCompleteAchievementIds([{ id: 7, done: true, current: 8, max: 10 }]), []);
});

test("non-collection account achievements never leak into the collection shortlist", () => {
  const found = discoverCollections({
    progress: [{ id: 1094, done: false, current: 9, max: 10 }],
    definitions: [definition],
    itemNames: new Map(),
    owned: new Map(),
    inventory: "missing",
  });
  assert.deepEqual(found, []);
});

test("a catalog collection can be viewed and tracked before account progress exists", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "catalog-browser" });
  const recommendation = evaluateExploreForProfile(db, profile.id);
  assert.equal(
    [...recommendation.inProgress, ...recommendation.worthStarting, ...recommendation.browse].some(
      (item) => item.name.startsWith("Collection 1094"),
    ),
    false,
  );
  const saved = createGoalFromFacet(db, profile.id, "collection-3634", { focus: false });
  assert.equal(saved.title, "Open Skies: Crystal Oasis");
  assert.equal(saved.facetId, "collection-3634");
  assert.ok(saved.steps.length > 0);
  const details = recommendationFor(db, profile.id, "collection-3634");
  assert.equal(details?.steps.length, 9);
  assert.equal(details?.steps.some((step) => /^Item \d+$/.test(step.title)), false);
  assert.match(details?.steps[0]?.detail ?? "", /Crystal Oasis/);
  db.close();
});

test("collection facts stay the same when the character changes, and Today keeps the checklist", () => {
  const collections = {
    progress: [{ id: 7, done: false, bits: [0, 2] }],
    definitions: [definition],
    itemNames: new Map([[51, "Mystic Coin"]]),
  };
  const shared = {
    recipeIds: [] as number[],
    owned: { inventory: "missing" as const, counts: new Map<number, number>() },
    vaultDaily: null,
    vaultWeekly: null,
    permissions: ["characters", "progression", "inventories"],
    collections,
  };
  const smith = exploreRecommendations({
    ...shared,
    characterName: "Smith",
    armorsmith: { value: 40, reason: null },
  });
  const adept = exploreRecommendations({
    ...shared,
    characterName: "Adept",
    armorsmith: { value: 390, reason: null },
  });
  const left = [...smith.inProgress, ...smith.worthStarting].find(
    (item) => item.facetId === "collection-7",
  );
  const right = [...adept.inProgress, ...adept.worthStarting].find(
    (item) => item.facetId === "collection-7",
  );
  assert.equal(left?.why, right?.why);
  assert.equal(left?.next, right?.next);
  assert.notEqual(
    [...smith.inProgress].find((item) => item.facetId === "craft-armorsmith-400")?.next,
    [...adept.inProgress].find((item) => item.facetId === "craft-armorsmith-400")?.next,
  );

  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "beta" });
  db.prepare(
    `INSERT INTO account_snapshots (profile_id, resource, payload, checked_at, succeeded_at, error)
     VALUES (?, 'achievements', ?, '2026-12-06T00:00:00.000Z', '2026-12-06T00:00:00.000Z', NULL)`,
  ).run(profile.id, JSON.stringify([{ id: 7, done: false, bits: [0, 2] }]));
  db.prepare("INSERT INTO achievement_defs (id, name, bits) VALUES (?, ?, ?)").run(
    7,
    definition.name,
    JSON.stringify(definition.bits),
  );
  db.prepare(
    "INSERT INTO catalog_items (id, name, icon, rarity, fetched_at) VALUES (?, ?, NULL, NULL, '2026-12-06T00:00:00.000Z')",
  ).run(51, "Mystic Coin");
  const board = evaluateExploreForProfile(db, profile.id);
  const card = [...board.inProgress, ...board.worthStarting, ...board.browse].find(
    (item) => item.facetId === "collection-7",
  );
  assert.equal(card?.next, "Mystic Coin");
  const saved = createGoalFromFacet(db, profile.id, "collection-7", { focus: false });
  assert.deepEqual(
    saved.steps.map((step) => step.title),
    card?.steps.map((step) => step.title),
  );
  const again = createGoalFromFacet(db, profile.id, "collection-7", { focus: false });
  assert.equal(again.id, saved.id);
  db.close();
});
