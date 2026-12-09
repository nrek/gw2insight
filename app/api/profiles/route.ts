import { NextResponse } from "next/server";
import { profileCookie, PROFILE_COOKIE } from "@/lib/constants";
import { getDb } from "@/lib/db";
import { lookupToken } from "@/lib/gw2";
import { jsonError, readJson } from "@/lib/http";
import { createProfile, listProfiles, normalizeApiKey, toPublic } from "@/lib/profiles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json({ profiles: listProfiles(getDb()) });
}

export async function POST(request: Request) {
  try {
    const body = (await readJson(request)) as { name?: unknown; apiKey?: unknown } | null;
    if (!body || typeof body.name !== "string") {
      return NextResponse.json({ error: "Name is required." }, { status: 400 });
    }
    const apiKey = normalizeApiKey(typeof body.apiKey === "string" ? body.apiKey : null);
    const token = apiKey ? await lookupToken(apiKey) : null;
    const created = createProfile(getDb(), {
      name: body.name,
      apiKey,
      tokenName: token?.tokenName ?? null,
      permissions: token?.permissions ?? [],
    });
    const response = NextResponse.json({ profile: toPublic(created) }, { status: 201 });
    response.cookies.set(PROFILE_COOKIE, created.id, profileCookie);
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
