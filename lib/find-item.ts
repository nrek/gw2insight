import type { DatabaseSync } from "node:sqlite";
import { snapshotMap, type SnapshotRow } from "@/lib/snapshots";

export type FindItemCatalogResult = {
  id: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  itemType: string | null;
};

export type ItemLocation = {
  key: string;
  label: string;
  quantity: number | null;
  state: "confirmed" | "partial" | "unavailable";
  succeededAt: string | null;
  error: string | null;
};

const PERSONAL_RESOURCES = ["characters", "bank", "materials", "shared"] as const;

export function searchCatalog(db: DatabaseSync, rawQuery: string, limit = 40) {
  const query = rawQuery.trim().replace(/\s+/g, " ");
  if (!query) return [];
  const safeLimit = Number.isSafeInteger(limit) ? Math.min(100, Math.max(1, limit)) : 40;
  const escaped = query.replace(/[\\%_]/g, (value) => `\\${value}`);
  return db
    .prepare(
      `SELECT id, name, icon, rarity, item_type
       FROM catalog_items
       WHERE name LIKE ? ESCAPE '\\' COLLATE NOCASE
       ORDER BY CASE WHEN name = ? COLLATE NOCASE THEN 0 ELSE 1 END, name COLLATE NOCASE, id
       LIMIT ?`,
    )
    .all(`%${escaped}%`, query, safeLimit)
    .map((row) => {
      const item = row as {
        id: number;
        name: string;
        icon: string | null;
        rarity: string | null;
        item_type: string | null;
      };
      return {
        id: Number(item.id),
        name: item.name,
        icon: item.icon,
        rarity: item.rarity,
        itemType: item.item_type,
      } satisfies FindItemCatalogResult;
    });
}

export function locateItem(rows: SnapshotRow[], itemId: number): ItemLocation[] {
  const snapshots = snapshotMap(rows);
  const found: ItemLocation[] = [];
  const characters = snapshots.get("characters");
  if (!characters?.payload) {
    found.push(unavailable("characters", "Character bags and equipment", characters));
  } else if (Array.isArray(characters.payload)) {
    for (const character of characters.payload) {
      if (!character || typeof character !== "object") continue;
      const record = character as { name?: unknown; bags?: unknown; equipment?: unknown };
      const name =
        typeof record.name === "string" && record.name.trim() ? record.name : "Character";
      const bagCount = countCharacterBags(record.bags, itemId);
      if (bagCount > 0)
        found.push(confirmed(`bags:${name}`, `${name} · Bags`, bagCount, characters));
      const equippedCount = countSlots(record.equipment, itemId);
      if (equippedCount > 0)
        found.push(confirmed(`equipment:${name}`, `${name} · Equipped`, equippedCount, characters));
    }
  }

  for (const resource of ["bank", "materials", "shared"] as const) {
    const row = snapshots.get(resource);
    const label =
      resource === "bank"
        ? "Account Bank"
        : resource === "materials"
          ? "Material Storage"
          : "Shared Inventory";
    if (!row?.payload) {
      found.push(unavailable(resource, label, row));
      continue;
    }
    const quantity = countSlots(row.payload, itemId);
    if (quantity > 0) found.push(confirmed(resource, label, quantity, row));
  }

  return found;
}

export function personalCoverage(rows: SnapshotRow[]) {
  const snapshots = snapshotMap(rows);
  const unavailable = PERSONAL_RESOURCES.filter((resource) => !snapshots.get(resource)?.payload);
  const errors = PERSONAL_RESOURCES.flatMap((resource) => {
    const error = snapshots.get(resource)?.error;
    return error ? [`${resource}: ${error}`] : [];
  });
  return { complete: unavailable.length === 0, unavailable, errors };
}

function confirmed(key: string, label: string, quantity: number, row: SnapshotRow): ItemLocation {
  return {
    key,
    label,
    quantity,
    state: row.error ? "partial" : "confirmed",
    succeededAt: row.succeededAt,
    error: row.error,
  };
}

function unavailable(key: string, label: string, row: SnapshotRow | undefined): ItemLocation {
  return {
    key,
    label,
    quantity: null,
    state: "unavailable",
    succeededAt: row?.succeededAt ?? null,
    error: row?.error ?? null,
  };
}

function countCharacterBags(raw: unknown, itemId: number) {
  if (!Array.isArray(raw)) return 0;
  let count = 0;
  for (const bag of raw) {
    if (!bag || typeof bag !== "object") continue;
    count += countSlots((bag as { inventory?: unknown }).inventory, itemId);
  }
  return count;
}

function countSlots(raw: unknown, itemId: number) {
  if (!Array.isArray(raw)) return 0;
  let count = 0;
  for (const slot of raw) {
    if (!slot || typeof slot !== "object") continue;
    const row = slot as { id?: unknown; count?: unknown };
    if (row.id !== itemId) continue;
    count += typeof row.count === "number" && row.count > 0 ? row.count : 1;
  }
  return count;
}
