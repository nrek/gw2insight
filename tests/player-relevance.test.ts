import assert from "node:assert/strict";
import test from "node:test";
import catalog from "../lib/legendary-catalog.json";
import { weaponCards, weaponFacet } from "../lib/legendary-weapons";
import { openDatabase } from "../lib/db";
import { createProfile } from "../lib/profiles";
import { saveSnapshot } from "../lib/snapshots";
import { readCharacterContext, saveCharacterSelection } from "../lib/character-context";
import { createGoalFromPrompt, createGoalFromFacet, listGoals, type GoalView } from "../lib/goals";
import {
  exploreRecommendations,
  hitListSuggestions,
  recommendationFor,
  type Recommendation,
} from "../lib/recommendations";
import { todayCandidates } from "../lib/today-candidates";
import { inferToday } from "../lib/today-inference";
import { readWalletState } from "../lib/wishlist";

const now = new Date("2026-12-09T10:00:00Z");
const permissions = ["account", "characters", "inventories", "progression", "pvp", "unlocks"];
function fixture() {
  const db = openDatabase(":memory:");
  const { id } = createProfile(db, { name: "Test", permissions });
  return { db, id };
}
function board(extra: Partial<Parameters<typeof exploreRecommendations>[0]> = {}) {
  const result = exploreRecommendations({
    characterName: "Alt",
    armorsmith: { value: null, reason: null },
    recipeIds: [],
    owned: { counts: new Map(), inventory: "known" },
    permissions,
    vaultDaily: null,
    vaultWeekly: null,
    snapshots: new Map<string, unknown>([
      ["account", { fractal_level: 49, wvw_rank: 22 }],
      ["account_masteries", [{ id: 1, level: 1 }]],
    ]),
    ...extra,
  });
  const all = [...result.inProgress, ...result.worthStarting, ...result.browse];
  return (id: string) => {
    const item = all.find((x) => x.facetId === id);
    assert.ok(item);
    return item;
  };
}
function today(recommendations: Recommendation[], goals: GoalView[] = []) {
  return inferToday(todayCandidates({ goals, recommendations, wishlist: [], pinned: [], now }), {
    now,
    selectedActivities: ["open-world"],
  });
}

test("fixed leveling goals pause on switch and retire at cap without losing history", () => {
  const { db, id } = fixture();
  const roster = (level: number) =>
    saveSnapshot(db, id, "characters", {
      ok: true,
      payload: [
        { name: "Alt", level, profession: "Ranger" },
        { name: "Main", level: 80, profession: "Guardian" },
      ],
    });
  roster(22);
  saveCharacterSelection(db, id, "Alt");
  const leveling = hitListSuggestions(db, id, []).find((x) =>
    x.facetId.startsWith("character-level"),
  )!;
  createGoalFromFacet(db, id, leveling.facetId, { focus: true });
  saveCharacterSelection(db, id, "Main");
  assert.equal(listGoals(db, id)[0].characterName, "Alt");
  assert.equal(today([], listGoals(db, id)).length, 0);
  saveCharacterSelection(db, id, "Alt");
  assert.equal(today([], listGoals(db, id)).length, 1);
  saveSnapshot(db, id, "characters", { ok: false, error: "Refresh failed" });
  assert.equal(today([], listGoals(db, id)).length, 0);
  assert.equal(
    hitListSuggestions(db, id, []).some((item) => item.facetId === leveling.facetId),
    false,
  );
  roster(80);
  assert.equal(today([], listGoals(db, id)).length, 0);
  saveSnapshot(db, id, "characters", { ok: true, payload: [{ name: "Main", level: 80 }] });
  assert.equal(readCharacterContext(db, id).characterName, "Main");
  assert.ok(readCharacterContext(db, id).selectionNotice);
  assert.equal(listGoals(db, id).length, 1);
  db.close();
});

test("open-world only excludes historic WvW and fractal ranks and paused tracked modes", () => {
  const get = board();
  assert.deepEqual(today([get("wvw-note"), get("fractal-note")]), []);
  const { db, id } = fixture();
  saveSnapshot(db, id, "account", { ok: true, payload: { fractal_level: 49 } });
  const goal = createGoalFromFacet(db, id, "fractal-note");
  assert.equal(today([], [goal]).length, 0);
  db.close();
});

