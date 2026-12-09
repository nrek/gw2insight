import { cookies } from "next/headers";
import { PROFILE_COOKIE, PROFILE_READY_COOKIE } from "@/lib/constants";
import { getDb } from "@/lib/db";
import { getPublicProfile, listProfiles, type ProfilePublic } from "@/lib/profiles";

export function listProfilesForSession(): ProfilePublic[] {
  return listProfiles(getDb());
}

export async function profileIsReady() {
  const jar = await cookies();
  return jar.get(PROFILE_READY_COOKIE)?.value === "1";
}

export async function getActiveProfile(): Promise<ProfilePublic | null> {
  const db = getDb();
  const jar = await cookies();
  const id = jar.get(PROFILE_COOKIE)?.value;
  if (id) {
    const selected = getPublicProfile(db, id);
    if (selected) return selected;
  }
  const all = listProfiles(db);
  return all[0] ?? null;
}
