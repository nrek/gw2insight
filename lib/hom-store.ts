import { hallSnapshot } from "./hall-guide";
import type { DatabaseSync } from "node:sqlite";
import { parseAchievementDef, parseAchievementProgress } from "@/lib/collections";
import { readCharacterContext } from "@/lib/character-context";
import type { Gw2Result } from "@/lib/gw2";
import {
  buildHallFocus,
  hallCategories,
  parseArmory,
  parseMiniCount,
  type HallCategory,
  type HallFocus,
} from "@/lib/hom";
import { readSnapshots } from "@/lib/snapshots";

export async function refreshHallCatalog(
  db: DatabaseSync,
  apiKey: string,
  fetchGw2: (apiKey: string, path: string) => Promise<Gw2Result>,
  now = Date.now(),
) {
  const last = db.prepare("SELECT fetched_at, categories FROM hom_catalog WHERE id = 1").get() as
    { fetched_at: string; categories: string } | undefined;
  if (
    last &&
    now - Date.parse(last.fetched_at) < 86400000 &&
    hallCategories(JSON.parse(last.categories)).some((c) => c.id === 500)
  )
    return;
  // Membership and objectives can change without a new category being created.
  const group = await fetchGw2(
    apiKey,
    "/v2/achievements/groups/A36040F2-3C38-4378-A065-E7D3C96D5194",
  );
  const members = group.ok ? (group.data as { categories?: unknown } | null)?.categories : null;
  const ids =
    Array.isArray(members) && members.length && members.every(Number.isSafeInteger)
      ? members
      : hallSnapshot.map((c) => c.id);
  const result = await fetchGw2(apiKey, "/v2/achievements/categories?ids=" + ids.join(","));
  if (!result.ok) return;
  const categories = hallCategories(result.data, ids);
  if (!ids.every((id) => categories.some((c) => c.id === id && c.achievements.length))) return;
  const idList = JSON.stringify(ids);
  db.prepare(
    `INSERT INTO hom_catalog (id, categories, fetched_at, id_list) VALUES (1, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET categories = excluded.categories, fetched_at = excluded.fetched_at, id_list = excluded.id_list`,
  ).run(JSON.stringify(categories), new Date(now).toISOString(), idList);
  await cacheHallNames(db, categories, apiKey, fetchGw2);
}

export function saveHallFocus(
  db: DatabaseSync,
  profileId: string,
  now = new Date().toISOString(),
): HallFocus {
  const focus = computeHallFocus(db, profileId);
  const characterName = focus.characterName ?? "";
  db.prepare(
    `INSERT INTO hom_focus (profile_id, character_name, payload, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(profile_id, character_name) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
  ).run(profileId, characterName, JSON.stringify(focus), now);
  return focus;
}

export function computeHallFocus(db: DatabaseSync, profileId: string): HallFocus {
  const context = readCharacterContext(db, profileId);
  const snapshots = new Map(readSnapshots(db, profileId).map((row) => [row.resource, row]));
  const achievements = snapshots.get("achievements");
  const armory = snapshots.get("legendaryarmory");
  const minis = snapshots.get("minis");
  const catalog = db.prepare("SELECT categories FROM hom_catalog WHERE id = 1").get() as
    { categories: string } | undefined;
  const cached = catalog ? hallCategories(JSON.parse(catalog.categories) as unknown) : [];
  const categories = cached.some((c) => c.id === 500) ? cached : hallSnapshot;
  const ids = [...new Set(categories.flatMap((category) => category.achievements))];
  const names = achievementNames(db, ids);
  const armoryRows = armory?.payload != null && !armory.error ? parseArmory(armory.payload) : null;
  const ownedIds = (armoryRows ?? []).filter((row) => row.count > 0).map((row) => row.id);
  return buildHallFocus({
    characterName: context.characterName,
    level: context.level,
    categories: categories as HallCategory[],
    progress:
      achievements?.payload != null && !achievements.error
        ? parseAchievementProgress(achievements.payload)
        : null,
    armory: armoryRows,
    itemTypes: itemTypes(db, ownedIds),
    miniCount: minis?.payload != null && !minis.error ? parseMiniCount(minis.payload) : null,
    names,
  });
}

async function cacheHallNames(
  db: DatabaseSync,
  categories: HallCategory[],
  apiKey: string,
  fetchGw2: (apiKey: string, path: string) => Promise<Gw2Result>,
) {
  const ids = [...new Set(categories.flatMap((category) => category.achievements))];
  if (ids.length === 0) return;
  const known = new Set(
    (
      db
        .prepare(`SELECT id FROM achievement_defs WHERE id IN (${ids.map(() => "?").join(",")})`)
        .all(...ids) as { id: number }[]
    ).map((row) => row.id),
  );
  const missing = ids.filter((id) => !known.has(id));
  if (missing.length === 0) return;
  const result = await fetchGw2(apiKey, `/v2/achievements?ids=${missing.join(",")}`);
  if (!result.ok || !Array.isArray(result.data)) return;
  const insert = db.prepare(
    `INSERT INTO achievement_defs (id, name, bits) VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, bits = excluded.bits`,
  );
  for (const entry of result.data) {
    const row = parseAchievementDef(entry);
    if (row) insert.run(row.id, row.name, JSON.stringify(row.bits));
  }
}

function achievementNames(db: DatabaseSync, ids: number[]) {
  const names = new Map<number, string>();
  if (ids.length === 0) return names;
  const rows = db
    .prepare(`SELECT id, name FROM achievement_defs WHERE id IN (${ids.map(() => "?").join(",")})`)
    .all(...ids) as { id: number; name: string }[];
  for (const row of rows) names.set(row.id, row.name);
  return names;
}

function itemTypes(db: DatabaseSync, ids: number[]) {
  const types = new Map<number, string>();
  if (ids.length === 0) return types;
  const rows = db
    .prepare(
      `SELECT id, item_type FROM catalog_items WHERE id IN (${ids.map(() => "?").join(",")})`,
    )
    .all(...ids) as { id: number; item_type: string | null }[];
  for (const row of rows) {
    if (row.item_type) types.set(row.id, row.item_type);
  }
  return types;
}
