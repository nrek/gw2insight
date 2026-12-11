export type VaultObjective = {
  id: number;
  title: string;
  track: string;
  acclaim: number;
  progressCurrent: number;
  progressComplete: number;
  ready: boolean;
};

const TRACK_ORDER = ["PvE", "PvP", "WvW"];

export const ASTRAL_ACCLAIM_ICON =
  "https://render.guildwars2.com/file/1856A01E331452E4C14E4C9CF4F818E3FAEF9B79/3124964.png";

export const VAULT_COMPLETE_AT = { daily: 4, weekly: 6 } as const;

export function completedCount(payload: unknown): number | null {
  if (!payload || typeof payload !== "object") return null;
  const meta = (payload as { meta_progress_current?: unknown }).meta_progress_current;
  if (typeof meta === "number") return meta;
  const objectives = (payload as { objectives?: unknown }).objectives;
  if (!Array.isArray(objectives)) return null;
  let count = 0;
  for (const entry of objectives) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    const current = typeof row.progress_current === "number" ? row.progress_current : 0;
    const complete = typeof row.progress_complete === "number" ? row.progress_complete : 0;
    if (row.claimed === true || (complete > 0 && current >= complete)) count += 1;
  }
  return count;
}

export function currentPeriodStart(period: "daily" | "weekly", now: Date) {
  if (period === "daily") {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const start = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() - daysSinceMonday,
      7,
      30,
      0,
      0,
    ),
  );
  if (start.getTime() > now.getTime()) start.setUTCDate(start.getUTCDate() - 7);
  return start;
}

export function vaultSnapshotCurrent(
  period: "daily" | "weekly",
  succeededAt: string | null,
  now: Date,
) {
  if (!succeededAt) return false;
  const fetched = Date.parse(succeededAt);
  if (!Number.isFinite(fetched)) return false;
  return fetched >= currentPeriodStart(period, now).getTime();
}

export function nextVaultReset(period: "daily" | "weekly", now: Date) {
  if (period === "daily") {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  }
  const daysUntilMonday = (1 - now.getUTCDay() + 7) % 7;
  const reset = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate() + daysUntilMonday,
      7,
      30,
      0,
      0,
    ),
  );
  if (reset.getTime() <= now.getTime()) reset.setUTCDate(reset.getUTCDate() + 7);
  return reset;
}

export function formatResetIn(period: "daily" | "weekly", now: Date) {
  const remaining = Math.max(0, nextVaultReset(period, now).getTime() - now.getTime());
  const minutes = Math.floor(remaining / 60_000);
  if (minutes === 0) {
    const seconds = Math.ceil(remaining / 1000);
    return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  }
  const days = Math.floor(minutes / (60 * 24));
  const hours = Math.floor((minutes % (60 * 24)) / 60);
  const mins = minutes % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days} ${days === 1 ? "day" : "days"}`);
  parts.push(`${hours} ${hours === 1 ? "hour" : "hours"}`);
  parts.push(`${mins} ${mins === 1 ? "minute" : "minutes"}`);
  return parts.join(", ");
}

export function incompleteObjectives(payload: unknown): VaultObjective[] | null {
  if (!payload || typeof payload !== "object") return null;
  const objectives = (payload as { objectives?: unknown }).objectives;
  if (!Array.isArray(objectives)) return null;

  const rows: VaultObjective[] = [];
  for (const entry of objectives) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== "number" || typeof row.title !== "string" || row.claimed === true)
      continue;
    const progressCurrent = typeof row.progress_current === "number" ? row.progress_current : 0;
    const progressComplete = typeof row.progress_complete === "number" ? row.progress_complete : 0;
    rows.push({
      id: row.id,
      title: row.title,
      track: typeof row.track === "string" ? row.track : "",
      acclaim: typeof row.acclaim === "number" ? row.acclaim : 0,
      progressCurrent,
      progressComplete,
      ready: progressComplete > 0 && progressCurrent >= progressComplete,
    });
  }

  rows.sort((a, b) => {
    if (a.ready !== b.ready) return a.ready ? 1 : -1;
    const trackA = TRACK_ORDER.indexOf(a.track);
    const trackB = TRACK_ORDER.indexOf(b.track);
    const left = trackA === -1 ? TRACK_ORDER.length : trackA;
    const right = trackB === -1 ? TRACK_ORDER.length : trackB;
    return left - right || a.title.localeCompare(b.title);
  });
  return rows;
}
