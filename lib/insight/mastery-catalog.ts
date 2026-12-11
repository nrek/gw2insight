import type { DatabaseSync } from "node:sqlite";
import { MASTERY_CATALOG, type MasteryOpportunity } from "@/lib/insight/mastery";
import { wikiPageUrl } from "@/lib/wiki";

const REFRESH_INTERVAL = 7 * 24 * 60 * 60_000;
const RETRY_INTERVAL = 10 * 60_000;
const CHUNK = 200;

type FetchPublic = (path: string) => Promise<unknown>;
type State = { attempted_at: number; imported_at: number | null; failed: number };
type StoredRow = {
  achievement_id: number;
  name: string;
  requirement: string;
  region: string;
  points: number;
  tier_count: number | null;
};

export type MasteryAchievement = {
  achievementId: number;
  name: string;
  requirement: string;
  region: string;
  points: number;
  tierCount: number | null;
};

/** API region codes mapped to the in-game mastery region names. */
export const MASTERY_REGION_LABELS: Record<string, string> = {
  Tyria: "Central Tyria",
  Maguuma: "Heart of Thorns",
  Desert: "Path of Fire",
  Tundra: "Icebrood Saga",
  Jade: "End of Dragons",
  Sky: "Secrets of the Obscure",
  Janthir: "Janthir Wilds",
};

export function masteryRegionLabel(region: string) {
  return MASTERY_REGION_LABELS[region] ?? region;
}

const positive = (id: unknown): id is number =>
  typeof id === "number" && Number.isSafeInteger(id) && id > 0;

function state(db: DatabaseSync) {
  return db
    .prepare("SELECT attempted_at, imported_at, failed FROM mastery_catalog_state WHERE id = 1")
    .get() as State | undefined;
}

export function masteryCatalogDue(db: DatabaseSync, now = Date.now()) {
  const previous = state(db);
  return (
    !previous ||
    ((previous.imported_at === null || previous.imported_at <= now - REFRESH_INTERVAL) &&
      previous.attempted_at <= now - RETRY_INTERVAL)
  );
}

async function fetchPublic(path: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(`https://api.guildwars2.com/v2/${path}`, {
        headers: { "Accept-Language": "en" },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`ArenaNet achievements returned HTTP ${response.status}.`);
      return (await response.json()) as unknown;
    } catch (error) {
      if (attempt === 2)
        throw error instanceof Error ? error : new Error("ArenaNet achievements request failed.");
      await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
    }
  }
}

/** Fetch /v2/achievements in chunks; records missing from a chunk are tolerated. */
async function achievementBatches(fetcher: FetchPublic, ids: number[]) {
  const rows: Record<string, unknown>[] = [];
  let next = 0;
  let failure: Error | undefined;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (!failure && next < ids.length) {
        const start = next;
        next += CHUNK;
        const chunk = ids.slice(start, start + CHUNK);
        try {
          const values = await fetcher(`achievements?ids=${chunk.join(",")}`);
          if (!Array.isArray(values)) throw new Error("Invalid ArenaNet achievements batch.");
          for (const value of values) {
            if (value && typeof value === "object") rows.push(value as Record<string, unknown>);
          }
        } catch (error) {
          failure =
            error instanceof Error ? error : new Error("Unable to load ArenaNet achievements.");
        }
      }
    }),
  );
  if (failure) throw failure;
  return rows;
}

