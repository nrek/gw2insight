import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { PROFILE_COOKIE, PROFILE_READY_COOKIE } from "@/lib/constants";
import { getDb } from "@/lib/db";
import { deleteGoal } from "@/lib/goals";
import { jsonError } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ goalId: string }> },
) {
  try {
    const jar = await cookies();
    const profileId = jar.get(PROFILE_COOKIE)?.value;
    if (!profileId || jar.get(PROFILE_READY_COOKIE)?.value !== "1") {
      return NextResponse.json({ error: "Choose a profile first." }, { status: 400 });
    }

    const { goalId } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(goalId)) {
      return NextResponse.json({ error: "That goal is not on this profile." }, { status: 404 });
    }

    deleteGoal(getDb(), profileId, goalId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(error, "Could not delete that goal.");
  }
}
