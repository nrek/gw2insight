import type { ActivityRequirement } from "@/lib/activities";
import type { GoalView } from "@/lib/goals";
import type { InsightGoalRow } from "@/lib/insight/goals";
import type { Recommendation } from "@/lib/recommendations";
import type { TodayCandidate } from "@/lib/today-inference";
import { nextVaultReset } from "@/lib/vault";
import type { WishlistHitTask } from "@/lib/wishlist";

const unrestricted = { verified: true, unrestricted: true } as const;

export function todayCandidates(input: {
  goals: GoalView[];
  wishlist: WishlistHitTask[];
  pinned: InsightGoalRow[];
  recommendations: Recommendation[];
  now: Date;
}): TodayCandidate[] {
  return [
    ...input.goals.flatMap(goalCandidate),
    ...input.wishlist.flatMap(wishlistCandidate),
    ...input.pinned.flatMap(pinnedCandidate),
    ...input.recommendations.flatMap((item) => recommendationCandidate(item, input.now)),
  ];
}

function goalCandidate(goal: GoalView): TodayCandidate[] {
  const remaining = goal.steps.filter((step) => !step.done);
  const next = remaining[0];
  if (!next) return [];
  return [
    {
      goalId: goal.id,
      actionId: `goal-step:${next.id}`,
      kind: "tracked",
      source: "Hit List",
      title: goal.title,
      action: next.title,
      scope: goal.characterName ? "character" : "account",
      characterName: goal.characterName,
      destination: { href: `/goals/${goal.id}`, label: "Open goal" },
      activity: unrestricted,
      eligibility: "eligible",
      progress: { completed: goal.steps.length - remaining.length, total: goal.steps.length },
      remaining: {
        effort: remaining.length,
        unit: "steps",
        gates: next.group === "Blocked" ? 1 : 0,
        resourceCostKnown: false,
      },
      evidence: [
        {
          id: "goal-state",
          label: "Goal state",
          state: "verified",
          detail: `${remaining.length} unchecked ${remaining.length === 1 ? "step" : "steps"} remain`,
        },
      ],
      confidence: "high",
      intent: {
        active: goal.isActive,
        tracked: true,
        pinned: false,
        workStarted: remaining.length < goal.steps.length,
        valuableOwned: false,
        directGoalConnection: true,
      },
      nextActionVerified: true,
    },
  ];
}

function wishlistCandidate(task: WishlistHitTask): TodayCandidate[] {
  const eligible = task.state === "earn" || task.state === "vendor";
  const blocked = task.state === "gate";
  if (task.state === "paused") return [];
  const taskMap = task.map ?? null;
  return [
    {
      goalId: `wishlist:${task.goalId}`,
      actionId: `wishlist-action:${task.goalId}:${task.state}`,
      kind: taskMap ? "while-there" : "tracked",
      source: "Wishlist",
      title: task.title,
      action: task.detail,
      scope: "account",
      destination: {
        href: task.href,
        label: taskMap ? "View route" : "Open Wishlist",
        map: taskMap,
        mapSlug: task.mapSlug,
      },
      activity: unrestricted,
      eligibility: eligible ? "eligible" : blocked ? "blocked" : "unknown",
      blocker: blocked ? { verified: true, resolution: task.detail } : null,
      progress: null,
      remaining: { effort: 1, unit: "action", gates: blocked ? 1 : 0, resourceCostKnown: true },
      evidence: [
        {
          id: "wishlist-route",
          label: "Acquisition route",
          state: task.state === "verify" ? "unknown" : "verified",
          detail: task.detail,
        },
      ],
      confidence: task.state === "verify" ? "low" : "high",
      intent: {
        active: false,
        tracked: true,
        pinned: false,
        workStarted: false,
        valuableOwned: task.state === "vendor",
        directGoalConnection: true,
      },
      nextActionVerified: task.state !== "verify",
    },
  ];
}

function pinnedCandidate(goal: InsightGoalRow): TodayCandidate[] {
  if (!goal.pinned) return [];
  const payload = goal.payload as { href?: unknown; summary?: unknown } | null;
  const href = typeof payload?.href === "string" ? payload.href : null;
  const summary = typeof payload?.summary === "string" ? payload.summary : null;
  if (!href || !summary) return [];
  return [
    {
      goalId: `insight:${goal.id}`,
      actionId: `insight-action:${goal.id}`,
      kind: "tracked",
      source: "Pinned goal",
      title: goal.title,
      action: summary,
      scope: "account",
      destination: { href, label: "Open pinned goal" },
      activity: unrestricted,
      eligibility: "eligible",
      progress: null,
      remaining: { effort: null, unit: "unknown", gates: 0, resourceCostKnown: false },
      evidence: [
        {
          id: "pin-state",
          label: "Pin state",
          state: "verified",
          detail: "This action is pinned by the player",
        },
        {
          id: "pin-progress",
          label: "Progress",
          state: "unknown",
          detail: "Completion is not synchronized for this pinned action",
        },
      ],
      confidence: "medium",
      intent: {
        active: false,
        tracked: true,
        pinned: true,
        workStarted: false,
        valuableOwned: false,
        directGoalConnection: true,
      },
      nextActionVerified: true,
    },
  ];
}

function recommendationCandidate(item: Recommendation, now: Date): TodayCandidate[] {
  if (!item.checked || item.progress === "done" || item.next === "Unknown") return [];
  const partial = item.progress === "partial";
  return [
    {
      goalId: `explore:${item.facetId}`,
      actionId: `explore-action:${item.facetId}:${item.next}`,
      kind: item.facetId === "vault-note" ? "timely" : "within-reach",
      source: "Explore",
      title: item.name,
      action: item.next,
      scope: item.scope === "character" ? "character" : "account",
      destination: { href: `/explore/${item.facetId}`, label: "Open recommendation" },
      tracking: { facetId: item.facetId },
      activity: recommendationActivity(item),
      eligibility: item.blocked ? "blocked" : "eligible",
      blocker: item.blocked
        ? { verified: item.progress !== "unknown", resolution: item.next }
        : null,
      progress: null,
      remaining: {
        effort: item.remainingWork,
        unit: "steps",
        gates: item.blocked ? 1 : 0,
        resourceCostKnown: item.remains !== "Unknown",
      },
      window:
        item.facetId === "vault-note"
          ? { endsAt: nextVaultReset("daily", now).toISOString() }
          : null,
      evidence: [
        {
          id: "explore-progress",
          label: "Progress",
          state: item.progress === "unknown" ? "unknown" : "verified",
          detail: item.why,
        },
      ],
      confidence: item.progress === "unknown" ? "low" : "high",
      intent: {
        active: false,
        tracked: false,
        pinned: false,
        workStarted: partial,
        valuableOwned: false,
        directGoalConnection: false,
      },
      nextActionVerified: item.progress !== "unknown",
    },
  ];
}

function recommendationActivity(item: Recommendation): ActivityRequirement {
  if (item.facetId !== "vault-note") return unrestricted;
  const detail = item.steps[0]?.detail ?? "";
  if (/\bWvW\b/i.test(detail)) return { verified: true, anyOf: ["wvw"] };
  if (/\bPvP\b/i.test(detail)) return { verified: true, anyOf: ["pvp"] };
  if (/\bPvE\b/i.test(detail)) {
    return {
      verified: true,
      anyOf: ["open-world", "fractals", "raids", "strikes", "dungeons"],
    };
  }
  return { verified: false };
}
