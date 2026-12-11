import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { loadItemCard } from "@/lib/item-card";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const itemId = Number(id);
  if (!Number.isInteger(itemId))
    return NextResponse.json({ error: "Unknown item." }, { status: 404 });
  const card = await loadItemCard(getDb(), itemId);
  if (!card) return NextResponse.json({ error: "Unknown item." }, { status: 404 });
  return NextResponse.json({ card });
}
