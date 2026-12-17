import assert from "node:assert/strict";
import test from "node:test";
import { nextChecklistStep } from "../components/use-checklist";
import { craftHitListHref, hitListHref, promptKey, savedGoalLinks } from "../lib/hit-list-href";
import { craftRequest } from "../lib/insight/batch";
import { openDatabase } from "../lib/db";
import { ProfileError } from "../lib/errors";
import { permissionBlock } from "../lib/explore";
import {
  clearActiveGoal,
  createGoalFromFacet,
  createGoalFromPrompt,
  deleteGoal,
  listGoals,
  readActiveGoal,
  readGoal,
  setGoalActive,
  setStepDone,
  updateGoalRating,
} from "../lib/goals";
import { createProfile, deleteProfile } from "../lib/profiles";
import { resolveDeletionProfileId } from "../lib/session";

test("saved targets hide Add across prompt and planner variations, keeping distinct goals available", () => {
  const goal = {
    id: "one",
    title: "Chef to 250",
    prompt: "Level Chef to 250",
    discipline: "Chef",
    targetRating: 250,
    characterName: "Ada",
  };
  const plan = craftRequest({
    actor: "Ada",
    discipline: "Chef",
    intent: "level",
    target: 250,
    quantity: 1,
    preference: "owned",
    protected: [],
  })!;
  const links = savedGoalLinks([goal], [{ title: "Armorsmith to 400" }]);
  assert.equal(links[promptKey("  chef  250 ")], hitListHref(goal.id));
  assert.equal(links[promptKey("Get Armorsmith to 400")], "/lists");
  assert.equal(links[promptKey("Chef 500")], undefined);
  assert.equal(craftHitListHref(plan, [goal], []), hitListHref(goal.id));
  assert.equal(
    craftHitListHref({ ...plan, checkpoint: 240, preference: "fast" }, [], [plan]),
    "/lists",
  );
  assert.equal(craftHitListHref({ ...plan, target: 500 }, [goal], [plan]), null);
  assert.equal(craftHitListHref({ ...plan, actor: "Bea" }, [goal], [plan]), null);
  const recipe = craftRequest({ ...plan, intent: "item", recipeId: 456 })!;
  assert.equal(craftHitListHref(recipe, [goal], []), null);
  assert.equal(craftHitListHref({ ...recipe, preference: "fast" }, [], [recipe]), "/lists");
  assert.equal(craftHitListHref({ ...recipe, quantity: 5 }, [], [recipe]), null);
  assert.equal(craftHitListHref({ ...recipe, recipeId: 789 }, [], [recipe]), null);
});

function memoryDb() {
  return openDatabase(":memory:");
}

function characters(profileId: string, db: ReturnType<typeof memoryDb>, rating: number) {
  db.prepare(
    `INSERT INTO account_snapshots (profile_id, resource, payload, checked_at, succeeded_at, error)
     VALUES (?, 'characters', ?, '2026-12-06T00:00:00.000Z', '2026-12-06T00:00:00.000Z', NULL)`,
  ).run(
    profileId,
    JSON.stringify([
      {
        name: "Enwrek",
        crafting: [
          { discipline: "Armorsmith", rating, active: true },
          { discipline: "Jeweler", rating: 208, active: false },
        ],
      },
    ]),
  );
}

test("checklists advance to the next unfinished action, including the final craft", () => {
  const steps = ["Retrieve", "Buy", "Craft"].map((title, i) => ({
    title,
    detail: "",
    done: i === 0,
    group: i === 2 ? "Blocked" : "Do now",
  }));
  assert.equal(nextChecklistStep(steps)?.title, "Buy");
  assert.equal(
    nextChecklistStep([
      steps[0],
      { ...steps[1], insight: { lines: [], more: 0, summary: "None", href: "/lists" } },
      steps[2],
    ])?.title,
    "Craft",
  );
  steps[1].done = true;
  assert.equal(nextChecklistStep(steps)?.title, "Craft");
  steps[2].done = true;
  assert.equal(nextChecklistStep(steps), undefined);
});

