import type { SnapshotResource, SnapshotRow } from "@/lib/snapshots";

// Keep first-run decisions independent of character names, levels and account goals.
export function preparationStep(
  ready: boolean,
  count: number,
  choice: string | null,
  synced: boolean,
) {
  if (!ready) return "reading";
  if (!count) return synced ? "limited" : "checking";
  if (count > 1 && !choice) return "pick";
  return synced ? "ready" : "building";
}

export const FIRST_TODAY_CORE_RESOURCES = [
  "account",
  "characters",
  "vault_daily",
  "vault_weekly",
] as const satisfies readonly SnapshotResource[];

export type FirstTodayFailureCategory =
  "none" | "missing-permission" | "invalid-key" | "rate-limited" | "upstream-unavailable";

export type FirstTodaySnapshotState = {
  needsPreparation: boolean;
  coreSettled: boolean;
  supportedCoreDomains: number;
  totalCoreDomains: number;
  lastCheckedAt: string | null;
  failureCategory: FirstTodayFailureCategory;
};

export function firstTodaySnapshotState(
  rows: SnapshotRow[],
  hasApiKey: boolean,
): FirstTodaySnapshotState {
  const byResource = new Map(rows.map((row) => [row.resource, row]));
  const core = FIRST_TODAY_CORE_RESOURCES.map((resource) => byResource.get(resource));
  const errors = core.flatMap((row) => (row?.error ? [row.error] : []));
  const checked = core.filter((row) => Boolean(row?.checkedAt));

  return {
    needsPreparation: hasApiKey && checked.length < FIRST_TODAY_CORE_RESOURCES.length,
    coreSettled: checked.length === FIRST_TODAY_CORE_RESOURCES.length,
    supportedCoreDomains: core.filter((row) => Boolean(row?.payload && row.succeededAt)).length,
    totalCoreDomains: FIRST_TODAY_CORE_RESOURCES.length,
    lastCheckedAt: latest(rows.map((row) => row.checkedAt)),
    failureCategory: classifyFailure(errors),
  };
}

export type FirstTodayObservation = {
  durationMs: number | null;
  failureCategory: FirstTodayFailureCategory;
  supportedCoreDomains: number;
  totalCoreDomains: number;
  qualifiedCards: number;
};

export function firstTodayObservation(
  state: FirstTodaySnapshotState,
  qualifiedCards: number,
  startedAt: string | null,
  now = Date.now(),
): FirstTodayObservation | null {
  if (!state.coreSettled) return null;
  const started = startedAt ? Date.parse(startedAt) : Number.NaN;
  if (!Number.isFinite(started) || now - started > 30 * 60_000) return null;
  return {
    durationMs: Math.max(0, now - started),
    failureCategory: state.failureCategory,
    supportedCoreDomains: state.supportedCoreDomains,
    totalCoreDomains: state.totalCoreDomains,
    qualifiedCards: Math.max(0, Math.trunc(qualifiedCards)),
  };
}

const observedEditions = new Set<string>();

export function observeFirstTodayEdition(
  profileId: string,
  keyCheckedAt: string | null,
  observation: FirstTodayObservation | null,
) {
  if (!observation) return false;
  const key = `${profileId}:${keyCheckedAt ?? "unknown"}`;
  if (observedEditions.has(key)) return false;
  observedEditions.add(key);
  console.info("gw2 first-today ready", {
    profileId,
    ...observation,
  });
  return true;
}

function classifyFailure(errors: string[]): FirstTodayFailureCategory {
  const message = errors.join(" ").toLowerCase();
  if (!message) return "none";
  if (message.includes("missing permission")) return "missing-permission";
  if (message.includes("rejected") || message.includes("api key")) return "invalid-key";
  if (message.includes("rate limit")) return "rate-limited";
  return "upstream-unavailable";
}

function latest(values: Array<string | null>) {
  return (
    values
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1) ?? null
  );
}
