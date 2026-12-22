import { StepGuide } from "@/components/step-guide";
import { vaultSteps } from "@/lib/guide";
import { profileFreshness, vaultView } from "@/lib/view";
import {
  evaluateActivityRequirement,
  readActivityPreferences,
  vaultActivity,
} from "@/lib/activities";

import Link from "next/link";
import { notFound } from "next/navigation";
import { ExploreCard, type ExploreGoal } from "@/components/explore-card";
import { weaponMaterials } from "@/components/weapon-materials";
import { getDb } from "@/lib/db";
import { facetById, permissionBlock } from "@/lib/explore";
import { pinnedCraftFacets } from "@/lib/insight/craft-goals";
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
    saved.find(
      (goal) =>
        goal.facetId === facet.id ||
        (details?.achievementId && goal.facetId === "collection-" + details.achievementId),
    ) ??
    (facet.id === "craft-armorsmith-400"
      ? saved.find((goal) => goal.discipline === "Armorsmith" && goal.targetRating === 400)
      : undefined);
  const goal: ExploreGoal | null = match ? await exploreGoalFrom(db, match) : null;
  const materials =
    active && details?.steps.length && facetId.startsWith("weapon-")
      ? await weaponMaterials(db, active.id, facetId)
      : null;
  let guide = null;
  if (
    active &&
    details &&
    details.progress !== "done" &&
    details.steps.length &&
    !details.blocked
  ) {
    const collection = facetId.startsWith("collection-") || Boolean(details.achievementId);
    if (collection || facetId === "mounts-note") {
      const snapshot = profileFreshness(db, active.id).rows.find(
        (row) => row.resource === (collection ? "achievements" : "mount_types"),
      );
      const steps = details.steps
        .filter((s) => s.title !== "Entries are not listed")
        .map((s) => ({
          id: String(s.objectiveIndex ?? s.title),
          title: s.title,
          detail: s.detail,
          url: collection ? (details.wiki ?? null) : "/progression#mounts",
        }));
      if (steps.length)
        guide = (
          <StepGuide
            scope={JSON.stringify([
              active.id,
              details.achievementId ? "collection-" + details.achievementId : facetId,
            ])}
            steps={steps}
            observed={snapshot?.error ? 0 : Date.parse(snapshot?.succeededAt ?? "") || 0}
          />
        );
    } else if (facetId === "vault-note") {
      const now = new Date();
      const lanes = vaultView(profileFreshness(db, active.id).rows, now);
      const activities = readActivityPreferences(db, active.id);
      const guides = (["daily", "weekly"] as const).flatMap((period) => {
        const lane = lanes[period];
        if (lane.error || lane.completed === null) return [];
        const steps = vaultSteps(
          period,
          now,
          lane.completed,
          lane.objectives.filter(
            (o) => evaluateActivityRequirement(vaultActivity(o.track), activities).included,
          ),
        );
        return steps.length
          ? [
              <StepGuide
                key={period}
                scope={JSON.stringify([active.id, "vault", period])}
                steps={steps.map((step) => ({ ...step, detail: period + " · " + step.detail }))}
                observed={lane.observed}
              />,
            ]
          : [];
      });
      if (guides.length) guide = guides;
    }
  }
  return (
    <section className={facetId.startsWith("weapon-") ? "mx-auto max-w-2xl" : "mx-auto max-w-lg"}>
      <Link href="/explore" className="text-sm text-brass underline underline-offset-4">
        Back to Explore
      </Link>
      <div className="mt-4">
        <ExploreCard
          guide={guide}
          facet={facet}
          goal={goal}
          pinned={!!active && pinnedCraftFacets(db, active.id).includes(facet.id)}
          blocked={permissionBlock(active?.permissions ?? [], facet.permission)}
          details={details && materials?.next ? { ...details, next: materials.next } : details}
        >
          {materials?.panel}
        </ExploreCard>
      </div>
    </section>
  );
}
