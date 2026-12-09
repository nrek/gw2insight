import fs from "node:fs";
import path from "node:path";
import { openDatabase } from "../lib/db";
import { listProfiles } from "../lib/profiles";

// Ensures the SQLite database exists with the current schema.
// Profiles are created in the app: open the profile chooser and add one.
const dir = path.join(process.cwd(), "data");
fs.mkdirSync(dir, { recursive: true });
const db = openDatabase(path.join(dir, "gw2.sqlite"));
const profiles = listProfiles(db);
if (profiles.length === 0) {
  console.log("Database ready. No profiles yet - create one from the app's profile chooser.");
} else {
  for (const profile of profiles) {
    console.log(`- ${profile.name} key=${profile.hasApiKey ? "set" : "empty"}`);
  }
}
db.close();
