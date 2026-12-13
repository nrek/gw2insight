import type { DatabaseSync } from "node:sqlite";
import bundledCatalog from "@/lib/generated/progression-catalog.json";

export type ProgressionCatalogFamily =
  "mounts" | "collections" | "fractal-tiers" | "fractal-scales";

export type ProgressionCatalogEntry<T = Record<string, unknown>> = {
  id: string;
  name: string;
  payload: T;
  source: string;
  sourceUrl: string;
  fetchedAt: string;
};

export type ProgressionCatalogState = {
  family: ProgressionCatalogFamily;
  source: string;
  sourceUrl: string;
  revision: string;
  checkedAt: string;
  refreshedAt: string;
  rowCount: number;
  error: string | null;
};

type BundledFamily = {
  source: string;
  sourceUrl: string;
  revision: string;
  entries: Array<{ id: string; name: string; payload: Record<string, unknown> }>;
};

type BundledProgressionCatalog = {
  schemaVersion: number;
  refreshedAt: string;
  families: Record<ProgressionCatalogFamily, BundledFamily>;
};

const bundle = bundledCatalog as BundledProgressionCatalog;

export function ensureBundledProgressionCatalog(db: DatabaseSync) {
  for (const family of Object.keys(bundle.families) as ProgressionCatalogFamily[]) {
    const current = db
      .prepare("SELECT refreshed_at FROM progression_catalog_state WHERE family = ?")
      .get(family) as { refreshed_at: string } | undefined;
    if (current && Date.parse(current.refreshed_at) >= Date.parse(bundle.refreshedAt)) continue;
    const definition = bundle.families[family];
    replaceProgressionFamily(db, {
      family,
      source: definition.source,
      sourceUrl: definition.sourceUrl,
      revision: definition.revision,
      checkedAt: bundle.refreshedAt,
      refreshedAt: bundle.refreshedAt,
      entries: definition.entries,
    });
  }
}

export function replaceProgressionFamily(
  db: DatabaseSync,
  input: {
    family: ProgressionCatalogFamily;
    source: string;
    sourceUrl: string;
    revision: string;
    checkedAt: string;
    refreshedAt: string;
    entries: Array<{ id: string; name: string; payload: Record<string, unknown> }>;
    error?: string | null;
  },
) {
  const write = db.prepare(
    `INSERT INTO progression_catalog_entries
      (family, id, name, payload, source, source_url, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM progression_catalog_entries WHERE family = ?").run(input.family);
    for (const entry of input.entries) {
      write.run(
        input.family,
        entry.id,
        entry.name,
        JSON.stringify(entry.payload),
        input.source,
        input.sourceUrl,
        input.refreshedAt,
      );
    }
    db.prepare(
      `INSERT INTO progression_catalog_state
        (family, source, source_url, revision, checked_at, refreshed_at, row_count, error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(family) DO UPDATE SET
         source = excluded.source,
         source_url = excluded.source_url,
         revision = excluded.revision,
         checked_at = excluded.checked_at,
         refreshed_at = excluded.refreshed_at,
         row_count = excluded.row_count,
         error = excluded.error`,
    ).run(
      input.family,
      input.source,
      input.sourceUrl,
      input.revision,
      input.checkedAt,
      input.refreshedAt,
      input.entries.length,
      input.error ?? null,
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function readProgressionFamily<T = Record<string, unknown>>(
  db: DatabaseSync,
  family: ProgressionCatalogFamily,
): ProgressionCatalogEntry<T>[] {
  const rows = db
    .prepare(
      `SELECT id, name, payload, source, source_url, fetched_at
       FROM progression_catalog_entries
       WHERE family = ?
       ORDER BY name COLLATE NOCASE, id`,
    )
    .all(family) as Array<{
    id: string;
    name: string;
    payload: string;
    source: string;
    source_url: string;
    fetched_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    payload: JSON.parse(row.payload) as T,
    source: row.source,
    sourceUrl: row.source_url,
    fetchedAt: row.fetched_at,
  }));
}

export function progressionCatalogStates(db: DatabaseSync): ProgressionCatalogState[] {
  const rows = db
    .prepare(
      `SELECT family, source, source_url, revision, checked_at, refreshed_at, row_count, error
       FROM progression_catalog_state
       ORDER BY family`,
    )
    .all() as Array<{
    family: ProgressionCatalogFamily;
    source: string;
    source_url: string;
    revision: string;
    checked_at: string;
    refreshed_at: string;
    row_count: number;
    error: string | null;
  }>;
  return rows.map((row) => ({
    family: row.family,
    source: row.source,
    sourceUrl: row.source_url,
    revision: row.revision,
    checkedAt: row.checked_at,
    refreshedAt: row.refreshed_at,
    rowCount: row.row_count,
    error: row.error,
  }));
}
