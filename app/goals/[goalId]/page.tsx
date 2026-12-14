import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SavedCraftCard } from "@/components/craft-batch";
import { HitListCard } from "@/components/hit-list-card";
import { getDb } from "@/lib/db";
import { readGoal } from "@/lib/goals";
import { hitFromGoal } from "@/lib/hit-goal";
import { getActiveProfile } from "@/lib/session";

export default async function GoalPage({ params }: { params: Promise<{ goalId: string }> }) {
  const { goalId } = await params;
  const active = await getActiveProfile();
  const db = getDb();
  const goal = readGoal(db, goalId);
  if (!active || !goal || goal.profileId !== active.id) notFound();
  const hit = await hitFromGoal(db, goal);
  if (goal.facetId?.startsWith("weapon-")) redirect("/explore/" + goal.facetId);
  const useLiveProgress =
    goal.facetId === "mounts-note" ||
    goal.facetId?.startsWith("collection-") ||
    goal.facetId === "vault-note";

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 pt-2">
      <p className="text-xs tracking-[0.18em] text-brass uppercase">{active.name}</p>
      <h1 className="font-display text-4xl">{goal.title}</h1>
      {goal.pauseReason && (
        <p role="status" className="text-warn">
          {goal.pauseReason}
        </p>
      )}
      {useLiveProgress && (
        <Link href={`/explore/${goal.facetId}`} className="text-brass underline">
          View current account progress
        </Link>
      )}
      {useLiveProgress || goal.pauseReason ? (
        <details>
          <summary className="cursor-pointer text-sm text-brass">
            Saved checklist and history
          </summary>
          <HitListCard showGroups detailPage goal={{ ...hit, nextStep: null }} />
        </details>
      ) : goal.discipline && goal.targetRating ? (
        <>
          <SavedCraftCard db={db} goal={goal} />
          <details>
            <summary className="cursor-pointer text-sm text-brass">
              Saved checklist and history
            </summary>
            <div className="mt-2">
              <HitListCard showGroups detailPage goal={{ ...hit, nextStep: null }} />
            </div>
          </details>
        </>
      ) : (
        <HitListCard showGroups detailPage goal={hit} />
      )}
      <Link href="/" className="w-fit text-brass underline underline-offset-4">
        Back to Today
      </Link>
    </div>
  );
}
