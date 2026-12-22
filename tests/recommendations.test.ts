import { pursuitMaterials } from "../lib/pursuit-materials";
import { cacheTracks, masteryNeeds } from "../lib/mastery-needs";
import { MOUNT_ROUTES } from "../lib/progression";
import { goalDestination } from "../lib/today-candidates";
import { spendingIdeas } from "../lib/spending";
import type { VendorOffer } from "../lib/marketplace-catalog";
import { loadRefinements } from "../lib/recipes";
import assert from "node:assert/strict";
import test from "node:test";
import { saveCharacterSelection } from "../lib/character-context";
import { openDatabase } from "../lib/db";
import {
  createGoalFromFacet,
  createGoalFromPrompt,
  deleteGoal,
  listGoals,
  readActiveGoal,
  readGoal,
  setStepDone,
} from "../lib/goals";
import { createProfile } from "../lib/profiles";
import {
  evaluateExploreForProfile,
  exploreRecommendations,
  hitListSuggestions,
  orderPartial,
} from "../lib/recommendations";
import { saveSnapshot } from "../lib/snapshots";

const missingOwned = { inventory: "missing" as const, counts: new Map<number, number>() };

function vaultDaily() {
  const objectives = Array.from({ length: 15 }, (_, index) => ({
    id: index + 1,
    title: `Vault job ${index + 1}`,
    track: "PvE",
    progress_current: index === 0 ? 1 : 0,
    progress_complete: 1,
    claimed: false,
  }));
  return { meta_progress_current: 1, objectives };
}

function boardFor(name: string, rating: number) {
  return exploreRecommendations({
    characterName: name,
    armorsmith: { value: rating, reason: null },
    recipeIds: [],
    owned: missingOwned,
    vaultDaily: vaultDaily(),
    vaultWeekly: { meta_progress_current: 6, objectives: [] },
    permissions: ["account", "progression", "characters", "inventories"],
  });
}

function armorsmith(board: ReturnType<typeof boardFor>) {
  const found = [...board.inProgress, ...board.worthStarting, ...board.browse].find(
    (item) => item.facetId === "craft-armorsmith-400",
  );
  assert.ok(found);
  return found;
}

function vault(board: ReturnType<typeof boardFor>) {
  const found = [...board.inProgress, ...board.worthStarting, ...board.browse].find(
    (item) => item.facetId === "vault-note",
  );
  assert.ok(found);
  return found;
}

test("switching characters changes the Armorsmith rank, reason, and next action", () => {
  const smith = boardFor("Smith", 40);
  const adept = boardFor("Adept", 390);
  const low = armorsmith(smith);
  const high = armorsmith(adept);
  assert.notEqual(low.rank, high.rank);
  assert.equal(low.rank, 2);
  assert.equal(high.rank, 1);
  assert.match(low.why, /Smith is Armorsmith 40/);
  assert.match(high.why, /Adept is Armorsmith 390/);
  assert.equal(low.next, "Bronze Helmet Casing");
  assert.equal(high.next, "Discover Knight's Gladiator Gauntlets");
  assert.notEqual(low.next, "Craft the next recipe on the checklist.");
  assert.equal(low.steps[0]?.title, low.next);
  assert.equal(high.steps[0]?.title, high.next);
  assert.notEqual(low.steps[0]?.title, "Use materials you already own");
  assert.match(low.remains, /Materials: Unknown/);
  const lowVault = vault(smith);
  const highVault = vault(adept);
  assert.equal(lowVault.name, "Clear the Wizard's Vault chests");
  assert.equal(lowVault.name, highVault.name);
  assert.equal(lowVault.why, highVault.why);
  assert.equal(lowVault.remains, highVault.remains);
  assert.equal(lowVault.next, highVault.next);
  assert.equal(lowVault.benefits, highVault.benefits);
  assert.match(lowVault.benefits, /whole account/);
});

test("partial goals with blockers sort after lighter unblocked work", () => {
  const unblocked = {
    ...armorsmith(boardFor("Smith", 40)),
    blocked: false,
    remainingWork: 10,
    progress: "partial" as const,
  };
  const blocked = {
    ...armorsmith(boardFor("Adept", 390)),
    blocked: true,
    remainingWork: 1,
    progress: "partial" as const,
    facetId: "blocked-goal",
    name: "Blocked route",
  };
  const ordered = orderPartial([blocked, unblocked]);
  assert.equal(ordered[0]?.facetId, "craft-armorsmith-400");
  assert.equal(ordered[1]?.facetId, "blocked-goal");
});

