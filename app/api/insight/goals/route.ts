import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ProfileError } from "@/lib/errors";
import { craftRequest } from "@/lib/insight/batch";
import { pinCraft } from "@/lib/insight/craft-goals";
import { saveInsightGoal } from "@/lib/insight/goals";
import { jsonError, readJson } from "@/lib/http";
import { getActiveProfile, profileIsReady } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const profile = await getActiveProfile();
  if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
  const body = (await readJson(request)) as {
    kind?: unknown;
    title?: unknown;
    payload?: unknown;
    pinned?: unknown;
    profileId?: unknown;
  } | null;
  if (!body || typeof body.kind !== "string" || typeof body.title !== "string") {
    return NextResponse.json({ error: "Say which goal to pin." }, { status: 400 });
  }
  if (body.kind === "craft") {
    if (body.profileId !== profile.id || !(await profileIsReady()))
      return NextResponse.json(
        { error: "The active profile changed. Open the plan again." },
        { status: 409 },
      );
    const craft = craftRequest(body.payload);
    if (!craft) return NextResponse.json({ error: "Invalid craft request." }, { status: 400 });
    try {
      return NextResponse.json({ id: pinCraft(getDb(), profile.id, craft) }, { status: 201 });
    } catch (error) {
      if (error instanceof ProfileError) return jsonError(error);
      throw error;
    }
  }
  const id = saveInsightGoal(getDb(), profile.id, {
    kind: body.kind,
    title: body.title,
    payload: body.payload ?? {},
    pinned: body.pinned !== false,
  });
  return NextResponse.json({ id }, { status: 201 });
}
