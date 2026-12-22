import { SIM_PREFIX } from "./constants";
import type { DatabaseSync } from "node:sqlite";

export type Track = { id: number; region: string; costs: number[] };
export function cacheTracks(db: DatabaseSync, data: unknown) {
  if (!Array.isArray(data)) return;
  const save = db.prepare("INSERT OR REPLACE INTO mastery_tracks(id,region,costs) VALUES(?,?,?)");
  for (const row of data) {
    if (
      !Number.isInteger(row?.id) ||
      typeof row.region !== "string" ||
      !Array.isArray(row.levels) ||
      !row.levels.length
    )
      continue;
    const costs = row.levels.map((l: { point_cost?: number }) => l?.point_cost);
    if (costs.every((v: number) => Number.isInteger(v) && v >= 0))
      save.run(row.id, row.region, JSON.stringify(costs));
  }
}
export function readTracks(db: DatabaseSync, profileId?: string): Track[] {
  const tracks = db
    .prepare("SELECT * FROM mastery_tracks")
    .all()
    .map((r) => ({
      id: Number(r.id),
      region: String(r.region),
      costs: JSON.parse(String(r.costs)),
    }));
  if (!profileId?.startsWith(SIM_PREFIX) || tracks.length >= 40) return tracks;
  // A new installation may not have downloaded the public tier catalog yet.
  const regions = ["Tyria", "Maguuma", "Desert", "Tundra", "Jade", "Sky", "Janthir"];
  return Array.from({ length: 49 }, (_, i) => ({
    id: -(i + 1),
    region: regions[i % regions.length],
    costs: [1, 2, 3, 4, 5],
  }));
}
// The API may omit locked tracks. Only compare tracks the account actually reports.
export function masteryNeeds(
  tracks: Track[],
  trained: Record<string, unknown>[],
  totals: Record<string, unknown>[],
) {
  const costs = new Map<string, number>();
  if (!trained.length) return null;
  for (const row of trained) {
    const track = tracks.find((t) => t.id === row.id);
    if (
      !track ||
      typeof row.level !== "number" ||
      !Number.isInteger(row.level) ||
      row.level < 0 ||
      row.level > track.costs.length
    )
      return null;
    const remaining = track.costs.slice(row.level).reduce((a, b) => a + b, 0);
    if (remaining) costs.set(track.region, (costs.get(track.region) ?? 0) + remaining);
  }
  const deficits = new Map<string, number>();
  for (const [region, cost] of costs) {
    const total = totals.find((t) => t.region === region);
    if (
      typeof total?.earned !== "number" ||
      typeof total.spent !== "number" ||
      total.earned < total.spent
    )
      return null;
    if (cost > total.earned - total.spent) deficits.set(region, cost - total.earned + total.spent);
  }
  return { complete: !costs.size, deficits };
}
