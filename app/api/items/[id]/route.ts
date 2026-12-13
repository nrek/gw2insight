import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { loadItemTraits } from "@/lib/loadout";
import { loadItemCard } from "@/lib/item-card";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const itemId = Number(id);
  if (!Number.isSafeInteger(itemId) || itemId <= 0)
    return NextResponse.json({ error: "Unknown item." }, { status: 404 });
  const card =
    new URL(request.url).searchParams.get("view") === "traits"
      ? await loadItemTraits(itemId)
      : await loadItemCard(getDb(), itemId);
  if (!card) return NextResponse.json({ error: "Unknown item." }, { status: 404 });
  return NextResponse.json({ card });
}
