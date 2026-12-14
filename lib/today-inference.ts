import {
  evaluateActivityRequirement,
  type ActivityId,
  type ActivityRequirement,
} from "@/lib/activities";

export type TodayCandidateKind = "tracked" | "within-reach" | "while-there" | "timely";
export type TodayEvidenceState =
  "verified" | "partial" | "stale" | "unknown" | "missing-permission";

export type TodayEvidence = {
  id: string;
  label: string;
  state: TodayEvidenceState;
  detail: string;
};

export type TodayCandidate = {
  goalId: string;
  actionId: string;
  kind: TodayCandidateKind;
  source: string;
  title: string;
  action: string;
  scope: "account" | "character";
  characterName?: string | null;
  destination: {
    href: string;
    label: string;
    map?: string | null;
    mapSlug?: string | null;
  };
  tracking?: { facetId: string } | null;
  activity: ActivityRequirement;
  eligibility: "eligible" | "blocked" | "unknown" | "completed" | "expired";
  blocker?: { verified: boolean; resolution: string } | null;
  progress?: { completed: number; total: number } | null;
  remaining: {
    effort: number | null;
    unit: string;
    gates: number;
    resourceCostKnown: boolean;
  };
  window?: { startsAt?: string | null; endsAt?: string | null } | null;
  evidence: TodayEvidence[];
  confidence: "high" | "medium" | "low";
  intent: {
    active: boolean;
    tracked: boolean;
    pinned: boolean;
    workStarted: boolean;
    valuableOwned: boolean;
    directGoalConnection: boolean;
  };
  nextActionVerified: boolean;
  resourceKeys?: string[];
};

export type TodayItem = TodayCandidate & {
  rankScore: number;
  explanation: string;
  uncertainty: string | null;
  conflictsWith: string[];
};

export type TodayInferenceOptions = {
  selectedActivities: ActivityId[];
  now: Date;
  maxItems?: number;
  includeAllWithinReach?: boolean;
};

export type TodayCacheVersions = {
  account: string;
  character: string;
  preferences: string;
  intent: string;
  snapshots: string;
  catalog: string;
};

const KIND_WEIGHT: Record<TodayCandidateKind, number> = {
  tracked: 220,
  timely: 120,
  "while-there": 100,
  "within-reach": 80,
};

const EVIDENCE_WEIGHT: Record<TodayEvidenceState, number> = {
  verified: 30,
  partial: 12,
  stale: -25,
  unknown: -35,
  "missing-permission": -45,
};

const CACHE = new Map<string, { expiresAt: number; items: TodayItem[] }>();
const CACHE_LIMIT = 100;

export function inferToday(
  candidates: readonly TodayCandidate[],
  options: TodayInferenceOptions,
): TodayItem[] {
  const deduped = new Map<string, TodayItem>();
  for (const candidate of candidates) {
    if (!qualifies(candidate, options)) continue;
    const item = materialize(candidate, candidates, options.now);
    const prior = deduped.get(candidate.actionId);
    if (!prior || compareItems(item, prior) < 0) deduped.set(candidate.actionId, item);
  }

  const ranked = [...deduped.values()].sort(compareItems);
  // Keep the ordinary edition limit for other sections. View all needs the
  // full eligible set even when tracked goals fill the entire edition.
  const limit = options.maxItems ?? 6;
  const limited = options.includeAllWithinReach
    ? ranked.filter((item, index) => index < limit || item.kind === "within-reach")
    : ranked.slice(0, limit);
  return limited.map((item) => ({
    ...item,
    conflictsWith: conflictTitles(item, limited),
  }));
}

export function inferTodayCached(
  candidates: readonly TodayCandidate[],
  options: TodayInferenceOptions,
  versions: TodayCacheVersions,
): TodayItem[] {
  const minute = Math.floor(options.now.getTime() / 60_000);
  const key = JSON.stringify({
    ...versions,
    minute,
    maxItems: options.maxItems ?? 6,
    includeAllWithinReach: options.includeAllWithinReach ?? false,
  });
  const cached = CACHE.get(key);
  if (cached && cached.expiresAt > options.now.getTime()) return cached.items;
  const items = inferToday(candidates, options);
  const expiry = Math.min(
    (minute + 1) * 60_000,
    ...items
      .map((item) => Date.parse(item.window?.endsAt ?? ""))
      .filter((value) => Number.isFinite(value) && value > options.now.getTime()),
  );
  CACHE.set(key, { expiresAt: expiry, items });
  while (CACHE.size > CACHE_LIMIT) CACHE.delete(CACHE.keys().next().value!);
  return items;
}

function qualifies(candidate: TodayCandidate, options: TodayInferenceOptions) {
  if (!candidate.destination.href || !candidate.action.trim() || !candidate.nextActionVerified)
    return false;
  if (["completed", "expired", "unknown"].includes(candidate.eligibility)) return false;
  if (candidate.progress && candidate.progress.total > 0) {
    if (candidate.progress.completed >= candidate.progress.total) return false;
  }
  const activity = evaluateActivityRequirement(
    candidate.activity,
    options.selectedActivities,
    "mine",
  );
  if (!activity.included || activity.state === "unverified") return false;
  if (candidate.eligibility === "blocked" && !candidate.blocker?.verified) return false;

  const starts = parseWindow(candidate.window?.startsAt);
  const ends = parseWindow(candidate.window?.endsAt);
  if (ends !== null && ends <= options.now.getTime()) return false;
  if (
    candidate.kind === "timely" &&
    starts !== null &&
    starts > options.now.getTime() + 6 * 3600_000
  )
    return false;

  if (candidate.kind === "within-reach") {
    const relevant = Object.values(candidate.intent).some(Boolean);
    const effortKnown =
      candidate.remaining.effort !== null ||
      candidate.remaining.gates > 0 ||
      candidate.remaining.resourceCostKnown;
    if (!relevant || !effortKnown) return false;
  }
  return candidate.evidence.some(
    (entry) => entry.state === "verified" || entry.state === "partial",
  );
}