test("changing a Chef target preserves identity, pursuit and checklist across both directions", () => {
  const db = memoryDb();
  try {
    const owner = createProfile(db, { name: "Chef" });
    const other = createProfile(db, { name: "Other" });
    const goal = createGoalFromPrompt(db, owner.id, "Chef 400");
    assert.equal(goal.targetRating, 400);
    setStepDone(db, owner.id, goal.id, goal.steps[0].id, true);
    assert.throws(() => updateGoalRating(db, other.id, goal.id, 250), ProfileError);
    for (const invalid of [0, 501, 1.5, "250", null])
      assert.throws(() => updateGoalRating(db, owner.id, goal.id, invalid), ProfileError);
    for (const rating of [250, 500]) {
      updateGoalRating(db, owner.id, goal.id, rating);
      const updated = readGoal(db, goal.id)!;
      assert.equal(updated.title, "Chef to " + rating);
      assert.equal(updated.prompt, updated.title);
      assert.equal(updated.targetRating, rating);
      assert.equal(updated.isActive, true);
      assert.equal(updated.steps[0].id, goal.steps[0].id);
      assert.equal(updated.steps[0].done, true);
    }
    const plain = createGoalFromPrompt(db, owner.id, "Explore Tyria");
    assert.throws(() => updateGoalRating(db, owner.id, plain.id, 100), ProfileError);
  } finally {
    db.close();
  }
});

test("armorsmith goal stores the snapshot rating and a starter checklist", () => {
  const db = memoryDb();
  const beta = createProfile(db, { name: "beta" });
  characters(beta.id, db, 40);
  const goal = createGoalFromPrompt(db, beta.id, "Get Armorsmith to 400");
  assert.equal(goal.title, "Armorsmith to 400");
  assert.equal(goal.currentRating, 40);
  assert.equal(goal.targetRating, 400);
  assert.equal(goal.isActive, true);
  assert.deepEqual(
    goal.steps.map((step) => step.title),
    ["Use materials you already own", "Buy missing materials", "Craft in order"],
  );
  const stored = db.prepare("SELECT current_rating FROM goals WHERE id = ?").get(goal.id) as {
    current_rating: number;
  };
  assert.equal(Number(stored.current_rating), 40);
  db.close();
});

test("a missing snapshot leaves the rating unknown", () => {
  const db = memoryDb();
  const alpha = createProfile(db, { name: "Alpha" });
  const goal = createGoalFromPrompt(db, alpha.id, "Armorsmith to 400");
  assert.equal(goal.currentRating, null);
  db.close();
});

test("checks survive a focus change and stay on the owning profile", () => {
  const db = memoryDb();
  const beta = createProfile(db, { name: "beta" });
  const alpha = createProfile(db, { name: "Alpha" });
  const first = createGoalFromPrompt(db, beta.id, "Get Armorsmith to 400");
  setStepDone(db, beta.id, first.id, first.steps[0].id, true);
  const second = createGoalFromPrompt(db, beta.id, "Finish a legendary");
  assert.equal(second.isActive, false);
  const saved = readGoal(db, first.id);
  assert.equal(saved?.isActive, true);
  assert.equal(saved?.steps[0].done, true);
  const promoted = setGoalActive(db, beta.id, second.id);
  assert.equal(promoted.isActive, true);
  assert.equal(readGoal(db, first.id)?.isActive, true);
  assert.equal(readGoal(db, first.id)?.steps[0].done, true);
  clearActiveGoal(db, beta.id, second.id);
  assert.equal(listGoals(db, alpha.id).length, 0);
  assert.throws(() => setStepDone(db, alpha.id, first.id, first.steps[0].id, false), ProfileError);
  const restored = setGoalActive(db, beta.id, first.id);
  assert.equal(restored.isActive, true);
  assert.equal(restored.steps[0].done, true);
  assert.equal(readGoal(db, second.id)?.isActive, false);
  db.close();
});

