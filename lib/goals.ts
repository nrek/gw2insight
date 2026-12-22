import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { goalProgress, readCharacterContext } from "@/lib/character-context";
import { weaponFacet } from "./legendary-weapons";
import { evaluateExploreForProfile } from "./recommendations";
import { facetById } from "@/lib/explore";
import { ProfileError } from "@/lib/errors";
import {
  evaluateActivityRequirement,
  facetActivity,
  readActivityPreferences,
} from "@/lib/activities";
import {
  collectionLookup,
  levelingActor,
  recommendationFor,
  type Recommendation,
} from "@/lib/recommendations";

export type GoalStepView = {
  id: string;
  position: number;
  group: string;
  title: string;
  detail: string;
  done: boolean;
};

export type GoalView = {
  id: string;
  profileId: string;
  title: string;
  prompt: string;
  kind: string;
  discipline: string | null;
  targetRating: number | null;
  currentRating: number | null;
  isActive: boolean;
  pauseReason?: string | null;
  liveAdvice?: Recommendation;
  facetId: string | null;
  characterName: string | null;
  ratingReason: string | null;
  remaining: number | null;
  nextStep: string | null;
  createdAt: string;
  steps: GoalStepView[];
};

const DISCIPLINES = [
  "Armorsmith",
  "Weaponsmith",
  "Artificer",
  "Chef",
  "Huntsman",
  "Jeweler",
  "Leatherworker",
  "Tailor",
  "Scribe",
] as const;

const STARTER_STEPS = [
  {
    group: "Do now",
    title: "Use materials you already own",
    detail: "See ingredients and storage locations",
  },
  { group: "Get next", title: "Buy missing materials", detail: "Review shopping list" },
  { group: "Blocked", title: "Craft in order", detail: "Open recipe checklist" },
] as const;

type GoalRow = {
  id: string;
  profile_id: string;
  title: string;
  prompt: string;
  kind: string;
  discipline: string | null;
  target_rating: number | null;
  current_rating: number | null;
  is_active: number;
  facet_id: string | null;
  created_at: string;
};

type StepRow = {
  id: string;
  position: number;
  group_name: string;
  title: string;
  detail: string;
  done: number;
};

export function interpretPrompt(prompt: string): {
  kind: "discipline" | "text";
  title: string;
  discipline: string | null;
  targetRating: number | null;
} {
  const match =
    prompt.match(/^(?:get|level|raise)\s+([a-z]+)\s+to\s+(\d{1,4})$/i) ??
    prompt.match(/^([a-z]+)\s+(?:to\s+)?(\d{1,4})$/i);
  if (match) {
    const discipline =
      DISCIPLINES.find((name) => name.toLowerCase() === match[1].toLowerCase()) ?? null;
    if (discipline) {
      return {
        kind: "discipline",
        title: `${discipline} to ${Number(match[2])}`,
        discipline,
        targetRating: Number(match[2]),
      };
    }
  }
  return { kind: "text", title: prompt, discipline: null, targetRating: null };
}

