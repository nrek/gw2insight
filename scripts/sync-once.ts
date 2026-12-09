import { getDb } from "../lib/db";
import { readAccountName, readCharacters } from "../lib/holdings";
import { getProfile } from "../lib/profiles";
import { readSnapshots } from "../lib/snapshots";
import { syncProfile } from "../lib/sync";

async function main() {
  const db = getDb();
  const rows = db
    .prepare("SELECT id, name FROM profiles WHERE api_key IS NOT NULL AND api_key != ''")
    .all() as Array<{ id: string; name: string }>;

  if (rows.length === 0) {
    console.log("No profile has an API key.");
  } else {
    for (const row of rows) {
      const profile = getProfile(db, row.id);
      if (!profile?.apiKey) continue;
      console.log(`Syncing ${profile.name}`);
      const report = await syncProfile(db, profile);
      const snapshots = readSnapshots(db, profile.id);
      const account = snapshots.find((item) => item.resource === "account");
      const characters = snapshots.find((item) => item.resource === "characters");
      const name = account?.payload ? readAccountName(account.payload) : null;
      const count = characters?.payload ? readCharacters(characters.payload).length : 0;
      console.log(`${profile.name}: account=${name ?? "unavailable"} characters=${count}`);
      for (const problem of report.problems) console.log(`- ${problem}`);
    }
  }

  db.close();
}

main();
