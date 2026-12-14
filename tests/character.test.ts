import assert from "node:assert/strict";
import test from "node:test";
import { attributeDelta } from "../lib/attributes";
import {
  goalProgress,
  readCharacterContext,
  saveCharacterSelection,
} from "../lib/character-context";
import { openDatabase } from "../lib/db";
import { ProfileError } from "../lib/errors";
import { createGoalFromPrompt, readGoal } from "../lib/goals";
import { activeBuild, equipmentAttributes, gearTabs } from "../lib/loadout";
import { armorsmithChecklist, nextCraftStep } from "../lib/needs";
import { createProfile } from "../lib/profiles";

function memoryDb() {
  return openDatabase(":memory:");
}

function snapshot(
  db: ReturnType<typeof memoryDb>,
  profileId: string,
  payload: unknown,
  error: string | null = null,
) {
  db.prepare(
    `INSERT INTO account_snapshots (profile_id, resource, payload, checked_at, succeeded_at, error)
     VALUES (?, 'characters', ?, '2026-12-06T00:00:00.000Z', ?, ?)`,
  ).run(
    profileId,
    payload === null ? null : JSON.stringify(payload),
    error ? null : "2026-12-06T00:00:00.000Z",
    error,
  );
}

test("onboarding shows only reported ranks for each character in the active profile", () => {
  const db = memoryDb();
  const a = createProfile(db, { name: "Aster" });
  const b = createProfile(db, { name: "Birch" });
  snapshot(db, a.id, [
    {
      name: "River",
      profession: "Ranger",
      level: 37,
      crafting: [
        { discipline: "Chef", rating: 0, active: true },
        { discipline: "Weaponsmith", rating: 500, active: false },
        { discipline: "Scribe", rating: 75 },
        { discipline: "Tailor", rating: 222, active: true },
        null,
        { rating: 500 },
      ],
    },
    { name: "Sky", level: 2 },
  ]);
  const { roster } = readCharacterContext(db, a.id);
  assert.deepEqual(
    roster.map((r) => r.crafting),
    [
      [
        { discipline: "Tailor", rating: 222 },
        { discipline: "Scribe", rating: 75 },
        { discipline: "Chef", rating: 0 },
      ],
      [],
    ],
  );
  assert.deepEqual(readCharacterContext(db, b.id).roster, []);
  db.close();
});

test("the selected character rating replaces the account maximum", () => {
  const db = memoryDb();
  const beta = createProfile(db, { name: "beta", apiKey: "beta-key", permissions: ["characters"] });
  const alpha = createProfile(db, { name: "Alpha" });
  snapshot(db, beta.id, [
    {
      name: "Enwrek",
      profession: "Revenant",
      level: 80,
      crafting: [{ discipline: "Armorsmith", rating: 40, active: true }],
      recipes: [],
      equipment: [{ id: 1, slot: "Helm" }],
      skills: {
        pve: { heal: 77043, utilities: [77291], elite: 76968, legends: ["Legend5", "Legend4"] },
      },
    },
    {
      name: "Novice",
      profession: "Guardian",
      level: 10,
      crafting: [{ discipline: "Armorsmith", rating: 100, active: true }],
      recipes: [],
    },
  ]);
  const goal = createGoalFromPrompt(db, beta.id, "Get Armorsmith to 400");
  assert.equal(goal.characterName, "Enwrek");
  assert.equal(goal.currentRating, 40);
  assert.equal(goal.remaining, 360);
  assert.equal(goal.ratingReason, null);
  assert.equal(goal.nextStep, nextCraftStep(40, 400, []));

  saveCharacterSelection(db, beta.id, "Novice");
  const switched = readGoal(db, goal.id);
  assert.equal(switched?.characterName, "Novice");
  assert.equal(switched?.currentRating, 100);
  assert.equal(switched?.remaining, 300);

  const alphaGoal = createGoalFromPrompt(db, alpha.id, "Armorsmith to 400");
  assert.equal(alphaGoal.characterName, null);
  assert.equal(alphaGoal.currentRating, null);
  assert.equal(alphaGoal.ratingReason, "Add an ArenaNet key in Settings before syncing.");
  assert.throws(() => saveCharacterSelection(db, alpha.id, "Enwrek"), ProfileError);
  db.close();
});