function materialize(
  candidate: TodayCandidate,
  all: readonly TodayCandidate[],
  now: Date,
): TodayItem {
  const progress = candidate.progress;
  const progressRatio =
    progress && progress.total > 0 ? Math.min(1, progress.completed / progress.total) : 0;
  const evidenceScore = candidate.evidence.reduce(
    (sum, entry) => sum + EVIDENCE_WEIGHT[entry.state],
    0,
  );
  const effortScore =
    candidate.remaining.effort === null ? -30 : Math.max(-20, 100 - candidate.remaining.effort * 4);
  const intentScore =
    (candidate.intent.active ? 500 : 0) +
    (candidate.intent.tracked ? 300 : 0) +
    (candidate.intent.pinned ? 180 : 0) +
    (candidate.intent.workStarted ? 170 : 0) +
    (candidate.intent.valuableOwned ? 140 : 0) +
    (candidate.intent.directGoalConnection ? 150 : 0);
  const timingScore = timeScore(candidate, now);
  const mapOverlap = candidate.destination.map
    ? all.some(
        (other) =>
          other !== candidate &&
          other.destination.map === candidate.destination.map &&
          (other.intent.active || other.intent.tracked),
      )
      ? 90
      : 0
    : 0;
  const blockerPenalty = candidate.eligibility === "blocked" ? 120 : 0;
  const gatePenalty = candidate.remaining.gates * 45;
  const confidenceScore =
    candidate.confidence === "high" ? 80 : candidate.confidence === "medium" ? 20 : -40;
  const rankScore =
    KIND_WEIGHT[candidate.kind] +
    intentScore +
    Math.round(progressRatio * 260) +
    evidenceScore +
    effortScore +
    timingScore +
    mapOverlap +
    confidenceScore -
    blockerPenalty -
    gatePenalty;
  return {
    ...candidate,
    rankScore,
    explanation: explanationFor(candidate),
    uncertainty: uncertaintyFor(candidate),
    conflictsWith: [],
  };
}

function explanationFor(candidate: TodayCandidate) {
  const reasons: string[] = [];
  if (candidate.intent.active) reasons.push("This is your current focus");
  else if (candidate.intent.tracked) reasons.push("You chose to track this goal");
  else if (candidate.intent.pinned) reasons.push("You pinned this action");
  if (candidate.intent.workStarted && candidate.progress) {
    reasons.push(
      `${candidate.progress.completed} of ${candidate.progress.total} verified steps are complete`,
    );
  } else if (candidate.intent.workStarted) reasons.push("Verified progress is already underway");
  if (candidate.intent.valuableOwned) reasons.push("A valuable required resource is already owned");
  if (candidate.intent.directGoalConnection) reasons.push("This directly advances a tracked need");
  if (candidate.destination.map) reasons.push(`The action is in ${candidate.destination.map}`);
  if (candidate.eligibility === "blocked" && candidate.blocker) {
    reasons.push(`The verified blocker is actionable: ${candidate.blocker.resolution}`);
  }
  const verified = candidate.evidence
    .filter((entry) => entry.state === "verified")
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((entry) => entry.detail);
  if (verified.length) reasons.push(verified.join("; "));
  return `${reasons.join(". ")}.`;
}

function uncertaintyFor(candidate: TodayCandidate) {
  const uncertain = candidate.evidence
    .filter((entry) => entry.state !== "verified")
    .sort((a, b) => a.id.localeCompare(b.id));
  if (uncertain.length === 0) return null;
  return uncertain.map((entry) => `${entry.label}: ${entry.detail}`).join(" · ");
}

function timeScore(candidate: TodayCandidate, now: Date) {
  const starts = parseWindow(candidate.window?.startsAt);
  const ends = parseWindow(candidate.window?.endsAt);
  if (starts !== null && starts <= now.getTime() + 60 * 60_000) return 150;
  if (ends !== null && ends <= now.getTime() + 6 * 60 * 60_000) return 100;
  return 0;
}

function parseWindow(value: string | null | undefined) {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function compareItems(a: TodayItem, b: TodayItem) {
  return (
    Number(b.intent.active) - Number(a.intent.active) ||
    b.rankScore - a.rankScore ||
    a.goalId.localeCompare(b.goalId) ||
    a.actionId.localeCompare(b.actionId) ||
    a.title.localeCompare(b.title)
  );
}

function conflictTitles(item: TodayItem, selected: readonly TodayItem[]) {
  const keys = new Set(item.resourceKeys ?? []);
  if (keys.size === 0) return [];
  return selected
    .filter(
      (other) =>
        other.actionId !== item.actionId && (other.resourceKeys ?? []).some((key) => keys.has(key)),
    )
    .map((other) => other.title)
    .sort((a, b) => a.localeCompare(b));
}
