import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { clearActiveGoal, setGoalActive } from "@/lib/goals";
import { jsonError } from "@/lib/http";
import { getActiveProfile } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ goalId: string }> };

function isId(id: string) {
  return /^[0-9a-f-]{36}$/i.test(id);
}

export async function POST(_request: Request, context: Context) {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const { goalId } = await context.params;
    if (!isId(goalId))
      return NextResponse.json({ error: "That goal is not on this profile." }, { status: 404 });
    const goal = setGoalActive(getDb(), profile.id, goalId);
    return NextResponse.json({ goal });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const { goalId } = await context.params;
    if (!isId(goalId))
      return NextResponse.json({ error: "That goal is not on this profile." }, { status: 404 });
    clearActiveGoal(getDb(), profile.id, goalId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
