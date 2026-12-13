import type { DatabaseSync } from "node:sqlite";
import { vaultSnapshotCurrent } from "@/lib/vault";

export type SnapshotResource =
  | "account"
  | "characters"
  | "bank"
  | "materials"
  | "shared"
  | "vault_daily"
  | "vault_weekly"
  | "achievements"
  | "worldbosses"
  | "legendaryarmory"
  | "minis"
  | "wallet"
  | "recipes"
  | "craft_characters"
  | "mount_types"
  | "account_masteries"
  | "mastery_points"
  | "raid_events"
  | "dungeon_paths"
  | "pvp_stats"
  | "pvp_standings";

export type SnapshotRow = {
  resource: SnapshotResource;
  payload: unknown | null;
  checkedAt: string | null;
  succeededAt: string | null;
  error: string | null;
};

type SnapshotSqlRow = {
  resource: SnapshotResource;
  payload: string | null;
  checked_at: string | null;
  succeeded_at: string | null;
  error: string | null;
};

export function clearProfileSnapshots(db: DatabaseSync, profileId: string) {
  db.prepare("DELETE FROM account_snapshots WHERE profile_id = ?").run(profileId);
}

export function saveSnapshot(
  db: DatabaseSync,
  profileId: string,
  resource: SnapshotResource,
  outcome: { ok: true; payload: unknown } | { ok: false; error: string },
  now = new Date().toISOString(),
) {
  const prior = db
    .prepare("SELECT checked_at FROM account_snapshots WHERE profile_id = ? AND resource = ?")
    .get(profileId, resource) as { checked_at: string | null } | undefined;
  if (prior?.checked_at && prior.checked_at > now) return;

  if (outcome.ok) {
    db.prepare(
      `INSERT INTO account_snapshots (profile_id, resource, payload, checked_at, succeeded_at, error)
       VALUES (?, ?, ?, ?, ?, NULL)
       ON CONFLICT(profile_id, resource) DO UPDATE SET
         payload = excluded.payload,
         checked_at = excluded.checked_at,
         succeeded_at = excluded.succeeded_at,
         error = NULL`,
    ).run(profileId, resource, JSON.stringify(outcome.payload), now, now);
    return;
  }

  db.prepare(
    `INSERT INTO account_snapshots (profile_id, resource, payload, checked_at, succeeded_at, error)
     VALUES (?, ?, NULL, ?, NULL, ?)
     ON CONFLICT(profile_id, resource) DO UPDATE SET
       checked_at = excluded.checked_at,
       error = excluded.error`,
  ).run(profileId, resource, now, outcome.error);
}

export function readSnapshots(
  db: DatabaseSync,
  profileId: string,
  now = new Date(),
): SnapshotRow[] {
  rolloverVault(db, profileId, now);
  const rows = db
    .prepare(
      `SELECT resource, payload, checked_at, succeeded_at, error
       FROM account_snapshots
       WHERE profile_id = ?
       ORDER BY resource ASC`,
    )
    .all(profileId) as SnapshotSqlRow[];

  return rows.map((row) => ({
    resource: row.resource,
    payload: parsePayload(row.payload),
    checkedAt: row.checked_at,
    succeededAt: row.succeeded_at,
    error: row.error,
  }));
}

export function snapshotMap(rows: SnapshotRow[]) {
  return new Map(rows.map((row) => [row.resource, row]));
}

function rolloverVault(db: DatabaseSync, profileId: string, now: Date) {
  const rows = db
    .prepare(
      `SELECT resource, payload, succeeded_at
       FROM account_snapshots
       WHERE profile_id = ? AND resource IN ('vault_daily', 'vault_weekly')`,
    )
    .all(profileId) as Array<{
    resource: "vault_daily" | "vault_weekly";
    payload: string | null;
    succeeded_at: string | null;
  }>;
  const clear = db.prepare(
    `UPDATE account_snapshots
     SET payload = NULL, error = NULL
     WHERE profile_id = ? AND resource = ?`,
  );
  for (const row of rows) {
    if (!row.payload) continue;
    const period = row.resource === "vault_daily" ? "daily" : "weekly";
    if (vaultSnapshotCurrent(period, row.succeeded_at, now)) continue;
    clear.run(profileId, row.resource);
  }
}

function parsePayload(raw: string | null): unknown | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

export type CatalogItem = {
  id: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  description?: string | null;
  itemType?: string | null;
  vendorValue?: number | null;
  flags?: string[] | null;
};

export function knownCatalogIds(db: DatabaseSync, ids: number[]) {
  const known = new Set<number>();
  const lookup = db.prepare("SELECT id FROM catalog_items WHERE id = ?");
  for (const id of ids) {
    if (lookup.get(id)) known.add(id);
  }
  return known;
}

export function saveCatalogItems(
  db: DatabaseSync,
  items: CatalogItem[],
  now = new Date().toISOString(),
) {
  const insert = db.prepare(
    `INSERT INTO catalog_items (
       id, name, icon, rarity, description, item_type, vendor_value, flags, fetched_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       icon = excluded.icon,
       rarity = excluded.rarity,
       description = excluded.description,
       item_type = excluded.item_type,
       vendor_value = excluded.vendor_value,
       flags = excluded.flags,
       fetched_at = excluded.fetched_at`,
  );
  for (const item of items) {
    insert.run(
      item.id,
      item.name,
      item.icon,
      item.rarity,
      item.description ?? null,
      item.itemType ?? null,
      item.vendorValue ?? null,
      item.flags ? JSON.stringify(item.flags) : null,
      now,
    );
  }
}

export function catalogIdsMissingValue(db: DatabaseSync, ids: number[]) {
  const missing = new Set<number>();
  const lookup = db.prepare("SELECT vendor_value FROM catalog_items WHERE id = ?");
  for (const id of ids) {
    const row = lookup.get(id) as { vendor_value: number | null } | undefined;
    if (!row || row.vendor_value === null) missing.add(id);
  }
  return missing;
}

export function loadCatalog(db: DatabaseSync, ids: number[]) {
  const found = new Map<number, CatalogItem>();
  const lookup = db.prepare(
    "SELECT id, name, icon, rarity, description, item_type, vendor_value, flags FROM catalog_items WHERE id = ?",
  );
  for (const id of ids) {
    const row = lookup.get(id) as
      | {
          id: number;
          name: string;
          icon: string | null;
          rarity: string | null;
          description: string | null;
          item_type: string | null;
          vendor_value: number | null;
          flags: string | null;
        }
      | undefined;
    if (!row) continue;
    found.set(id, {
      id: row.id,
      name: row.name,
      icon: row.icon,
      rarity: row.rarity,
      description: row.description,
      itemType: row.item_type,
      vendorValue: row.vendor_value,
      flags: parseFlags(row.flags),
    });
  }
  return found;
}

function parseFlags(raw: string | null) {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((flag): flag is string => typeof flag === "string")
      : [];
  } catch {
    return [];
  }
}
