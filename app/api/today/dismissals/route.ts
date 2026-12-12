import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { dismissTodaySuggestion } from "@/lib/today-dashboard";
import { jsonError, readJson } from "@/lib/http";
import { getActiveProfile } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const body = (await readJson(request)) as { actionId?: unknown } | null;
    const actionId = dismissTodaySuggestion(getDb(), profile.id, body?.actionId);
    return NextResponse.json({ actionId });
  } catch (error) {
    return jsonError(error);
  }
}
