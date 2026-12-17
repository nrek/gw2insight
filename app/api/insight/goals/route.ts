import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ProfileError } from "@/lib/errors";
import { craftRequest } from "@/lib/insight/batch";
import { pinCraft } from "@/lib/insight/craft-goals";
import { deleteInsightGoal, getInsightGoal, saveInsightGoal } from "@/lib/insight/goals";
import { jsonError, readJson } from "@/lib/http";
import { getActiveProfile, selectedProfileId } from "@/lib/session";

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
    if (body.profileId !== profile.id || (await selectedProfileId()) !== profile.id)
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

export async function PATCH(request: Request) {
  const profile = await getActiveProfile();
  if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
  const body = (await readJson(request)) as { id?: unknown; status?: unknown } | null;
  if (!body || typeof body.id !== "string" || typeof body.status !== "string")
    return NextResponse.json({ error: "Choose a plan and status." }, { status: 400 });
  if (!["active", "saved", "completed", "archived"].includes(body.status))
    return NextResponse.json({ error: "That plan status is not supported." }, { status: 400 });
  const db = getDb();
  const goal = getInsightGoal(db, profile.id, body.id);
  if (!goal || (goal.kind !== "craft-plan" && goal.kind !== "craft"))
    return NextResponse.json({ error: "Crafting plan not found." }, { status: 404 });
  const payload =
    goal.payload && typeof goal.payload === "object"
      ? { ...(goal.payload as Record<string, unknown>), status: body.status }
      : { status: body.status };
  saveInsightGoal(db, profile.id, {
    id: goal.id,
    kind: goal.kind,
    title: goal.title,
    payload,
    pinned: body.status === "active" ? goal.pinned : false,
  });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const profile = await getActiveProfile();
  if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
  const body = (await readJson(request)) as { id?: unknown } | null;
  if (!body || typeof body.id !== "string")
    return NextResponse.json({ error: "Choose a plan." }, { status: 400 });
  const db = getDb();
  const goal = getInsightGoal(db, profile.id, body.id);
  if (!goal || (goal.kind !== "craft-plan" && goal.kind !== "craft"))
    return NextResponse.json({ error: "Crafting plan not found." }, { status: 404 });
  deleteInsightGoal(db, profile.id, goal.id);
  return NextResponse.json({ ok: true });
}
