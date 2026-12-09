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
    const body = (await readJson(request)) as { name?: unknown } | null;
    if (!body || typeof body.name !== "string" || !body.name.trim()) {
      return NextResponse.json({ error: "Choose a character." }, { status: 400 });
    }
    saveCharacterSelection(getDb(), profile.id, body.name.trim());
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
