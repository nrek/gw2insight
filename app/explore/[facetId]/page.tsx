import Link from "next/link";
import { notFound } from "next/navigation";
import { ExploreCard, type ExploreGoal } from "@/components/explore-card";
import { weaponMaterials } from "@/components/weapon-materials";
import { getDb } from "@/lib/db";
import { facetById, permissionBlock } from "@/lib/explore";
import { listGoals } from "@/lib/goals";
import { exploreGoalFrom } from "@/lib/hit-goal";
import { facetForRecommendation, recommendationFor } from "@/lib/recommendations";
import { getActiveProfile } from "@/lib/session";

export default async function ExploreFacetPage({
  params,
}: {
  params: Promise<{ facetId: string }>;
}) {
  const { facetId } = await params;
  const active = await getActiveProfile();
  const db = getDb();
  const details = active ? recommendationFor(db, active.id, facetId) : null;
  const facet = facetById(facetId) ?? (details ? facetForRecommendation(details) : null);
  if (!facet) notFound();
  const saved = active ? listGoals(db, active.id) : [];
  const match =
    saved.find((goal) => goal.facetId === facet.id) ??
    (facet.id === "craft-armorsmith-400"
      ? saved.find((goal) => goal.discipline === "Armorsmith" && goal.targetRating === 400)
      : undefined);
  const goal: ExploreGoal | null = match ? await exploreGoalFrom(db, match) : null;
  const materials =
    active && details?.steps.length && facetId.startsWith("weapon-")
      ? await weaponMaterials(db, active.id, facetId)
      : null;
  return (
    <section className={facetId.startsWith("weapon-") ? "mx-auto max-w-2xl" : "mx-auto max-w-lg"}>
      <Link href="/explore" className="text-sm text-brass underline underline-offset-4">
        Back to Explore
      </Link>
      <div className="mt-4">
        <ExploreCard
          facet={facet}
          goal={goal}
          blocked={permissionBlock(active?.permissions ?? [], facet.permission)}
          details={details && materials?.next ? { ...details, next: materials.next } : details}
        >
          {materials?.panel}
        </ExploreCard>
      </div>
    </section>
  );
}
