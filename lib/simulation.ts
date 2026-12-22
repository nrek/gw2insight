import type { DatabaseSync } from "node:sqlite";
import { SIM_PREFIX, SIM_CHARACTER } from "./constants";
import { readCharacterContext, type RosterEntry } from "./character-context";
import { getPublicProfile, type ProfilePublic } from "./profiles";

// Only the synced ArenaNet identity qualifies. Local profile labels are editable.
export function canSimulate(db: DatabaseSync, owner: string) {
  if (owner.startsWith(SIM_PREFIX)) return false;
  const row = db
    .prepare("SELECT payload FROM account_snapshots WHERE profile_id=? AND resource='account'")
    .get(owner);
  try {
    return JSON.parse(String(row?.payload))?.name?.toLowerCase() === "nrek.9126";
  } catch {
    return false;
  }
}
export function effectiveProfile(
  db: DatabaseSync,
  profile: ProfilePublic | null,
  selection?: string,
) {
  if (!profile || selection !== profile.id || !canSimulate(db, profile.id)) return profile;
  const sim = getPublicProfile(db, SIM_PREFIX + profile.id);
  return sim ? { ...sim, name: profile.name } : profile;
}

// Keep the extra choice out of crafting, roster and ownership calculations.
export function pickerRoster(db: DatabaseSync, id: string, roster: RosterEntry[]) {
  const simulated = id.startsWith(SIM_PREFIX);
  const owner = simulated ? id.slice(SIM_PREFIX.length) : id;
  if (!canSimulate(db, owner)) return roster;
  const real = simulated ? readCharacterContext(db, owner).roster : roster;
  return [...real, { name: SIM_CHARACTER, profession: "Guardian", level: 80 }];
}