test("an untrained Armorsmith stays in Browse, and unchecked goals stay browsable", () => {
  const board = exploreRecommendations({
    characterName: "Novice",
    armorsmith: { value: 0, reason: null },
    recipeIds: [],
    owned: missingOwned,
    vaultDaily: null,
    vaultWeekly: null,
    permissions: [],
  });
  assert.equal(
    board.inProgress.some((item) => item.facetId === "craft-armorsmith-400"),
    false,
  );
  const start = board.browse.find((item) => item.facetId === "craft-armorsmith-400");
  assert.ok(start);
  assert.match(start.why, /Novice is Armorsmith 0/);
  const note = board.browse.find((item) => item.facetId === "builds-note");
  const guild = board.browse.find((item) => item.facetId === "guild-treasure-trove");
  const wardrobe = board.browse.find((item) => item.facetId === "wardrobe-note");
  assert.equal(note?.remains, "Unknown");
  assert.equal(note?.next, "Unknown");
  assert.match(note?.benefits ?? "", /note/);
  assert.equal(guild?.remains, "Unknown");
  assert.match(guild?.benefits ?? "", /guild/i);
  assert.equal(wardrobe?.remains, "Unknown");
  assert.match(wardrobe?.benefits ?? "", /wardrobe/);
  const unread = board.browse.find((item) => item.facetId === "vault-note");
  assert.equal(unread?.remains, "Unknown");
  assert.equal(unread?.next, "Unknown");
});

test("adding the recommendation to Today keeps that character's checklist", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "beta" });
  const fetchedAt = new Date().toISOString();
  db.prepare(
    `INSERT INTO account_snapshots (profile_id, resource, payload, checked_at, succeeded_at, error)
     VALUES (?, 'characters', ?, ?, ?, NULL)`,
  ).run(
    profile.id,
    JSON.stringify([
      {
        name: "Smith",
        level: 80,
        profession: "Guardian",
        crafting: [{ discipline: "Armorsmith", rating: 40, active: true }],
        recipes: [],
      },
      {
        name: "Adept",
        level: 80,
        profession: "Guardian",
        crafting: [{ discipline: "Armorsmith", rating: 390, active: true }],
        recipes: [],
      },
    ]),
    fetchedAt,
    fetchedAt,
  );
  db.prepare(
    `INSERT INTO account_snapshots (profile_id, resource, payload, checked_at, succeeded_at, error)
     VALUES (?, 'vault_daily', ?, ?, ?, NULL)`,
  ).run(profile.id, JSON.stringify(vaultDaily()), fetchedAt, fetchedAt);
  db.prepare(
    `INSERT INTO account_snapshots (profile_id, resource, payload, checked_at, succeeded_at, error)
     VALUES (?, 'vault_weekly', ?, ?, ?, NULL)`,
  ).run(
    profile.id,
    JSON.stringify({ meta_progress_current: 6, objectives: [] }),
    fetchedAt,
    fetchedAt,
  );

  saveCharacterSelection(db, profile.id, "Smith");
  const smithBoard = evaluateExploreForProfile(db, profile.id);
  const smith = [...smithBoard.inProgress, ...smithBoard.browse].find(
    (item) => item.facetId === "craft-armorsmith-400",
  );
  assert.equal(smith?.next, "Bronze Helmet Casing");
  const saved = createGoalFromFacet(db, profile.id, "craft-armorsmith-400", { focus: false });
  assert.deepEqual(
    saved.steps.map((step) => step.title),
    smith?.steps.map((step) => step.title),
  );
  assert.notEqual(saved.steps[0]?.title, "Use materials you already own");

  saveCharacterSelection(db, profile.id, "Adept");
  const adeptBoard = evaluateExploreForProfile(db, profile.id);
  const adept = [...adeptBoard.inProgress, ...adeptBoard.browse].find(
    (item) => item.facetId === "craft-armorsmith-400",
  );
  assert.notEqual(adept?.rank, smith?.rank);
  assert.match(adept?.why ?? "", /Adept is Armorsmith 390/);
  assert.equal(adept?.next, "Discover Knight's Gladiator Gauntlets");
  assert.deepEqual(
    readGoal(db, saved.id)?.steps.map((step) => step.title),
    smith?.steps.map((step) => step.title),
  );
  const smithVault = [...smithBoard.inProgress, ...smithBoard.browse].find(
    (item) => item.facetId === "vault-note",
  );
  const adeptVault = [...adeptBoard.inProgress, ...adeptBoard.browse].find(
    (item) => item.facetId === "vault-note",
  );
  assert.equal(smithVault?.why, adeptVault?.why);
  assert.equal(smithVault?.remains, adeptVault?.remains);
  assert.equal(smithVault?.next, adeptVault?.next);
  db.close();
});

