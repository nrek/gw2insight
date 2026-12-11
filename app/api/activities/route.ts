import { NextResponse } from "next/server";
import { readActivityPreferences, saveActivityPreferences } from "@/lib/activities";
import { getDb } from "@/lib/db";
import { jsonError, readJson } from "@/lib/http";
import { getActiveProfile } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    return NextResponse.json({ selected: readActivityPreferences(getDb(), profile.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const body = (await readJson(request)) as { selected?: unknown } | null;
    if (!body || !Array.isArray(body.selected)) {
      return NextResponse.json({ error: "Choose the activities you play." }, { status: 400 });
    }
    const selected = saveActivityPreferences(getDb(), profile.id, body.selected);
    return NextResponse.json({ selected });
  } catch (error) {
    return jsonError(error);
  }
}
