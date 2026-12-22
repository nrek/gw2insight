import { effectiveProfile } from "./simulation";
import { cookies } from "next/headers";
import { SIM_COOKIE, PROFILE_COOKIE, PROFILE_READY_COOKIE } from "@/lib/constants";
import { getDb } from "@/lib/db";
import { getPublicProfile, listProfiles, type ProfilePublic } from "@/lib/profiles";

export function listProfilesForSession(): ProfilePublic[] {
  return listProfiles(getDb());
}

export async function profileIsReady() {
  const jar = await cookies();
  return jar.get(PROFILE_READY_COOKIE)?.value === "1";
}

// The hosted layout enters a sole profile without setting selection cookies.
// Destructive actions must never default to the first of several profiles.
export function resolveDeletionProfileId(
  db: ReturnType<typeof getDb>,
  selectedId: string | undefined,
  ready: boolean,
) {
  const profiles = listProfiles(db);
  if (profiles.length === 1) return profiles[0].id;
  return ready ? profiles.find((profile) => profile.id === selectedId)?.id : undefined;
}

export async function getActiveProfile(): Promise<ProfilePublic | null> {
  const db = getDb();
  const jar = await cookies();
  const id = jar.get(PROFILE_COOKIE)?.value;
  const all = listProfiles(db);
  const owner = all.find((p) => p.id === id) ?? all[0] ?? null;
  return effectiveProfile(db, owner, jar.get(SIM_COOKIE)?.value);
}
export async function selectedProfileId() {
  const jar = await cookies();
  const db = getDb();
  const selected = resolveDeletionProfileId(
    db,
    jar.get(PROFILE_COOKIE)?.value,
    jar.get(PROFILE_READY_COOKIE)?.value === "1",
  );
  return selected
    ? effectiveProfile(db, getPublicProfile(db, selected), jar.get(SIM_COOKIE)?.value)?.id
    : undefined;
}
