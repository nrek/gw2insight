import { getDb } from "@/lib/db";
import { findGoalRecipes, isDiscipline } from "@/lib/insight/discipline-goals";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const discipline = searchParams.get("discipline") ?? "";
  const query = searchParams.get("q") ?? "";
  if (!isDiscipline(discipline) || query.length > 100) {
    return Response.json(
      { error: "Choose a discipline and use up to 100 search characters." },
      { status: 400 },
    );
  }
  return Response.json(
    findGoalRecipes(getDb(), discipline, query, Number(searchParams.get("rating") ?? 0)),
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
