import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { jsonError, readJson } from "@/lib/http";
import { getActiveProfile } from "@/lib/session";
import { deleteWishlistGoal, updateWishlistGoal } from "@/lib/wishlist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ goalId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const body = (await readJson(request)) as {
      offerId?: unknown;
      desiredQuantity?: unknown;
      tracked?: unknown;
      acquired?: unknown;
    } | null;
    if (!body) return NextResponse.json({ error: "Choose an update." }, { status: 400 });
    const { goalId } = await params;
    const goal = updateWishlistGoal(getDb(), profile.id, goalId, {
      offerId: typeof body.offerId === "string" ? body.offerId : undefined,
      desiredQuantity: typeof body.desiredQuantity === "number" ? body.desiredQuantity : undefined,
      tracked: typeof body.tracked === "boolean" ? body.tracked : undefined,
      acquired: typeof body.acquired === "boolean" ? body.acquired : undefined,
    });
    return NextResponse.json({ goal });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, { params }: Context) {
  try {
    const profile = await getActiveProfile();
    if (!profile) return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    const { goalId } = await params;
    deleteWishlistGoal(getDb(), profile.id, goalId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
