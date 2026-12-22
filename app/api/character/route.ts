import { SIM_CHARACTER, SIM_COOKIE, SIM_PREFIX, profileReadyCookie } from "@/lib/constants";
import { NextResponse } from "next/server";
import { saveCharacterSelection } from "@/lib/character-context";
import { getDb } from "@/lib/db";
import { jsonError, readJson } from "@/lib/http";
import { getActiveProfile } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const expected = request.headers.get("x-expected-profile");
    if (expected && expected !== profile.id) {
      return NextResponse.json({ error: "The active profile changed." }, { status: 409 });
    }
    const body = (await readJson(request)) as { name?: unknown; exitSimulation?: boolean } | null;
    if (body?.exitSimulation === true) {
      const response = NextResponse.json({ ok: true });
      response.cookies.delete(SIM_COOKIE);
      return response;
    }
    if (!body || typeof body.name !== "string" || !body.name.trim()) {
      return NextResponse.json({ error: "Choose a character." }, { status: 400 });
    }
    const db = getDb();
    const simulated = profile.id.startsWith(SIM_PREFIX);
    const owner = simulated ? profile.id.slice(SIM_PREFIX.length) : profile.id;
    const response = NextResponse.json({ ok: true });
    if (body.name === SIM_CHARACTER) {
      const { seedVeteran } = await import("@/lib/veteran");
      seedVeteran(db, owner);
      response.cookies.set(SIM_COOKIE, owner, profileReadyCookie);
    } else {
      saveCharacterSelection(db, owner, body.name.trim());
      if (simulated) response.cookies.delete(SIM_COOKIE);
    }
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
