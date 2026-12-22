import { SIM_PREFIX } from "@/lib/constants";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ProfileError } from "@/lib/errors";
import { jsonError } from "@/lib/http";
import { getProfile } from "@/lib/profiles";
import { getActiveProfile } from "@/lib/session";
import { readSyncProgress, syncProfile } from "@/lib/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const active = await getActiveProfile();
  if (!active) return NextResponse.json({ running: false, done: 0, total: 0 });
  return NextResponse.json(readSyncProgress(active.id));
}

export async function POST(request: Request) {
  try {
    const active = await getActiveProfile();
    if (!active) {
      return NextResponse.json({ error: "Create a profile before syncing." }, { status: 400 });
    }
    if (active.id.startsWith(SIM_PREFIX))
      return NextResponse.json({ error: "Simulation uses local data." }, { status: 409 });
    const expected = request.headers.get("x-expected-profile");
    if (expected && expected !== active.id) {
      return NextResponse.json({ error: "The active profile changed." }, { status: 409 });
    }
    const profile = getProfile(getDb(), active.id);
    if (!profile) {
      return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    }
    const report = await syncProfile(getDb(), profile);
    return NextResponse.json(report);
  } catch (error) {
    if (error instanceof ProfileError) return jsonError(error);
    console.error("gw2 sync failed", error instanceof Error ? error.name : "unknown");
    return NextResponse.json({ error: "Could not sync with ArenaNet." }, { status: 500 });
  }
}
