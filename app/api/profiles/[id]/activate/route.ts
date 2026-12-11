import { NextResponse } from "next/server";
import {
  PROFILE_COOKIE,
  PROFILE_READY_COOKIE,
  profileCookie,
  profileReadyCookie,
} from "@/lib/constants";
import { getDb } from "@/lib/db";
import { getPublicProfile } from "@/lib/profiles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Profile not found." }, { status: 404 });
  }
  const profile = getPublicProfile(getDb(), id);
  if (!profile) {
    return NextResponse.json({ error: "Profile not found." }, { status: 404 });
  }
  const response = NextResponse.json({ profile });
  response.cookies.set(PROFILE_COOKIE, profile.id, profileCookie);
  response.cookies.set(PROFILE_READY_COOKIE, "1", profileReadyCookie);
  return response;
}