test("a finished vault with leftover objectives is the remaining list", () => {
  const board = exploreRecommendations({
    characterName: "Smith",
    armorsmith: { value: 400, reason: null },
    recipeIds: [],
    owned: missingOwned,
    vaultDaily: {
      meta_progress_current: 4,
      objectives: [
        {
          id: 1,
          title: "Extra daily",
          track: "PvE",
          progress_current: 0,
          progress_complete: 1,
          claimed: false,
        },
      ],
    },
    vaultWeekly: {
      meta_progress_current: 6,
      objectives: [
        {
          id: 2,
          title: "Extra weekly",
          track: "WvW",
          progress_current: 0,
          progress_complete: 1,
          claimed: false,
        },
      ],
    },
    permissions: ["account", "progression"],
  });
  const card = [...board.inProgress, ...board.worthStarting, ...board.browse].find(
    (item) => item.facetId === "vault-note",
  );
  assert.equal(card?.name, "Remaining Wizard's Vault chests");
  assert.equal(card?.progress, "partial");
  assert.match(card?.why ?? "", /chests are complete/);
  assert.match(card?.remains ?? "", /optional/);
  assert.equal(card?.next, "Extra daily");
  assert.equal(card?.steps[0]?.title, "Extra daily");
});

test("Hit List recommendations follow the selected character and leave saved goals and focus intact", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Alpha" });
  const other = createProfile(db, { name: "beta" });
  saveSnapshot(db, profile.id, "characters", {
    ok: true,
    payload: [
      { name: "First Hero", level: 23, crafting: [{ discipline: "Armorsmith", rating: 40 }] },
      { name: "Second Hero", level: 79, crafting: [] },
      { name: "Veteran Hero", level: 80, crafting: [] },
    ],
  });
  saveSnapshot(db, profile.id, "vault_daily", { ok: true, payload: vaultDaily() });
  const active = createGoalFromPrompt(db, profile.id, "Armorsmith to 400");
  setStepDone(db, profile.id, active.id, active.steps[0].id, true);
  const suggestions = (profileId = profile.id) =>
    hitListSuggestions(db, profileId, listGoals(db, profileId));

  saveCharacterSelection(db, profile.id, "First Hero");
  const [first, ...otherSuggestions] = suggestions();
  assert.equal(first?.name, "Reach level 80 with First Hero");
  assert.match(first.why, /level 23/);
  assert.equal(first.remainingWork, 57);
  assert.deepEqual(
    otherSuggestions.map((item) => item.facetId),
    ["vault-note"],
  );
  assert.deepEqual(suggestions(other.id), []);

  const goal = createGoalFromFacet(db, profile.id, first.facetId, { focus: false });
  const repeat = createGoalFromFacet(db, profile.id, first.facetId, { focus: false });
  assert.equal(goal.id, repeat.id);
  assert.equal(goal.title, first.name);
  assert.deepEqual(
    goal.steps.map((step) => step.title),
    first.steps.map((step) => step.title),
  );
  assert.equal(readActiveGoal(db, profile.id)?.id, active.id);
  assert.equal(readGoal(db, active.id)?.steps[0].done, true);
  assert.equal(
    suggestions().some((item) => item.facetId === first.facetId),
    false,
  );

  saveCharacterSelection(db, profile.id, "Second Hero");
  const second = suggestions()[0];
  assert.equal(second?.name, "Reach level 80 with Second Hero");
  assert.equal(second.remainingWork, 1);
  assert.notEqual(second.facetId, first.facetId);
  saveCharacterSelection(db, profile.id, "Veteran Hero");
  assert.equal(
    suggestions().some((item) => item.facetId.startsWith("character-level-80-")),
    false,
  );
  assert.throws(() => createGoalFromFacet(db, profile.id, second.facetId, { focus: false }), {
    status: 404,
  });

  deleteGoal(db, profile.id, goal.id);
  saveCharacterSelection(db, profile.id, "First Hero");
  assert.equal(suggestions()[0]?.facetId, first.facetId);
  db.close();
});

