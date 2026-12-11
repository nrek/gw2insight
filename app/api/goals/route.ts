import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { createGoalFromFacet, createGoalFromPrompt } from "@/lib/goals";
import { jsonError, readJson } from "@/lib/http";
import { getActiveProfile } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const body = (await readJson(request)) as {
      prompt?: unknown;
      facetId?: unknown;
      focus?: unknown;
    } | null;
    const focus = body?.focus === true;
    if (body && typeof body.facetId === "string") {
      const goal = createGoalFromFacet(getDb(), profile.id, body.facetId, { focus });
      return NextResponse.json({ goal }, { status: 201 });
    }
    if (!body || typeof body.prompt !== "string") {
      return NextResponse.json({ error: "Say what you want to work on." }, { status: 400 });
    }
    const goal = createGoalFromPrompt(
      getDb(),
      profile.id,
      body.prompt,
      focus ? { focus: true } : {},
    );
    return NextResponse.json({ goal }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