export function createGoalFromPrompt(
  db: DatabaseSync,
  profileId: string,
  rawPrompt: string,
  options: { focus?: boolean; facetId?: string | null } = {},
): GoalView {
  const profile = db.prepare("SELECT id FROM profiles WHERE id = ?").get(profileId) as
    { id: string } | undefined;
  if (!profile) throw new ProfileError("Choose a profile first.", 400);

  const prompt = rawPrompt.trim().replace(/\s+/g, " ");
  if (!prompt) throw new ProfileError("Say what you want to work on.", 400);
  if (prompt.length > 160) throw new ProfileError("Keep the goal under 160 characters.", 400);

  const weapon = weaponFacet(prompt);
  if (weapon && !options.facetId)
    return createGoalFromFacet(db, profileId, weapon, { focus: options.focus ?? true });
  const parsed = interpretPrompt(prompt);
  if (parsed.kind === "discipline" && (parsed.targetRating! < 1 || parsed.targetRating! > 500)) {
    throw new ProfileError("Crafting ratings go from 1 to 500.", 400);
  }

  const current = parsed.discipline
    ? readCharacterContext(db, profileId).discipline(parsed.discipline).value
    : null;
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const steps = stepsFor(prompt, parsed.kind);
  const activate =
    options.focus === true || (options.focus !== false && !readActiveGoal(db, profileId));

  db.exec("BEGIN IMMEDIATE");
  try {
    if (activate) makePursuitRoom(db, profileId);
    db.prepare(
      `INSERT INTO goals (
         id, profile_id, title, prompt, kind, discipline, target_rating, current_rating, is_active, facet_id, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      profileId,
      parsed.title,
      prompt,
      parsed.kind,
      parsed.discipline,
      parsed.targetRating,
      current,
      activate ? 1 : 0,
      options.facetId ?? null,
      createdAt,
    );
    insertSteps(db, id, steps);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  const saved = readGoal(db, id);
  if (!saved) throw new ProfileError("Could not save the goal.", 500);
  return saved;
}

export function createGoalFromFacet(
  db: DatabaseSync,
  profileId: string,
  facetId: string,
  options: { focus?: boolean } = {},
): GoalView {
  const facet = facetById(facetId);
  const profile = db.prepare("SELECT id FROM profiles WHERE id = ?").get(profileId) as
    { id: string } | undefined;
  if (!profile) throw new ProfileError("Choose a profile first.", 400);
  const recommendation = recommendationFor(db, profileId, facetId);
  if (facetId === "achievement-note" && recommendation?.achievementId)
    return createGoalFromFacet(
      db,
      profileId,
      "collection-" + recommendation.achievementId,
      options,
    );
  if (recommendation?.progress === "done" && facetId.startsWith("collection-"))
    throw new ProfileError("This collection is already complete.", 409);
  if (
    recommendation?.progress === "done" &&
    (facetId.startsWith("weapon-") ||
      facetId === "mounts-note" ||
      facetId === "mastery-note" ||
      facetId === "craft-armorsmith-400")
  )
    throw new ProfileError("This goal is already complete.", 409);
  if (!facet && !recommendation) throw new ProfileError("That goal is not in Explore.", 404);

  const existingId = existingFacetGoal(db, profileId, {
    id: facetId,
    prompt: facet?.prompt ?? null,
  });
  if (existingId) {
    db.prepare("UPDATE goals SET facet_id = ? WHERE id = ? AND facet_id IS NULL").run(
      facetId,
      existingId,
    );
    if (options.focus) return setGoalActive(db, profileId, existingId);
    const saved = readGoal(db, existingId);
    if (!saved) throw new ProfileError("Could not save the goal.", 500);
    return saved;
  }

  const checkedSteps = recommendation?.checked ? recommendation.steps : null;
  if (facet?.prompt && !checkedSteps) {
    return createGoalFromPrompt(db, profileId, facet.prompt, {
      focus: options.focus,
      facetId: facet.id,
    });
  }

  const id = randomUUID();
  const createdAt = new Date().toISOString();
  const activate =
    options.focus === true || (options.focus !== false && !readActiveGoal(db, profileId));
  const discipline = facet?.id === "craft-armorsmith-400" ? "Armorsmith" : null;
  const target = discipline ? 400 : null;
  const current = discipline
    ? readCharacterContext(db, profileId).discipline(discipline).value
    : null;
  db.exec("BEGIN IMMEDIATE");
  try {
    if (activate) makePursuitRoom(db, profileId);
    db.prepare(
      `INSERT INTO goals (
         id, profile_id, title, prompt, kind, discipline, target_rating, current_rating, is_active, facet_id, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      profileId,
      facet?.name ?? recommendation?.name ?? facetId,
      facet?.prompt ?? recommendation?.name ?? facetId,
      discipline ? "discipline" : "text",
      discipline,
      target,
      current,
      activate ? 1 : 0,
      facetId,
      createdAt,
    );
    insertSteps(
      db,
      id,
      checkedSteps && checkedSteps.length > 0 ? checkedSteps : (facet?.steps ?? []),
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  const saved = readGoal(db, id);
  if (!saved) throw new ProfileError("Could not save the goal.", 500);
  return saved;
}

// The original flag and partial unique index reserve 1 for the newest pursuit.
// Older slots are 2–4. Repack on add so removing a middle slot never evicts early.
function makePursuitRoom(db: DatabaseSync, profileId: string) {
  const active = db
    .prepare("SELECT id FROM goals WHERE profile_id = ? AND is_active > 0 ORDER BY is_active")
    .all(profileId);
  const move = db.prepare("UPDATE goals SET is_active = ? WHERE profile_id = ? AND id = ?");
  active.forEach(({ id }, i) => move.run(i < 3 ? i + 2 : 0, profileId, id));
}

export function setGoalActive(db: DatabaseSync, profileId: string, goalId: string): GoalView {
  db.exec("BEGIN IMMEDIATE");
  try {
    const existing = ownedGoal(db, profileId, goalId);
    if (!existing.is_active) {
      makePursuitRoom(db, profileId);
      db.prepare("UPDATE goals SET is_active = 1 WHERE id = ?").run(existing.id);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  const saved = readGoal(db, goalId);
  if (!saved) throw new ProfileError("Could not restore that goal.", 500);
  return saved;
}

export function clearActiveGoal(db: DatabaseSync, profileId: string, goalId: string) {
  ownedGoal(db, profileId, goalId);
  db.prepare("UPDATE goals SET is_active = 0 WHERE id = ? AND profile_id = ?").run(
    goalId,
    profileId,
  );
}

export function deleteGoal(db: DatabaseSync, profileId: string, goalId: string) {
  const result = db
    .prepare("DELETE FROM goals WHERE id = ? AND profile_id = ?")
    .run(goalId, profileId);
  if (Number(result.changes) === 0)
    throw new ProfileError("That goal is not on this profile.", 404);
}

export function validateRating(value: unknown): asserts value is number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 500)
    throw new ProfileError("Enter a whole rating from 1 to 500.", 400);
}

export function updateGoalRating(db: DatabaseSync, profileId: string, id: string, target: unknown) {
  validateRating(target);
  ownedGoal(db, profileId, id);
  const goal = readGoal(db, id);
  if (!goal?.discipline || goal.targetRating == null)
    throw new ProfileError("Only discipline goals have a rating target.", 400);
  if (target === goal.targetRating) return;
  const title = `${goal.discipline} to ${target}`;
  // A fixed Explore milestone no longer describes a customized goal.
  db.prepare(
    "UPDATE goals SET title = ?, prompt = ?, target_rating = ?, facet_id = NULL WHERE id = ? AND profile_id = ?",
  ).run(title, title, target, id, profileId);
}

export function setStepDone(
  db: DatabaseSync,
  profileId: string,
  goalId: string,
  stepId: string,
  done: boolean,
): GoalView {
  ownedGoal(db, profileId, goalId);
  const result = db
    .prepare("UPDATE goal_steps SET done = ? WHERE id = ? AND goal_id = ?")
    .run(done ? 1 : 0, stepId, goalId);
  if (Number(result.changes) === 0) throw new ProfileError("That step is not on this goal.", 404);
  const saved = readGoal(db, goalId);
  if (!saved) throw new ProfileError("Could not update that step.", 500);
  return saved;
}

export function readActiveGoal(db: DatabaseSync, profileId: string): GoalView | null {
  const row = db
    .prepare(
      "SELECT id FROM goals WHERE profile_id = ? AND is_active > 0 ORDER BY is_active LIMIT 1",
    )
    .get(profileId) as { id: string } | undefined;
  return row ? readGoal(db, row.id) : null;
}

export function listGoals(db: DatabaseSync, profileId: string): GoalView[] {
  const rows = db
    .prepare(
      "SELECT id FROM goals WHERE profile_id = ? ORDER BY (is_active > 0) DESC, is_active, created_at DESC",
    )
    .all(profileId) as { id: string }[];
  const goals = rows
    .map((row) => readGoal(db, row.id))
    .filter((goal): goal is GoalView => goal !== null);
  let lookup: ReturnType<typeof collectionLookup> | undefined;
  let live: Map<string, Recommendation> | undefined;
  for (const goal of goals) {
    const id = goal.facetId;
    if (!id || goal.pauseReason) continue;
    let current: Recommendation | null | undefined;
    if (id.startsWith("collection-")) current = (lookup ??= collectionLookup(db, profileId))(id);
    else if (
      id === "vault-note" ||
      id === "achievement-note" ||
      id === "mastery-note" ||
      id === "mounts-note" ||
      id.startsWith("weapon-")
    ) {
      if (!live) {
        const data = evaluateExploreForProfile(db, profileId);
        live = new Map(
          [...data.inProgress, ...data.worthStarting, ...data.browse].map((r) => [r.facetId, r]),
        );
      }
      current = live.get(id);
    } else continue;
    if (current?.progress === "done") goal.pauseReason = "Complete";
    else if (!current || current.progress === "unknown" || current.next === "Unknown")
      goal.pauseReason = current?.why ?? "Refresh progress to confirm the next action.";
    else goal.liveAdvice = current;
  }
  return goals;
}

export function readGoal(db: DatabaseSync, goalId: string): GoalView | null {
  const row = db.prepare("SELECT * FROM goals WHERE id = ?").get(goalId) as GoalRow | undefined;
  if (!row) return null;
  const steps = db
    .prepare(
      `SELECT id, position, group_name, title, detail, done
       FROM goal_steps WHERE goal_id = ? ORDER BY position ASC`,
    )
    .all(goalId) as StepRow[];
  const targetRating = row.target_rating === null ? null : Number(row.target_rating);
  const context = readCharacterContext(db, row.profile_id);
  const progress = goalProgress(context, row.discipline, targetRating);
  const actor = levelingActor(row.facet_id);
  const target = context.roster.find((entry) => entry.name === actor);
  const activity = evaluateActivityRequirement(
    facetActivity(row.facet_id),
    readActivityPreferences(db, row.profile_id),
  );
  let pauseReason: string | null = null;
  if ((actor !== null || row.discipline) && context.rosterUnverified)
    pauseReason = "Refresh character progress to resume.";
  else if (row.discipline && targetRating !== null && progress.remaining === 0)
    pauseReason = "Target rating reached";
  else if (
    row.discipline &&
    targetRating !== null &&
    !progress.currentRating &&
    context.bestRating(row.discipline) >= targetRating
  )
    pauseReason = "Another character has reached this rating. Switch characters to review.";
  else if (actor !== null && !target)
    pauseReason = "Leveling character unavailable. Review this plan.";
  else if (target && target.level === null) pauseReason = "Refresh this character's level.";
  else if (target && (target.level ?? 0) >= 80) pauseReason = "Level 80 reached";
  else if (target && target.name !== context.characterName)
    pauseReason = `Switch to ${target.name} to continue`;
  else if (!activity.included) pauseReason = activity.reason;
  return {
    id: row.id,
    profileId: row.profile_id,
    title: row.title,
    prompt: row.prompt,
    kind: row.kind,
    discipline: row.discipline,
    targetRating,
    currentRating: row.discipline
      ? progress.currentRating
      : row.current_rating === null
        ? null
        : Number(row.current_rating),
    isActive: Number(row.is_active) > 0,
    facetId: row.facet_id ?? weaponFacet(row.prompt),
    characterName: row.discipline ? context.characterName : actor || null,
    pauseReason,
    ratingReason: row.discipline ? progress.ratingReason : null,
    remaining: progress.remaining,
    nextStep: progress.nextStep,
    createdAt: row.created_at,
    steps: steps.map((step) => ({
      id: step.id,
      position: Number(step.position),
      group: step.group_name,
      title: step.title,
      detail: step.detail,
      done: Number(step.done) === 1,
    })),
  };
}

function ownedGoal(db: DatabaseSync, profileId: string, goalId: string) {
  const row = db.prepare("SELECT id, profile_id, is_active FROM goals WHERE id = ?").get(goalId) as
    { id: string; profile_id: string; is_active: number } | undefined;
  if (!row || row.profile_id !== profileId)
    throw new ProfileError("That goal is not on this profile.", 404);
  return row;
}

function stepsFor(_prompt: string, _kind: "discipline" | "text") {
  return [...STARTER_STEPS];
}

function insertSteps(
  db: DatabaseSync,
  goalId: string,
  steps: { group: string; title: string; detail: string }[],
) {
  const insertStep = db.prepare(
    `INSERT INTO goal_steps (id, goal_id, position, group_name, title, detail, done)
     VALUES (?, ?, ?, ?, ?, ?, 0)`,
  );
  steps.forEach((step, index) => {
    insertStep.run(randomUUID(), goalId, index, step.group, step.title, step.detail);
  });
}

function existingFacetGoal(
  db: DatabaseSync,
  profileId: string,
  facet: { id: string; prompt: string | null },
): string | null {
  const linked = db
    .prepare("SELECT id FROM goals WHERE profile_id = ? AND facet_id = ?")
    .get(profileId, facet.id) as { id: string } | undefined;
  if (linked) return linked.id;
  if (facet.id.startsWith("weapon-")) {
    const manual = db
      .prepare(
        "SELECT id,prompt FROM goals WHERE profile_id=? AND facet_id IS NULL AND kind='text' ORDER BY (is_active > 0) DESC, is_active, created_at DESC",
      )
      .all(profileId) as { id: string; prompt: string }[];
    return manual.find((g) => weaponFacet(g.prompt) === facet.id)?.id ?? null;
  }
  if (facet.prompt !== "Armorsmith to 400") return null;
  const prior = db
    .prepare(
      `SELECT id FROM goals
       WHERE profile_id = ? AND discipline = 'Armorsmith' AND target_rating = 400
       ORDER BY (is_active > 0) DESC, is_active, created_at DESC LIMIT 1`,
    )
    .get(profileId) as { id: string } | undefined;
  return prior?.id ?? null;
}