test("Explore turns synchronized account domains into concrete progression goals", () => {
  const board = exploreRecommendations({
    characterName: "Enwrek",
    armorsmith: { value: 400, reason: null },
    recipeIds: [],
    owned: missingOwned,
    vaultDaily: null,
    vaultWeekly: null,
    permissions: ["account", "progression", "unlocks", "pvp", "wallet"],
    snapshots: new Map<string, unknown>([
      ["account", { fractal_level: 24, wvw_rank: 311 }],
      [
        "account_masteries",
        [
          { id: 1, level: 2 },
          { id: 2, level: 1 },
        ],
      ],
      ["mastery_points", { totals: [{ region: "Tyria", spent: 10, earned: 13 }] }],
      ["mount_types", ["raptor", "springer", "skimmer"]],
      [
        "achievements",
        [
          { id: 1, done: true, current: 4, max: 4 },
          { id: 2, done: false, current: 3, max: 5, bits: [0, 2, 3] },
        ],
      ],
      ["raid_events", ["vale_guardian", "gorseval"]],
      ["dungeon_paths", ["ac_story"]],
      ["pvp_stats", { pvp_rank: 42, pvp_rank_points: 12000 }],
      ["worldbosses", ["shadow-behemoth"]],
      ["legendaryarmory", [{ id: 30684, count: 2 }]],
      [
        "wallet",
        [
          { id: 1, value: 40000 },
          { id: 4, value: 0 },
        ],
      ],
    ]),
  });
  const items = [...board.inProgress, ...board.worthStarting, ...board.browse];
  const item = (facetId: string) => items.find((entry) => entry.facetId === facetId);

  assert.match(item("mastery-note")?.why ?? "", /2 mastery tracks/);
  assert.match(item("mastery-note")?.why ?? "", /3 earned mastery points/);
  assert.equal(item("mounts-note")?.name, "Unlock Jackal");
  assert.match(item("achievement-note")?.why ?? "", /1 recorded achievements are complete/);
  assert.equal(item("fractal-note")?.name, "Advance to fractal level 25");
  assert.match(item("raid-note")?.why ?? "", /2 supported raid events/);
  assert.match(item("dungeon-note")?.why ?? "", /1 dungeon path/);
  assert.match(item("pvp-note")?.why ?? "", /lifetime PvP rank is 42/);
  assert.match(item("wvw-note")?.why ?? "", /WvW rank is 311/);
  assert.match(item("event-note")?.why ?? "", /1 world-boss event/);
  assert.match(item("legendary-note")?.why ?? "", /2 legendary copies/);
  assert.match(item("economy-note")?.why ?? "", /1 synchronized wallet currencies/);
  assert.equal(item("loose-ends-note"), undefined);
});

test("Explore reports missing synchronized domains without turning them into zero progress", () => {
  const board = exploreRecommendations({
    characterName: "Enwrek",
    armorsmith: { value: null, reason: "Characters unavailable." },
    recipeIds: [],
    owned: missingOwned,
    vaultDaily: null,
    vaultWeekly: null,
    permissions: ["account"],
    snapshots: new Map([["account", { fractal_level: 7 }]]),
  });
  const items = [...board.inProgress, ...board.worthStarting, ...board.browse];
  const mastery = items.find((entry) => entry.facetId === "mastery-note");
  const looseEnds = items.find((entry) => entry.facetId === "loose-ends-note");

  assert.equal(mastery?.progress, "unknown");
  assert.equal(mastery?.blocked, true);
  assert.match(mastery?.why ?? "", /not available/);
  assert.equal(looseEnds, undefined);
});

