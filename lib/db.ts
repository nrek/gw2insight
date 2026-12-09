import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { migrate } from "@/lib/profiles";

const globalForDb = globalThis as unknown as { __gw2Db?: DatabaseSync };

export function openDatabase(filename: string) {
  const db = new DatabaseSync(filename);
  db.exec("PRAGMA foreign_keys = ON;");
  if (filename !== ":memory:") {
    db.exec("PRAGMA journal_mode = WAL;");
  }
  migrate(db);
  return db;
}

export function databasePath() {
  return process.env.GW2_SQLITE_PATH || path.join(process.cwd(), "data", "gw2.sqlite");
}

export function getDb() {
  if (!globalForDb.__gw2Db) {
    const file = databasePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const db = openDatabase(file);
    globalForDb.__gw2Db = db;
  }
  migrate(globalForDb.__gw2Db);
  return globalForDb.__gw2Db;
}
