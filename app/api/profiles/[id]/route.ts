import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { profileCookie, PROFILE_COOKIE } from "@/lib/constants";
import { getDb } from "@/lib/db";
import { lookupToken } from "@/lib/gw2";
import { jsonError, readJson } from "@/lib/http";
import {
  assertOwnsProfile,
  deleteProfile,
  normalizeApiKey,
  setProfileApiKey,
  toPublic,
} from "@/lib/profiles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

function isProfileId(id: string) {
  return /^[0-9a-f-]{36}$/i.test(id);
}

export async function PATCH(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    if (!isProfileId(id)) {
      return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    }
    const jar = await cookies();
    assertOwnsProfile(jar.get(PROFILE_COOKIE)?.value, id);
    const body = (await readJson(request)) as { apiKey?: unknown } | null;
    if (!body || typeof body.apiKey !== "string") {
      return NextResponse.json({ error: "API key is required." }, { status: 400 });
    }
    const apiKey = normalizeApiKey(body.apiKey);
    const token = apiKey ? await lookupToken(apiKey) : { tokenName: null, permissions: [] };
    const updated = setProfileApiKey(getDb(), id, {
      apiKey,
      tokenName: token.tokenName,
      permissions: token.permissions,
    });
    return NextResponse.json({ profile: toPublic(updated) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    if (!isProfileId(id)) {
      return NextResponse.json({ error: "Profile not found." }, { status: 404 });
    }
    const jar = await cookies();
    const activeId = jar.get(PROFILE_COOKIE)?.value;
    assertOwnsProfile(activeId, id);
    const { nextId } = deleteProfile(getDb(), id);
    const response = NextResponse.json({ ok: true });
    if (activeId === id && nextId) {
      response.cookies.set(PROFILE_COOKIE, nextId, profileCookie);
    }
    return response;
  } catch (error) {
    return jsonError(error);
  }
}
