import { NextResponse } from "next/server";
import { ProfileError } from "@/lib/errors";

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function jsonError(error: unknown, fallback = "Could not save the profile.") {
  if (error instanceof ProfileError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error("gw2 profile request failed", error instanceof Error ? error.name : "unknown");
  return NextResponse.json({ error: fallback }, { status: 500 });
}
