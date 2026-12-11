import type { DatabaseSync } from "node:sqlite";
import type { ExploreGoal } from "@/components/explore-card";
import type { HitGoal, InsightLine as ListedLine, StepInsight } from "@/components/hit-list-card";
import { readGoal, type GoalView } from "@/lib/goals";
import { summarizeHoldings } from "@/lib/holdings";
import { goalValues } from "@/lib/item-card";
import { armorsmithStepInsights, ownedForProfile, type InsightLine } from "@/lib/needs";
import { snapshotMap } from "@/lib/snapshots";
import { profileFreshness } from "@/lib/view";

const SHOWN = 8;

export type ListViewName = "owned" | "buy" | "craft";

const LIST_VIEWS: Record<ListViewName, { title: string; showCost: boolean }> = {
  owned: { title: "Use materials you already own", showCost: false },
  buy: { title: "Buy missing materials", showCost: true },
  craft: { title: "Craft in order", showCost: false },
};

export async function exploreGoalFrom(db: DatabaseSync, goal: GoalView): Promise<ExploreGoal> {
  const hit = goal.discipline === "Armorsmith" ? await hitFromGoal(db, goal) : null;
  const insights = new Map((hit?.steps ?? []).map((step) => [step.id, step.insight ?? null]));
  return {
    id: goal.id,
    isActive: goal.isActive,
    steps: goal.steps.map((step) => ({
      id: step.id,
      title: step.title,
      detail: step.detail,
      done: step.done,
      insight: insights.get(step.id) ?? null,
    })),
  };
}

export async function hitFromGoal(db: DatabaseSync, goal: GoalView): Promise<HitGoal> {
  const insights = await insightsFor(db, goal);
  return {
    id: goal.id,
    title: goal.title,
    currentRating: goal.currentRating,
    targetRating: goal.targetRating,
    characterName: goal.characterName,
    ratingReason: goal.ratingReason,
    remaining: goal.remaining,
    nextStep: goal.nextStep,
    steps: goal.steps.map((step) => ({
      id: step.id,
      group: step.group,
      title: step.title,
      detail: step.detail,
      done: step.done,
      insight: insights[step.title] ?? null,
    })),
  };
}

export async function goalListView(
  db: DatabaseSync,
  profileId: string,
  goalId: string,
  view: string,
) {
  if (view !== "owned" && view !== "buy" && view !== "craft") return null;
  const goal = readGoal(db, goalId);
  if (!goal || goal.profileId !== profileId) return null;
  const route = routeFor(db, goal);
  if (!route?.built.supported) return null;
  const spec = LIST_VIEWS[view];
  const lines = route.built[view];
  const values = await goalValues(
    db,
    lines.map((line) => line.itemId),
  );
  return {
    heading: spec.title,
    goalTitle: goal.title,
    lines: priced(lines, values, spec.showCost),
  };
}

async function insightsFor(db: DatabaseSync, goal: GoalView): Promise<Record<string, StepInsight>> {
  const route = routeFor(db, goal);
  if (!route?.built.supported) return {};
  const { built } = route;
  const shownIds = [built.owned, built.buy, built.craft].flatMap((lines) =>
    lines.slice(0, SHOWN).map((line) => line.itemId),
  );
  const values = await goalValues(db, shownIds);

  return {
    "Use materials you already own": pack(
      goal.id,
      "owned",
      built.owned,
      ownedSummary(built.owned, route.missing),
      values,
      false,
    ),
    "Buy missing materials": pack(goal.id, "buy", built.buy, buySummary(built.buy), values, true),
    "Craft in order": pack(goal.id, "craft", built.craft, craftSummary(built.craft), values, false),
  };
}

function routeFor(db: DatabaseSync, goal: GoalView) {
  if (goal.discipline !== "Armorsmith" || goal.targetRating === null) return null;
  const owned = ownedForProfile(db, goal.profileId);
  const snapshots = snapshotMap(profileFreshness(db, goal.profileId).rows);
  const payload = (resource: "characters" | "bank" | "materials" | "shared") =>
    snapshots.get(resource)?.payload ?? null;
  const places = new Map(
    summarizeHoldings({
      characters: payload("characters"),
      bank: payload("bank"),
      materials: payload("materials"),
      shared: payload("shared"),
    }).map((row) => [row.id, row]),
  );
  return {
    missing: owned.inventory === "missing",
    built: armorsmithStepInsights({
      discipline: goal.discipline,
      fromRating: goal.currentRating,
      toRating: goal.targetRating,
      owned: owned.inventory === "missing" ? null : owned.counts,
      places,
    }),
  };
}

function pack(
  goalId: string,
  view: ListViewName,
  lines: InsightLine[],
  summary: string,
  values: Map<number, number | null>,
  showCost: boolean,
): StepInsight {
  return {
    summary,
    lines: priced(lines.slice(0, SHOWN), values, showCost),
    more: Math.max(0, lines.length - SHOWN),
    href: `/lists?goal=${goalId}&view=${view}`,
  };
}

function priced(
  lines: InsightLine[],
  values: Map<number, number | null>,
  showCost: boolean,
): ListedLine[] {
  return lines.map((line) => {
    const unit = values.get(line.itemId) ?? null;
    return { ...line, value: unit, copper: showCost && unit !== null ? unit * line.count : null };
  });
}

function ownedSummary(lines: InsightLine[], missing: boolean) {
  if (missing) return "Sync storage to see ingredients you already hold.";
  if (lines.length === 0) return "Nothing from this route is in storage yet.";
  return `${lines.length} ingredient${lines.length === 1 ? "" : "s"} already in storage`;
}

function buySummary(lines: InsightLine[]) {
  if (lines.length === 0) return "Nothing left to buy for this route.";
  return `${lines.length} material${lines.length === 1 ? "" : "s"} still short`;
}

function craftSummary(lines: InsightLine[]) {
  if (lines.length === 0) return "Nothing left to craft on this route.";
  const first = lines[0]?.name ?? "the next craft";
  return lines.length === 1 ? first : `${first}, then ${lines.length - 1} more`;
}