test("a rating outside 1 to 500 is rejected", () => {
  const db = memoryDb();
  const beta = createProfile(db, { name: "beta" });
  assert.throws(() => createGoalFromPrompt(db, beta.id, "Get Armorsmith to 900"), ProfileError);
  db.close();
});

test("item, legendary, and recipe goals keep the same linked to-do", () => {
  const db = memoryDb();
  const beta = createProfile(db, { name: "beta" });
  for (const prompt of ["Craft an item", "Finish a legendary", "Make a recipe"]) {
    const goal = createGoalFromPrompt(db, beta.id, prompt);
    assert.deepEqual(
      goal.steps.map((step) => step.detail),
      ["See ingredients and storage locations", "Review shopping list", "Open recipe checklist"],
    );
  }
  db.close();
});

test("a guild upgrade can be tracked without replacing the current focus", () => {
  const db = memoryDb();
  const beta = createProfile(db, { name: "beta" });
  const armorsmith = createGoalFromPrompt(db, beta.id, "Get Armorsmith to 400");
  setStepDone(db, beta.id, armorsmith.id, armorsmith.steps[0].id, true);
  const added = createGoalFromFacet(db, beta.id, "guild-treasure-trove");
  assert.equal(added.isActive, false);
  assert.equal(added.facetId, "guild-treasure-trove");
  assert.equal(added.steps[1].title, "Note the influence or favor still required");
  assert.equal(readGoal(db, armorsmith.id)?.isActive, true);
  assert.equal(readGoal(db, armorsmith.id)?.steps[0].done, true);
  const again = createGoalFromFacet(db, beta.id, "guild-treasure-trove");
  assert.equal(again.id, added.id);
  const focused = createGoalFromFacet(db, beta.id, "guild-treasure-trove", { focus: true });
  assert.equal(focused.isActive, true);
  assert.equal(readGoal(db, armorsmith.id)?.steps[0].done, true);
  const reused = createGoalFromFacet(db, beta.id, "craft-armorsmith-400");
  assert.equal(reused.id, armorsmith.id);
  assert.equal(reused.facetId, "craft-armorsmith-400");
  assert.throws(() => createGoalFromFacet(db, beta.id, "not-a-facet"), ProfileError);
  assert.equal(permissionBlock(["account"], "guilds"), "Missing permission: guilds.");
  assert.equal(permissionBlock(["guilds"], "guilds"), null);
  assert.equal(permissionBlock([], "guilds"), null);
  db.close();
});

test("deleting a profile removes its goals", () => {
  const db = memoryDb();
  const beta = createProfile(db, { name: "beta" });
  createProfile(db, { name: "Alpha" });
  const goal = createGoalFromPrompt(db, beta.id, "Craft an item");
  deleteProfile(db, beta.id);
  assert.equal(readGoal(db, goal.id), null);
  db.close();
});

test("goal deletion only allows implicit selection for a sole profile", () => {
  const db = memoryDb();
  assert.equal(resolveDeletionProfileId(db, undefined, false), undefined);
  const beta = createProfile(db, { name: "beta" });
  const goal = createGoalFromPrompt(db, beta.id, "Get Armorsmith to 400");
  const owner = resolveDeletionProfileId(db, undefined, false);
  assert.equal(owner, beta.id);
  deleteGoal(db, owner!, goal.id);
  assert.equal(readGoal(db, goal.id), null);

  createProfile(db, { name: "Alpha" });
  assert.equal(resolveDeletionProfileId(db, undefined, false), undefined);
  assert.equal(resolveDeletionProfileId(db, beta.id, false), undefined);
  assert.equal(resolveDeletionProfileId(db, "stale", true), undefined);
  assert.equal(resolveDeletionProfileId(db, beta.id, true), beta.id);
  db.close();
});