test("direct collection evidence distinguishes absent, distant, complete and sixth-ranked", () => {
  const { db, id } = fixture();
  const bits = Array.from({ length: 6 }, (_, i) => ({ type: "Item", id: 50 + i, text: null }));
  for (let i = 1; i <= 7; i++)
    db.prepare("INSERT INTO achievement_defs (id,name,bits) VALUES (?,?,?)").run(
      900000 + i,
      "Book " + i,
      JSON.stringify(bits),
    );
  const lookup = () => recommendationFor(db, id, "collection-900007");
  assert.equal(lookup()?.progress, "unknown");
  const credit = (done: boolean, indices: number[]) =>
    saveSnapshot(db, id, "achievements", {
      ok: true,
      payload: Array.from({ length: 7 }, (_, i) => ({
        id: 900001 + i,
        done,
        bits: i === 6 ? indices : [0, 1, 2, 3, 4],
      })),
    });
  credit(false, [0]);
  assert.equal(lookup()?.remainingWork, 5);
  credit(false, [0, 1, 2, 3, 4]);
  assert.equal(lookup()?.remainingWork, 1);
  createGoalFromFacet(db, id, "collection-900007");
  assert.equal(today([], listGoals(db, id)).length, 1);
  credit(true, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(today([], listGoals(db, id)), []);
  assert.equal(lookup()?.progress, "done");
  db.close();
});

test("Vault selects an allowed objective before ranking and leaves excluded work out", () => {
  const daily = {
    objectives: [
      { id: 3, title: "Excluded", track: "PvP", progress_current: 1, progress_complete: 1 },
    ],
  };
  const get = board({ activities: ["open-world"], vaultDaily: daily, vaultWeekly: weekly });
  assert.equal(get("vault-note").next, "Weekly");
  assert.equal(today([get("vault-note")])[0].action, "Weekly");
});

const weekly = {
  objectives: [
    { id: 42, title: "Weekly", track: "PvE", progress_current: 1, progress_complete: 4 },
  ],
};
test("weekly objectives keep their own deadline and identity, missing periods stay unknown", () => {
  const item = board({ vaultDaily: { objectives: [] }, vaultWeekly: weekly })("vault-note");
  assert.equal(today([item])[0].window?.endsAt, "2026-12-14T07:30:00.000Z");
  assert.match(today([item])[0].actionId, /weekly:42/);
  assert.equal(board({ vaultDaily: { objectives: [] } })("vault-note").progress, "unknown");
  const claim = board({
    vaultDaily: {
      objectives: [
        { id: 9, title: "Reward", track: "PvE", progress_current: 1, progress_complete: 1 },
      ],
    },
    vaultWeekly: weekly,
  })("vault-note");
  assert.match(claim.next, /claim/i);
  assert.equal(today([claim])[0].window?.endsAt, "2026-12-10T00:00:00.000Z");
  assert.notEqual(today([claim])[0].actionId, today([item])[0].actionId);
});

test("known stock survives a missing bank, materials or shared snapshot", () => {
  for (const missing of ["bank", "materials", "shared"]) {
    const { db, id } = fixture();
    for (const resource of ["bank", "materials", "shared"] as const)
      if (resource !== missing)
        saveSnapshot(db, id, resource, { ok: true, payload: [{ id: 77, count: 2 }] });
    const wallet = readWalletState(db, id);
    assert.equal(wallet.items.get(77), 4);
    assert.equal(wallet.itemsComplete, false);
    db.close();
  }
});

test("effort describes next scale and never treats mastery balance as work", () => {
  const get = board();
  assert.equal(get("fractal-note").remainingWork, 1);
  assert.equal(get("mastery-note").remainingWork, null);
  assert.doesNotMatch(get("mastery-note").why, /0 earned/);
});

test("blocked steps cannot lead and an owned uncredited item grounds a new discovery", () => {
  const { db, id } = fixture();
  const goal = createGoalFromFacet(db, id, "craft-armorsmith-400");
  assert.equal(
    today([], [{ ...goal, steps: [{ ...goal.steps[0], group: "Blocked", done: false }] }]).length,
    0,
  );
  const collections = {
    progress: [{ id: 7, done: false, bits: [] }],
    definitions: [{ id: 7, name: "Books", bits: [{ type: "Item", id: 50, text: null }] }],
    itemNames: new Map([[50, "Book"]]),
  };
  const get = (count: number) =>
    board({ collections, owned: { counts: new Map([[50, count]]), inventory: "known" } })(
      "collection-7",
    );
  assert.equal(today([get(1)]).length, 1);
  assert.equal(today([get(0)]).length, 0);
  db.close();
});

test("mount API uses turtle and saved suggestions retire after the unlock", () => {
  const { db, id } = fixture();
  const mounts = [
    "raptor",
    "springer",
    "skimmer",
    "jackal",
    "griffon",
    "roller_beetle",
    "warclaw",
    "skyscale",
  ];
  saveSnapshot(db, id, "mount_types", { ok: true, payload: mounts });
  createGoalFromFacet(db, id, "mounts-note", { focus: true });
  assert.equal(listGoals(db, id)[0].liveAdvice?.name, "Unlock Siege Turtle");
  saveSnapshot(db, id, "mount_types", { ok: true, payload: [...mounts, "turtle"] });
  assert.equal(recommendationFor(db, id, "mounts-note")?.progress, "done");
  assert.equal(listGoals(db, id)[0].pauseReason, "Complete");
  assert.equal(today([], listGoals(db, id)).length, 0);
  db.close();
});

test("an alt never inherits a maxed smith's training suggestion", () => {
  const { db, id } = fixture();
  saveSnapshot(db, id, "characters", {
    ok: true,
    payload: [
      { name: "Alt", level: 80, crafting: [] },
      {
        name: "Main",
        level: 80,
        crafting: [{ discipline: "Armorsmith", rating: 500, active: true }],
      },
    ],
  });
  saveCharacterSelection(db, id, "Main");
  createGoalFromPrompt(db, id, "Armorsmith to 400");
  for (const who of ["Main", "Alt"]) {
    saveCharacterSelection(db, id, who);
    assert.equal(today([], listGoals(db, id)).length, 0);
    assert.ok(!hitListSuggestions(db, id, []).some((r) => r.facetId === "craft-armorsmith-400"));
  }
  db.close();
});

test("choosing a weapon overrides stale goals and follows inventory and Armory across syncs", () => {
  const { db, id } = fixture();
  const other = createProfile(db, { name: "Other", permissions });
  saveSnapshot(db, id, "characters", {
    ok: true,
    payload: [{ name: "Hero", level: 80, bags: [] }],
  });
  for (const resource of ["materials", "shared", "legendaryarmory"] as const)
    saveSnapshot(db, id, resource, { ok: true, payload: [] });
  const bank = (...ids: number[]) =>
    saveSnapshot(db, id, "bank", { ok: true, payload: ids.map((id) => ({ id, count: 1 })) });
  bank(29167, 29179);
  assert.ok(!hitListSuggestions(db, id, []).some((x) => x.facetId.startsWith("weapon-")));
  createGoalFromPrompt(db, id, "Other plan");
  const goal = createGoalFromPrompt(db, id, "klobjarne geirr");
  assert.equal(goal.facetId, "weapon-103815");
  assert.equal(createGoalFromFacet(db, id, "weapon-103815").id, goal.id);
  assert.equal(today([], listGoals(db, id))[0].title, "Klobjarne Geirr");
  bank(102901, 103973, 102515);
  const current = listGoals(db, id)[0].liveAdvice!;
  assert.match(current.why, /2 of 4/);
  assert.match(current.steps[0].detail, /Gatherer of the Hunt \(1\/1\)/);
  assert.ok(hitListSuggestions(db, id, []).some((x) => x.facetId === goal.facetId));
  assert.match(recommendationFor(db, other.id, goal.facetId!)!.why, /incomplete/);
  bank(102901, 103973, 102514, 102376);
  assert.match(listGoals(db, id)[0].liveAdvice!.next, /Mystic Forge/);
  saveSnapshot(db, id, "legendaryarmory", { ok: true, payload: [{ id: 103815, count: 1 }] });
  assert.equal(listGoals(db, id)[0].pauseReason, "Complete");
  assert.ok(!today([], listGoals(db, id)).some((x) => x.goalId === goal.id));
  db.close();
});

test("every listed weapon resolves by name and every forge recipe has four known inputs", () => {
  const items: Record<number, string> = catalog.items;
  assert.equal(new Set(catalog.weapons.map((w) => w.id)).size, catalog.weapons.length);
  for (const w of catalog.weapons) {
    assert.equal(weaponFacet(w.name), "weapon-" + w.id);
    assert.ok(w.recipes.length);
  }
  for (const recipe of [
    ...catalog.weapons.flatMap((w) => w.recipes),
    ...Object.values(catalog.components).flat(),
  ]) {
    assert.equal(recipe.length, 4);
    assert.ok(recipe.every((p) => items[p.id] && Number.isInteger(p.count) && p.count > 0));
  }
});

test("Eternity keeps alternate routes separate and incomplete storage gives no automatic suggestions", () => {
  const items: Record<number, string> = catalog.items;
  const counts = new Map(
    Object.entries(items)
      .filter(([, name]) =>
        [
          "Sunrise",
          "Memory of Twilight",
          "Pile of Crystalline Dust",
          "Philosopher's Stone",
        ].includes(name),
      )
      .map(([id]) => [Number(id), 10]),
  );
  const item = weaponCards({ counts, inventory: "partial" }, []).find(
    (w) => w.name === "Eternity",
  )!;
  assert.match(item.why, /3 of 4/);
  assert.equal(item.browseOnly, true);
  assert.doesNotMatch(item.next, /Combine/);
  assert.equal(weaponFacet("Craft Aurene’s Fang"), "weapon-95675");
});
