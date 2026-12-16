import type { DatabaseSync } from "node:sqlite";
import {
  readAccountName,
  readCharacters,
  summarizeHoldings,
  type HoldingRow,
} from "@/lib/holdings";
import { loadCatalog, snapshotMap, type SnapshotRow } from "@/lib/snapshots";
import { freshnessFor } from "@/lib/sync";
import {
  completedCount,
  incompleteObjectives,
  vaultSnapshotCurrent,
  type VaultObjective,
} from "@/lib/vault";

export function profileFreshness(db: DatabaseSync, profileId: string) {
  const freshness = freshnessFor(db, profileId);
  return {
    succeededAt: freshness.succeededAt,
    problems: freshness.problems,
    rows: freshness.rows,
  };
}

export function accountView(rows: SnapshotRow[]) {
  const account = snapshotMap(rows).get("account");
  return {
    name: account?.payload ? readAccountName(account.payload) : null,
    error: account?.error ?? null,
    hasPayload: Boolean(account?.payload),
  };
}

export function characterView(rows: SnapshotRow[]) {
  const characters = snapshotMap(rows).get("characters");
  return {
    characters: characters?.payload ? readCharacters(characters.payload) : [],
    error: characters?.error ?? null,
    hasPayload: Boolean(characters?.payload),
  };
}

export function inventoryView(db: DatabaseSync, rows: SnapshotRow[], query: string) {
  const snapshots = snapshotMap(rows);
  const payload = (resource: "characters" | "bank" | "materials" | "shared") => {
    const row = snapshots.get(resource);
    return row?.payload ?? null;
  };
  const holdings = summarizeHoldings({
    characters: payload("characters"),
    bank: payload("bank"),
    materials: payload("materials"),
    shared: payload("shared"),
  });
  const catalog = loadCatalog(
    db,
    holdings.map((row) => row.id),
  );
  const needle = query.trim().toLowerCase();
  const items = holdings
    .map((row) => {
      const known = catalog.get(row.id);
      return {
        ...row,
        name: known?.name ?? `Item ${row.id}`,
        icon: known?.icon ?? null,
        rarity: known?.rarity ?? null,
        description: known?.description ?? null,
        itemType: known?.itemType ?? null,
        vendorValue: known?.vendorValue ?? null,
        flags: known?.flags ?? [],
      };
    })
    .filter((row) => (needle ? row.name.toLowerCase().includes(needle) : true))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);

  const unavailable = (["characters", "bank", "materials", "shared"] as const).filter(
    (resource) => {
      const row = snapshots.get(resource);
      return !row?.payload;
    },
  );

  return {
    items,
    unavailable,
    errors: (["characters", "bank", "materials", "shared"] as const)
      .map((resource) => snapshots.get(resource))
      .filter((row): row is SnapshotRow => Boolean(row?.error))
      .map((row) => row.error as string),
  };
}

export function vaultView(rows: SnapshotRow[], now = new Date()) {
  const snapshots = snapshotMap(rows);
  return {
    daily: vaultLane(snapshots.get("vault_daily"), "daily", now),
    weekly: vaultLane(snapshots.get("vault_weekly"), "weekly", now),
  };
}

function vaultLane(
  row: SnapshotRow | undefined,
  period: "daily" | "weekly",
  now: Date,
): {
  observed?: number;
  status: "ready" | "missing" | "expired" | "error";
  error: string | null;
  objectives: VaultObjective[];
  completed: number | null;
} {
  if (
    row &&
    !vaultSnapshotCurrent(period, row.succeededAt, now) &&
    (row.payload || row.succeededAt)
  ) {
    return { status: "expired", error: null, objectives: [], completed: null };
  }
  if (!row || (!row.payload && !row.error))
    return { status: "missing", error: null, objectives: [], completed: null };
  if (!row.payload) return { status: "error", error: row.error, objectives: [], completed: null };
  const objectives = incompleteObjectives(row.payload);
  if (!objectives) {
    return {
      status: "error",
      error: row.error ?? "Wizard's Vault response was unreadable.",
      objectives: [],
      completed: null,
    };
  }
  return {
    status: "ready",
    observed: Date.parse(row.succeededAt ?? "") || 0,
    error: row.error,
    objectives,
    completed: completedCount(row.payload),
  };
}

export function locationCount(value: number | null) {
  return value === null ? "—" : String(value);
}

export type InventoryItem = HoldingRow & {
  name: string;
  icon: string | null;
  rarity: string | null;
  description: string | null;
  itemType: string | null;
  vendorValue: number | null;
  flags: string[];
};
