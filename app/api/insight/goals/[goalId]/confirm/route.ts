import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ProfileError } from "@/lib/errors";
import { jsonError, readJson } from "@/lib/http";
import { confirmCraftBatch } from "@/lib/insight/craft-goals";
import { getActiveProfile, selectedProfileId } from "@/lib/session";

export async function POST(request: Request, { params }: { params: Promise<{ goalId: string }> }) {
  const active = await getActiveProfile();
  const body = (await readJson(request)) as {
    profileId?: unknown;
    revision?: unknown;
    rating?: unknown;
  } | null;
  if (!active || body?.profileId !== active.id || (await selectedProfileId()) !== active.id) {
    return NextResponse.json(
      { error: "The active profile changed. Open the plan again." },
      { status: 409 },
    );
  }
  const rating = body.rating ?? null;
  if (
    typeof body.revision !== "string" ||
    !/^[a-f0-9]{64}$/.test(body.revision) ||
    (rating !== null &&
      (typeof rating !== "number" || !Number.isInteger(rating) || rating < 0 || rating > 500))
  ) {
    return NextResponse.json({ error: "Invalid batch confirmation." }, { status: 400 });
  }
  try {
    const { goalId } = await params;
    return NextResponse.json(
      await confirmCraftBatch(getDb(), active.id, goalId, body.revision, rating),
    );
  } catch (error) {
    if (error instanceof ProfileError) return jsonError(error);
    throw error;
  }
}