test("deleting a tracked goal removes only its checklist and lets the owner add it again", () => {
  const db = memoryDb();
  const beta = createProfile(db, { name: "beta" });
  const alpha = createProfile(db, { name: "Alpha" });
  const active = createGoalFromPrompt(db, beta.id, "Craft an item");
  const unwanted = createGoalFromFacet(db, beta.id, "guild-treasure-trove");
  const other = createGoalFromFacet(db, alpha.id, "guild-treasure-trove");
  setStepDone(db, beta.id, active.id, active.steps[0].id, true);
  setStepDone(db, beta.id, unwanted.id, unwanted.steps[0].id, true);

  assert.throws(() => deleteGoal(db, alpha.id, unwanted.id), { status: 404 });
  assert.equal(readGoal(db, unwanted.id)?.steps[0].done, true);
  deleteGoal(db, beta.id, unwanted.id);

  assert.equal(readGoal(db, unwanted.id), null);
  assert.deepEqual(db.prepare("SELECT id FROM goal_steps WHERE goal_id = ?").all(unwanted.id), []);
  assert.throws(() => deleteGoal(db, beta.id, unwanted.id), { status: 404 });
  assert.equal(readActiveGoal(db, beta.id)?.id, active.id);
  assert.equal(readGoal(db, active.id)?.steps[0].done, true);
  assert.equal(readGoal(db, other.id)?.id, other.id);

  const addedAgain = createGoalFromFacet(db, beta.id, "guild-treasure-trove");
  assert.notEqual(addedAgain.id, unwanted.id);
  assert.equal(addedAgain.isActive, false);
  assert.ok(addedAgain.steps.every((step) => !step.done));
  db.close();
});

test("deleting the main focus leaves the other goals and their checks intact", () => {
  const db = memoryDb();
  const beta = createProfile(db, { name: "beta" });
  const active = createGoalFromPrompt(db, beta.id, "Craft an item");
  const tracked = createGoalFromPrompt(db, beta.id, "Finish a legendary");
  setStepDone(db, beta.id, tracked.id, tracked.steps[0].id, true);

  deleteGoal(db, beta.id, active.id);

  assert.equal(readActiveGoal(db, beta.id), null);
  assert.deepEqual(
    listGoals(db, beta.id).map((goal) => goal.id),
    [tracked.id],
  );
  assert.equal(readGoal(db, tracked.id)?.steps[0].done, true);
  db.close();
});

test("pursuits evict in activation order, never deleting goals or crossing profiles", () => {
  const db = memoryDb();
  const { id } = createProfile(db, { name: "Alpha" });
  const beta = createProfile(db, { name: "Beta" });
  const other = createGoalFromPrompt(db, beta.id, "Other goal");
  const goals = Array.from({ length: 6 }, (_, i) =>
    createGoalFromPrompt(db, id, "Goal number " + i, { focus: false }),
  );
  const slots = () =>
    listGoals(db, id)
      .filter((g) => g.isActive)
      .map((g) => g.id);
  for (const i of [3, 0, 2, 1, 3, 4]) setGoalActive(db, id, goals[i].id);
  assert.deepEqual(
    slots(),
    [4, 1, 2, 0].map((i) => goals[i].id),
  );
  assert.equal(listGoals(db, id).length, 6);
  clearActiveGoal(db, id, goals[2].id);
  setGoalActive(db, id, goals[5].id);
  assert.deepEqual(
    slots(),
    [5, 4, 1, 0].map((i) => goals[i].id),
  );
  deleteGoal(db, id, goals[5].id);
  assert.equal(readActiveGoal(db, id)?.id, goals[4].id);
  const newGoal = createGoalFromPrompt(db, id, "A new plan", { focus: true });
  assert.deepEqual(slots(), [newGoal.id, goals[4].id, goals[1].id, goals[0].id]);
  assert.equal(readActiveGoal(db, beta.id)?.id, other.id);
  db.close();
});
