import { NextResponse } from "next/server";
import { SIM_COOKIE, PROFILE_READY_COOKIE, profileReadyCookie } from "@/lib/constants";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(PROFILE_READY_COOKIE, "", { ...profileReadyCookie, maxAge: 0 });
  response.cookies.delete(SIM_COOKIE);
  return response;
}