test("seasoned accounts stop seeing trained tracks and owned mounts", () => {
  const db = openDatabase(":memory:");
  const p = createProfile(db, { name: "seasoned" });
  cacheTracks(db, [{ id: 11, region: "Tyria", levels: [{ point_cost: 1 }, { point_cost: 2 }] }]);
  saveSnapshot(db, p.id, "account_masteries", { ok: true, payload: [{ id: 11, level: 2 }] });
  saveSnapshot(db, p.id, "mount_types", { ok: true, payload: MOUNT_ROUTES.map((m) => m.id) });
  const board = evaluateExploreForProfile(db, p.id);
  for (const id of ["mounts-note", "mastery-note"]) {
    const entry = board.browse.find((i) => i.facetId === id);
    assert.equal(entry?.progress, "done");
    assert.deepEqual(entry?.steps, []);
  }
  db.close();
});
test("mastery deficits use regional balances and require known tiers", () => {
  const tracks = [{ id: 1, region: "Tyria", costs: [1, 4] }];
  const trained = [{ id: 1, level: 1 }];
  assert.equal(masteryNeeds(tracks, trained, []), null);
  assert.equal(masteryNeeds([], trained, []), null);
  assert.equal(
    masteryNeeds(tracks, trained, [
      { region: "Tyria", earned: 2, spent: 1 },
      { region: "Jade", earned: 50, spent: 0 },
    ])?.deficits.get("Tyria"),
    3,
  );
  assert.equal(
    masteryNeeds(tracks, trained, [{ region: "Tyria", earned: 5, spent: 1 }])?.deficits.size,
    0,
  );
});
test("a count-only guide tracks the exact achievement through completion", () => {
  const db = openDatabase(":memory:");
  const p = createProfile(db, { name: "guide" });
  db.prepare("INSERT INTO achievement_defs(id,name,bits,requirement) VALUES(?,?,?,?)").run(
    999999,
    "A & B",
    "[]",
    "Visit both towers",
  );
  saveSnapshot(db, p.id, "achievements", {
    ok: true,
    payload: [{ id: 999999, current: 1, max: 2, done: false }],
  });
  createGoalFromFacet(db, p.id, "achievement-note");
  const goal = listGoals(db, p.id)[0];
  assert.equal(goal.facetId, "collection-999999");
  assert.equal(goal.liveAdvice?.next, "Visit both towers");
  assert.match(goal.liveAdvice?.wiki ?? "", /A%20%26%20B/);
  assert.equal(goalDestination(goal).href, "/explore/collection-999999");
  saveSnapshot(db, p.id, "achievements", {
    ok: true,
    payload: [{ id: 999999, current: 2, max: 2, done: true }],
  });
  assert.equal(listGoals(db, p.id)[0].pauseReason, "Complete");
  db.close();
});
test("wallet suggestions require every component and fresh evidence", () => {
  const offer: VendorOffer = {
    id: "test",
    reward: { id: "reward", name: "Skin", type: "skin" },
    vendor: "Merchant",
    quantity: 1,
    location: null,
    costs: [
      { kind: "currency", currencyId: 2, amount: 5 },
      { kind: "item", itemId: 9, name: "Ore", amount: 2 },
    ],
    requirement: { verified: true, unrestricted: true },
    availability: "verified",
    sourceUrl: "",
    verifiedAt: "",
  };
  const wallet = {
    balances: new Map([[2, 5]]),
    items: new Map([[9, 1]]),
    itemsComplete: true,
    state: "fresh" as const,
    succeededAt: null,
    error: null,
  };
  const ideas = () =>
    spendingIdeas(
      [offer, { ...offer, id: "old", availability: "retired" }],
      wallet,
      [],
      new Map(),
      new Set(),
    );
  assert.equal(ideas().length, 1);
  assert.equal(ideas()[0].check.eligible, false);
  wallet.items.set(9, 2);
  assert.equal(ideas()[0].check.eligible, true);
  assert.equal(
    spendingIdeas([offer], { ...wallet, state: "stale" }, [], new Map(), new Set())[0].check
      .eligible,
    false,
  );
});
test("cold Workshop visits bound recipe searches across large inventories", async (t) => {
  const db = openDatabase(":memory:");
  const fetcher = t.mock.method(globalThis, "fetch", async () => Response.json([]));
  const items = Array.from({ length: 400 }, (_, id) => ({
    id: id + 1,
    materials: 2,
    bags: null,
    bank: null,
    shared: null,
    name: "Ore",
    icon: null,
    rarity: null,
    description: null,
    itemType: "CraftingMaterial",
    vendorValue: null,
    flags: [],
  }));
  const board = await loadRefinements(db, items);
  assert.equal(board.pending, 388);
  assert.equal(
    fetcher.mock.calls.filter((call) => String(call.arguments[0]).includes("recipes/search"))
      .length,
    12,
  );
  db.close();
});
test("active weapon ingredients stay scoped and leave recommendations after unlocking", async () => {
  const db = openDatabase(":memory:");
  const p = createProfile(db, { name: "weapon" });
  const other = createProfile(db, { name: "other" });
  createGoalFromFacet(db, p.id, "weapon-106273", { focus: true });
  assert.ok((await pursuitMaterials(db, p.id, new Map())).has(106712));
  assert.equal((await pursuitMaterials(db, other.id, new Map())).size, 0);
  saveSnapshot(db, p.id, "legendaryarmory", { ok: true, payload: [{ id: 106273, count: 1 }] });
  assert.equal((await pursuitMaterials(db, p.id, new Map())).size, 0);
  db.close();
});

test("Today tolerates cached Hall text and empty bits without item IDs", () => {
  const db = openDatabase(":memory:");
  try {
    const profile = createProfile(db, { name: "Hall", apiKey: "test-key", permissions: ["account", "progression"] });
    db.prepare("INSERT INTO achievement_defs (id, name, bits) VALUES (?, ?, ?)").run(
      10122, "Hall of Monuments: Introduction",
      JSON.stringify([{ type: "Text", text: "Speak to Kimmes" }, {}, { type: "Item", id: 42 }]),
    );
    assert.doesNotThrow(() => evaluateExploreForProfile(db, profile.id));
  } finally {
    db.close();
  }
});
