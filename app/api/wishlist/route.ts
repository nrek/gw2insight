import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { jsonError, readJson } from "@/lib/http";
import { getActiveProfile } from "@/lib/session";
import { createWishlistGoal, listWishlistGoals } from "@/lib/wishlist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    return NextResponse.json({ goals: listWishlistGoals(getDb(), profile.id) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const body = (await readJson(request)) as {
      offerId?: unknown;
      desiredQuantity?: unknown;
      tracked?: unknown;
    } | null;
    if (!body || typeof body.offerId !== "string") {
      return NextResponse.json({ error: "Choose a marketplace offer." }, { status: 400 });
    }
    const goal = createWishlistGoal(getDb(), profile.id, {
      offerId: body.offerId,
      desiredQuantity: typeof body.desiredQuantity === "number" ? body.desiredQuantity : undefined,
      tracked: body.tracked === true,
    });
    return NextResponse.json({ goal }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
