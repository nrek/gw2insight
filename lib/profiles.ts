import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { ProfileError } from "@/lib/errors";
import { ensureBundledProgressionCatalog } from "@/lib/progression-catalog";
import { clearProfileSnapshots } from "@/lib/snapshots";

export type ProfilePublic = {
  id: string;
  name: string;
  hasApiKey: boolean;
  keyLast4: string | null;
  tokenName: string | null;
  permissions: string[];
  keyCheckedAt: string | null;
  createdAt: string;
};

export type ProfileRecord = ProfilePublic & {
  apiKey: string | null;
};

type ProfileRow = {
  id: string;
  name: string;
  api_key: string | null;
  token_name: string | null;
  permissions: string;
  key_checked_at: string | null;
  created_at: string;
};

export function migrate(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL COLLATE NOCASE UNIQUE,
      api_key TEXT,
      token_name TEXT,
      permissions TEXT NOT NULL DEFAULT '[]',
      key_checked_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS account_snapshots (
      profile_id TEXT NOT NULL,
      resource TEXT NOT NULL,
      payload TEXT,
      checked_at TEXT,
      succeeded_at TEXT,
      error TEXT,
      PRIMARY KEY (profile_id, resource),
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS catalog_items (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      icon TEXT,
      rarity TEXT,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS goals (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL,
      title TEXT NOT NULL,
      prompt TEXT NOT NULL,
      kind TEXT NOT NULL,
      discipline TEXT,
      target_rating INTEGER,
      current_rating INTEGER,
      is_active INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      facet_id TEXT,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS goal_steps (
      id TEXT PRIMARY KEY,
      goal_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      group_name TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (goal_id) REFERENCES goals(id) ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS goals_one_active ON goals(profile_id) WHERE is_active = 1;

    CREATE TABLE IF NOT EXISTS item_prices (
      id INTEGER PRIMARY KEY,
      buy INTEGER,
      sell INTEGER,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS character_selection (
      profile_id TEXT PRIMARY KEY,
      character_name TEXT NOT NULL,
      equipment_tab INTEGER,
      FOREIGN KEY (profile_id) REFERENCES profiles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS item_stats (
      id INTEGER PRIMARY KEY,
      attributes TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS skill_names (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS specialization_names (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      elite INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guild_marks (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tag TEXT NOT NULL,
      background_url TEXT,
      background_rgb TEXT,
      foreground_url TEXT,
      foreground_rgb TEXT,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS achievement_defs (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      bits TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS item_places (
      id INTEGER PRIMARY KEY,
      regions TEXT NOT NULL,
      gathered INTEGER NOT NULL,
      checked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recipe_records (
      id INTEGER PRIMARY KEY,
      type TEXT NOT NULL,
      output_id INTEGER NOT NULL,
      output_count INTEGER NOT NULL,
      ingredients TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recipe_inputs (
      item_id INTEGER PRIMARY KEY,
      recipe_ids TEXT NOT NULL,
      checked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hom_catalog (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      categories TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hom_focus (
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      character_name TEXT NOT NULL,
      payload TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (profile_id, character_name)
    );

    CREATE TABLE IF NOT EXISTS insight_goals (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      payload TEXT NOT NULL,
      pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS craft_evidence (
      kind TEXT NOT NULL,
      resource_id INTEGER NOT NULL,
      payload TEXT NOT NULL,
      checked_at TEXT NOT NULL,
      PRIMARY KEY (kind, resource_id)
    );

    CREATE TABLE IF NOT EXISTS discipline_goal_recipes (
      discipline TEXT NOT NULL,
      recipe_id INTEGER NOT NULL,
      search_name TEXT NOT NULL,
      min_rating INTEGER NOT NULL,
      payload TEXT NOT NULL,
      PRIMARY KEY (discipline, recipe_id)
    );

    CREATE INDEX IF NOT EXISTS discipline_goal_browse
      ON discipline_goal_recipes (discipline, min_rating, search_name, recipe_id);

    CREATE TABLE IF NOT EXISTS discipline_goal_catalog_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      attempted_at INTEGER NOT NULL,
      imported_at INTEGER,
      excluded INTEGER NOT NULL DEFAULT 0,
      failed INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS mastery_achievements (
      achievement_id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      requirement TEXT NOT NULL,
      region TEXT NOT NULL,
      points INTEGER NOT NULL,
      tier_count INTEGER
    );

    CREATE INDEX IF NOT EXISTS mastery_achievements_region
      ON mastery_achievements (region, name);

    CREATE TABLE IF NOT EXISTS mastery_catalog_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      attempted_at INTEGER NOT NULL,
      imported_at INTEGER,
      failed INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS craft_confirmations (
      goal_id TEXT NOT NULL REFERENCES insight_goals(id) ON DELETE CASCADE,
      revision TEXT NOT NULL,
      payload TEXT NOT NULL,
      confirmed_at TEXT NOT NULL,
      PRIMARY KEY (goal_id, revision)
    );

    CREATE TABLE IF NOT EXISTS craft_batches (
      goal_id TEXT NOT NULL REFERENCES insight_goals(id) ON DELETE CASCADE,
      revision TEXT NOT NULL,
      payload TEXT NOT NULL,
      issued_at TEXT NOT NULL,
      PRIMARY KEY (goal_id, revision)
    );

    CREATE TABLE IF NOT EXISTS activity_preferences (
      profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
      selected TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS today_dismissals (
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      action_id TEXT NOT NULL,
      dismissed_at TEXT NOT NULL,
      PRIMARY KEY (profile_id, action_id)
    );

    CREATE TABLE IF NOT EXISTS wishlist_goals (
      id TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
      reward_id TEXT NOT NULL,
      offer_id TEXT NOT NULL,
      desired_quantity INTEGER NOT NULL,
      tracked INTEGER NOT NULL DEFAULT 0,
      acquired INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS wishlist_goals_profile
      ON wishlist_goals (profile_id, acquired, updated_at DESC);

    CREATE TABLE IF NOT EXISTS progression_catalog_entries (
      family TEXT NOT NULL,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      payload TEXT NOT NULL,
      source TEXT NOT NULL,
      source_url TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      PRIMARY KEY (family, id)
    );

    CREATE INDEX IF NOT EXISTS progression_catalog_browse
      ON progression_catalog_entries (family, name, id);

    CREATE TABLE IF NOT EXISTS progression_catalog_state (
      family TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      source_url TEXT NOT NULL,
      revision TEXT NOT NULL,
      checked_at TEXT NOT NULL,
      refreshed_at TEXT NOT NULL,
      row_count INTEGER NOT NULL,
      error TEXT
    );
  `);
  db.exec(
    "CREATE TABLE IF NOT EXISTS mastery_tracks (id INTEGER PRIMARY KEY, region TEXT NOT NULL, costs TEXT NOT NULL)",
  );
  addColumn(db, "profiles", "simulation_owner", "TEXT REFERENCES profiles(id) ON DELETE CASCADE");
  addColumn(db, "achievement_defs", "requirement", "TEXT");
  addColumn(db, "catalog_items", "description", "TEXT");
  addColumn(db, "catalog_items", "item_type", "TEXT");
  addColumn(db, "catalog_items", "vendor_value", "INTEGER");
  addColumn(db, "catalog_items", "flags", "TEXT");
  addColumn(db, "goals", "facet_id", "TEXT");
  addColumn(db, "item_stats", "defense", "INTEGER");
  addColumn(db, "item_stats", "detail_type", "TEXT");
  addColumn(db, "hom_catalog", "id_list", "TEXT");
  addColumn(db, "craft_confirmations", "reconciled_at", "TEXT");
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS goals_one_facet ON goals(profile_id, facet_id) WHERE facet_id IS NOT NULL",
  );
  ensureBundledProgressionCatalog(db);
}

function addColumn(db: DatabaseSync, table: string, column: string, type: string) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
  if (columns.some((entry) => entry.name === column)) return;
  db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
}

export function normalizeName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!/^[\p{L}\p{N}][\p{L}\p{N} '._-]{0,39}$/u.test(name)) {
    throw new ProfileError(
      "Use a name up to 40 letters, numbers, spaces, apostrophes, periods, or hyphens.",
      400,
    );
  }
  return name;
}

export function normalizeApiKey(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const key = raw.trim();
  if (!key) return null;
  if (key.length > 256 || /[\r\n]/.test(key)) {
    throw new ProfileError("That API key does not look usable.", 400);
  }
  return key;
}

function parsePermissions(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function toRecord(row: ProfileRow): ProfileRecord {
  const apiKey = row.api_key;
  return {
    id: row.id,
    name: row.name,
    apiKey,
    hasApiKey: Boolean(apiKey),
    keyLast4: apiKey ? apiKey.slice(-4) : null,
    tokenName: row.token_name,
    permissions: parsePermissions(row.permissions),
    keyCheckedAt: row.key_checked_at,
    createdAt: row.created_at,
  };
}

export function toPublic(record: ProfileRecord): ProfilePublic {
  const { apiKey: _apiKey, ...pub } = record;
  return pub;
}

export function concealForeignProfile(profile: ProfilePublic): ProfilePublic {
  return {
    ...profile,
    hasApiKey: false,
    keyLast4: null,
    tokenName: null,
    permissions: [],
    keyCheckedAt: null,
  };
}

export function assertOwnsProfile(activeId: string | null | undefined, profileId: string) {
  if (!activeId || activeId !== profileId) {
    throw new ProfileError("This profile can only change its own API key.", 403);
  }
}

function rowById(db: DatabaseSync, id: string): ProfileRow | undefined {
  return db.prepare("SELECT * FROM profiles WHERE id = ?").get(id) as ProfileRow | undefined;
}

export function getProfile(db: DatabaseSync, id: string): ProfileRecord | null {
  const row = rowById(db, id);
  return row ? toRecord(row) : null;
}

export function getPublicProfile(db: DatabaseSync, id: string): ProfilePublic | null {
  const record = getProfile(db, id);
  return record ? toPublic(record) : null;
}

export function listProfiles(db: DatabaseSync): ProfilePublic[] {
  const rows = db
    .prepare(
      "SELECT * FROM profiles WHERE simulation_owner IS NULL ORDER BY created_at ASC, name COLLATE NOCASE ASC",
    )
    .all() as ProfileRow[];
  return rows.map((row) => toPublic(toRecord(row)));
}

export function createProfile(
  db: DatabaseSync,
  input: {
    name: string;
    apiKey?: string | null;
    tokenName?: string | null;
    permissions?: string[];
  },
): ProfileRecord {
  const name = normalizeName(input.name);
  const apiKey = normalizeApiKey(input.apiKey);
  const existing = db.prepare("SELECT id FROM profiles WHERE name = ? COLLATE NOCASE").get(name) as
    { id: string } | undefined;
  if (existing) {
    throw new ProfileError("A profile with that name already exists.", 409);
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  try {
    db.prepare(
      `INSERT INTO profiles (id, name, api_key, token_name, permissions, key_checked_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      name,
      apiKey,
      apiKey ? (input.tokenName ?? null) : null,
      JSON.stringify(apiKey ? (input.permissions ?? []) : []),
      apiKey ? now : null,
      now,
    );
  } catch (error) {
    if (String(error).includes("UNIQUE")) {
      throw new ProfileError("A profile with that name already exists.", 409);
    }
    throw error;
  }

  const created = getProfile(db, id);
  if (!created) throw new ProfileError("Could not save the profile.", 500);
  return created;
}

export function setProfileApiKey(
  db: DatabaseSync,
  id: string,
  input: { apiKey: string | null; tokenName: string | null; permissions: string[] },
): ProfileRecord {
  const existing = getProfile(db, id);
  if (!existing) throw new ProfileError("Profile not found.", 404);
  const apiKey = normalizeApiKey(input.apiKey);
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE profiles
     SET api_key = ?, token_name = ?, permissions = ?, key_checked_at = ?
     WHERE id = ?`,
  ).run(
    apiKey,
    apiKey ? input.tokenName : null,
    JSON.stringify(apiKey ? input.permissions : []),
    apiKey ? now : null,
    id,
  );
  clearProfileSnapshots(db, id);
  const updated = getProfile(db, id);
  if (!updated) throw new ProfileError("Profile not found.", 404);
  return updated;
}

export function deleteProfile(db: DatabaseSync, id: string): { nextId: string | null } {
  const rows = db
    .prepare("SELECT id FROM profiles WHERE simulation_owner IS NULL ORDER BY created_at ASC")
    .all() as {
    id: string;
  }[];
  if (!rows.some((row) => row.id === id)) {
    throw new ProfileError("Profile not found.", 404);
  }
  if (rows.length <= 1) {
    throw new ProfileError("Keep at least one profile.", 400);
  }
  db.prepare("DELETE FROM profiles WHERE id = ?").run(id);
  const next = rows.find((row) => row.id !== id);
  return { nextId: next?.id ?? null };
}
