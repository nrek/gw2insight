import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { updateCraftRating } from "@/lib/insight/craft-goals";
import { deleteGoal, updateGoalRating } from "@/lib/goals";
import { readJson, jsonError } from "@/lib/http";
import { selectedProfileId } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: Request, { params }: { params: Promise<{ goalId: string }> }) {
  try {
    const profileId = await selectedProfileId();
    if (!profileId) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const { goalId } = await params;
    const body = (await readJson(request)) as { targetRating?: unknown } | null;
    const update = goalId.startsWith("craft-") ? updateCraftRating : updateGoalRating;
    update(getDb(), profileId, goalId, body?.targetRating);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error, "Could not update that goal.");
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ goalId: string }> },
) {
  try {
    const db = getDb();
    const profileId = await selectedProfileId();
    if (!profileId) {
      return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    }

    const { goalId } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(goalId)) {
      return NextResponse.json({ error: "That goal is not on this profile." }, { status: 404 });
    }

    deleteGoal(db, profileId, goalId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error, "Could not delete that goal.");
  }
}
