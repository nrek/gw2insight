import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { setStepDone } from "@/lib/goals";
import { jsonError, readJson } from "@/lib/http";
import { getActiveProfile } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ goalId: string; stepId: string }> };

function isId(id: string) {
  return /^[0-9a-f-]{36}$/i.test(id);
}

export async function PATCH(request: Request, context: Context) {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const { goalId, stepId } = await context.params;
    if (!isId(goalId) || !isId(stepId)) {
      return NextResponse.json({ error: "That step is not on this goal." }, { status: 404 });
    }
    const body = (await readJson(request)) as { done?: unknown } | null;
    if (!body || typeof body.done !== "boolean") {
      return NextResponse.json({ error: "Say whether the step is done." }, { status: 400 });
    }
    const goal = setStepDone(getDb(), profile.id, goalId, stepId, body.done);
    return NextResponse.json({ goal });
  } catch (error) {
    return jsonError(error);
  }
}