test("a known discovery is skipped and a missing discipline is zero", () => {
  const db = memoryDb();
  const beta = createProfile(db, { name: "beta", apiKey: "beta-key", permissions: ["characters"] });
  const untrained = createProfile(db, {
    name: "Untrained",
    apiKey: "untrained-key",
    permissions: ["characters"],
  });
  const list = armorsmithChecklist({ discipline: "Armorsmith", fromRating: 60, toRating: 400 });
  const first = list.rows[0];
  assert.equal(first?.discover, true);
  snapshot(db, beta.id, [
    {
      name: "Enwrek",
      profession: "Revenant",
      level: 80,
      crafting: [{ discipline: "Armorsmith", rating: 60, active: true }],
      recipes: [first.recipeId],
    },
  ]);
  snapshot(db, untrained.id, [
    {
      name: "Novice",
      profession: "Guardian",
      level: 20,
      crafting: [{ discipline: "Jeweler", rating: 12, active: true }],
      recipes: [],
    },
  ]);
  const progress = goalProgress(readCharacterContext(db, beta.id), "Armorsmith", 400);
  assert.equal(progress.currentRating, 60);
  assert.equal(progress.nextStep, first.name);
  assert.notEqual(progress.nextStep, `Discover ${first.name}`);
  const zero = goalProgress(readCharacterContext(db, untrained.id), "Armorsmith", 400);
  assert.equal(zero.currentRating, 0);
  assert.equal(zero.remaining, 400);
  assert.equal(zero.ratingReason, null);
  db.close();
});

test("an unreadable roster explains why the rating is unavailable", () => {
  const db = memoryDb();
  const locked = createProfile(db, {
    name: "Locked",
    apiKey: "locked-key",
    permissions: ["account"],
  });
  const empty = createProfile(db, {
    name: "Empty",
    apiKey: "empty-key",
    permissions: ["characters"],
  });
  const broken = createProfile(db, {
    name: "Broken",
    apiKey: "broken-key",
    permissions: ["characters"],
  });
  const plain = createProfile(db, {
    name: "Plain",
    apiKey: "plain-key",
    permissions: ["characters"],
  });
  snapshot(db, empty.id, []);
  snapshot(db, broken.id, null, "characters: denied");
  snapshot(db, plain.id, [{ name: "Enwrek", profession: "Revenant", level: 80 }]);

  assert.equal(
    readCharacterContext(db, locked.id).discipline("Armorsmith").reason,
    "Missing permission: characters.",
  );
  assert.equal(
    readCharacterContext(db, empty.id).discipline("Armorsmith").reason,
    "This account has no characters.",
  );
  assert.equal(
    readCharacterContext(db, broken.id).discipline("Armorsmith").reason,
    "characters: denied",
  );
  const plainRating = readCharacterContext(db, plain.id).discipline("Armorsmith");
  assert.equal(plainRating.value, null);
  assert.equal(plainRating.reason, "Crafting was not in this character snapshot.");
  db.close();
});

test("equipped gear is the default tab and a proposed tab shows the stat delta", () => {
  const equipped = gearTabs({
    equipment: [{ id: 11, slot: "Helm", upgrades: [22] }],
    skills: { pve: { heal: 1, utilities: [2], elite: 3, legends: ["Legend5"] } },
  });
  assert.equal(equipped.length, 1);
  assert.equal(equipped[0].name, "Equipped");
  assert.equal(
    activeBuild({ skills: { pve: { heal: 1, utilities: [2], elite: 3, legends: ["Legend5"] } } })
      .name,
    "Equipped build",
  );

  const tabs = gearTabs({
    equipment_tabs: [
      {
        tab: 1,
        name: "Open world",
        is_active: true,
        equipment: [{ id: 1, slot: "Helm", stats: { attributes: { Power: 20 } } }],
      },
      {
        tab: 2,
        name: "Raid",
        is_active: false,
        equipment: [
          { id: 2, slot: "Helm", stats: { attributes: { Power: 5, ConditionDamage: 30 } } },
        ],
      },
    ],
    build_tabs: [
      {
        is_active: true,
        build: {
          name: "Shiro",
          skills: { heal: 9, utilities: [], elite: 8 },
          legends: ["Legend1"],
        },
      },
    ],
  });
  assert.equal(tabs.find((tab) => tab.active)?.name, "Open world");
  assert.equal(
    activeBuild({
      build_tabs: [
        { is_active: true, build: { name: "Shiro", skills: { heal: 9, utilities: [], elite: 8 } } },
      ],
    }).name,
    "Shiro",
  );
  const active = equipmentAttributes(tabs[0].equipment, new Map());
  const proposed = equipmentAttributes(tabs[1].equipment, new Map());
  assert.deepEqual(attributeDelta(active, proposed), [
    { attribute: "ConditionDamage", delta: 30 },
    { attribute: "Power", delta: -15 },
  ]);
  const withUpgrade = equipmentAttributes(equipped[0].equipment, new Map([[22, { Precision: 7 }]]));
  assert.equal(withUpgrade.Precision, 7);
});