export async function refreshMasteryCatalog(
  db: DatabaseSync,
  {
    now = Date.now(),
    fetcher = fetchPublic,
    force = false,
  }: { now?: number; fetcher?: FetchPublic; force?: boolean } = {},
) {
  const claim = db
    .prepare(
      `INSERT INTO mastery_catalog_state (id, attempted_at) VALUES (1, ?)
    ON CONFLICT(id) DO UPDATE SET attempted_at = excluded.attempted_at, failed = 0
    WHERE (attempted_at <= ? OR (? = 1 AND failed = 1)) AND (? = 1 OR imported_at IS NULL OR imported_at <= ?)`,
    )
    .run(now, now - RETRY_INTERVAL, force ? 1 : 0, force ? 1 : 0, now - REFRESH_INTERVAL);
  if (!claim.changes) return null;

  try {
    const ids = await fetcher("achievements");
    if (!Array.isArray(ids) || ids.length === 0 || !ids.every(positive)) {
      throw new Error("Invalid ArenaNet achievements index.");
    }
    const records = await achievementBatches(fetcher, ids as number[]);
    const kept: MasteryAchievement[] = [];
    for (const record of records) {
      if (!positive(record.id) || typeof record.name !== "string" || !record.name.trim()) continue;
      const rewards = Array.isArray(record.rewards) ? record.rewards : [];
      const mastery = rewards.filter((reward): reward is { type: string; region?: unknown } =>
        Boolean(
          reward && typeof reward === "object" && (reward as { type?: unknown }).type === "Mastery",
        ),
      );
      if (mastery.length === 0) continue;
      const region =
        typeof mastery[0].region === "string" && mastery[0].region ? mastery[0].region : "Unknown";
      const tiers = Array.isArray(record.tiers) ? record.tiers : [];
      kept.push({
        achievementId: record.id,
        name: record.name.trim(),
        requirement: typeof record.requirement === "string" ? record.requirement.trim() : "",
        region,
        points: mastery.length,
        tierCount: tiers.length > 0 ? tiers.length : null,
      });
    }
    if (kept.length === 0) throw new Error("No mastery achievements returned.");

    db.exec("BEGIN IMMEDIATE");
    try {
      if (state(db)?.attempted_at !== now) {
        db.exec("ROLLBACK");
        return null;
      }
      db.exec("DELETE FROM mastery_achievements");
      const add =
        db.prepare(`INSERT INTO mastery_achievements (achievement_id, name, requirement, region, points, tier_count)
        VALUES (?, ?, ?, ?, ?, ?)`);
      for (const row of kept) {
        add.run(
          row.achievementId,
          row.name,
          row.requirement,
          row.region,
          row.points,
          row.tierCount,
        );
      }
      db.prepare("UPDATE mastery_catalog_state SET imported_at = ?, failed = 0 WHERE id = 1").run(
        now,
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    return { achievements: kept.length };
  } catch (error) {
    db.prepare("UPDATE mastery_catalog_state SET failed = 1 WHERE id = 1 AND attempted_at = ?").run(
      now,
    );
    throw error;
  }
}

export function listMasteryRegions(db: DatabaseSync): string[] {
  const stored = (
    db.prepare("SELECT DISTINCT region FROM mastery_achievements ORDER BY region").all() as {
      region: string;
    }[]
  ).map((row) => row.region);
  const regions = new Set<string>(["Tyria", ...stored]);
  return [...regions].sort((a, b) => {
    const order = Object.keys(MASTERY_REGION_LABELS);
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia === -1 ? order.length : ia) - (ib === -1 ? order.length : ib) || a.localeCompare(b);
  });
}

export function listMasteryAchievements(db: DatabaseSync, region: string): MasteryAchievement[] {
  const rows = db
    .prepare(
      "SELECT achievement_id, name, requirement, region, points, tier_count FROM mastery_achievements WHERE region = ? ORDER BY name",
    )
    .all(region) as StoredRow[];
  return rows.map((row) => ({
    achievementId: row.achievement_id,
    name: row.name,
    requirement: row.requirement,
    region: row.region,
    points: row.points,
    tierCount: row.tier_count,
  }));
}

/**
 * Catalog for one region: API-sourced achievements, with the curated entries
 * (map, entrance, access, solution depth) merged in by achievement id. When the
 * API cache is empty the curated catalog alone is returned.
 */
export function masteryOpportunities(db: DatabaseSync, region: string): MasteryOpportunity[] {
  const curated = new Map(
    MASTERY_CATALOG.filter((entry) => entry.region === region).map((entry) => [
      entry.achievementId,
      entry,
    ]),
  );
  const stored = listMasteryAchievements(db, region);
  if (stored.length === 0) return [...curated.values()];
  const rows: MasteryOpportunity[] = [];
  for (const row of stored) {
    const depth = curated.get(row.achievementId);
    if (depth) {
      rows.push({
        ...depth,
        requirement: row.requirement || depth.requirement,
        points: row.points,
        tierCount: row.tierCount ?? depth.tierCount,
      });
      curated.delete(row.achievementId);
      continue;
    }
    rows.push({
      achievementId: row.achievementId,
      name: row.name,
      region: row.region,
      masteryPointId: null,
      points: row.points,
      requirement: row.requirement,
      tierCount: row.tierCount,
      map: "",
      waypointName: null,
      chatLink: null,
      access: "",
      activity: "other",
      party: "either",
      timing: "anytime",
      linkedBossId: null,
      wiki: wikiPageUrl(row.name) ?? "",
      entrance: "",
      solution: null,
      source: `https://api.guildwars2.com/v2/achievements?ids=${row.achievementId}`,
    });
  }
  return [...rows, ...curated.values()];
}
