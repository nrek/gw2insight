import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export type InsightGoalRow = {
  id: string;
  profileId: string;
  kind: string;
  title: string;
  payload: unknown;
  pinned: boolean;
  updatedAt: string;
};

export function listInsightGoals(db: DatabaseSync, profileId: string): InsightGoalRow[] {
  const rows = db
    .prepare(
      `SELECT id, profile_id, kind, title, payload, pinned, updated_at
       FROM insight_goals WHERE profile_id = ? ORDER BY pinned DESC, updated_at DESC`,
    )
    .all(profileId) as Array<{
    id: string;
    profile_id: string;
    kind: string;
    title: string;
    payload: string;
    pinned: number;
    updated_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    profileId: row.profile_id,
    kind: row.kind,
    title: row.title,
    payload: parsePayload(row.payload),
    pinned: row.pinned === 1,
    updatedAt: row.updated_at,
  }));
}

export function saveInsightGoal(
  db: DatabaseSync,
  profileId: string,
  input: { kind: string; title: string; payload: unknown; pinned?: boolean; id?: string },
) {
  const now = new Date().toISOString();
  const id = input.id ?? randomUUID();
  db.prepare(
    `INSERT INTO insight_goals (id, profile_id, kind, title, payload, pinned, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title = excluded.title,
       payload = excluded.payload,
       pinned = excluded.pinned,
       updated_at = excluded.updated_at
     WHERE insight_goals.profile_id = excluded.profile_id`,
  ).run(
    id,
    profileId,
    input.kind,
    input.title,
    JSON.stringify(input.payload),
    input.pinned ? 1 : 0,
    now,
    now,
  );
  return id;
}

export function setInsightPinned(db: DatabaseSync, profileId: string, id: string, pinned: boolean) {
  db.prepare(
    "UPDATE insight_goals SET pinned = ?, updated_at = ? WHERE id = ? AND profile_id = ?",
  ).run(pinned ? 1 : 0, new Date().toISOString(), id, profileId);
}

export function getInsightGoal(db: DatabaseSync, profileId: string, id: string) {
  return listInsightGoals(db, profileId).find((goal) => goal.id === id) ?? null;
}

export function deleteInsightGoal(db: DatabaseSync, profileId: string, id: string) {
  return db.prepare("DELETE FROM insight_goals WHERE id = ? AND profile_id = ?").run(id, profileId);
}

function parsePayload(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}
