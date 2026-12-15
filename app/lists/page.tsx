import { hitListHref } from "@/lib/hit-list-href";
import Link from "next/link";
import { PinnedCraftCard, SavedCraftCard } from "@/components/craft-batch";
import { GoalList } from "@/components/goal-list";
import { HitListBuilder } from "@/components/hit-list-builder";
import { weaponMaterials } from "@/components/weapon-materials";
import { InsightLines, HitListCard } from "@/components/hit-list-card";
import { HitListSuggestions } from "@/components/hit-list-suggestions";
import { getDb } from "@/lib/db";
import { listGoals } from "@/lib/goals";
import { goalListView, hitFromGoal } from "@/lib/hit-goal";
import { hitListSuggestions } from "@/lib/recommendations";
import { readCraftPin } from "@/lib/insight/craft-goals";
import { listInsightGoals } from "@/lib/insight/goals";
import { getActiveProfile } from "@/lib/session";

export default async function HitListPage({
  searchParams,
}: {
  searchParams: Promise<{ goal?: string; view?: string }>;
}) {
  const { goal: goalId, view } = await searchParams;
  const active = await getActiveProfile();
  const db = getDb();
  if (active && goalId && view) {
    const detail = await goalListView(db, active.id, goalId, view);
    if (detail) {
      return (
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
          <h1 className="font-display text-4xl">{detail.heading}</h1>
          <p className="text-fog">{detail.goalTitle}</p>
          {detail.lines.length > 0 ? (
            <InsightLines lines={detail.lines} />
          ) : (
            <p className="text-mute">Nothing is on this list.</p>
          )}
          <Link
            href={hitListHref(goalId)}
            className="w-fit text-brass underline underline-offset-4"
          >
            Back to Hit List
          </Link>
        </div>
      );
    }
  }
  const goals = active ? listGoals(db, active.id) : [];
  const pinned = active
    ? listInsightGoals(db, active.id).filter((goal) => goal.pinned && readCraftPin(goal))
    : [];
  const selected = goals.find((g) => g.id === goalId);
  const craftPlan = Boolean(
    selected?.discipline &&
    selected.targetRating &&
    !selected.pauseReason &&
    selected.characterName,
  );
  const hit = selected && !selected.liveAdvice ? await hitFromGoal(db, selected) : null;
  const checklist = hit && (
    <HitListCard
      key={selected?.id}
      embedded
      detailPage
      showGroups
      goal={craftPlan ? { ...hit, nextStep: null } : hit}
    />
  );
  const matchingPin =
    craftPlan && selected
      ? pinned.find((goal) => {
          const request = readCraftPin(goal)?.request;
          return (
            request?.intent === "level" &&
            request.actor === selected.characterName &&
            request.discipline === selected.discipline &&
            request.target === selected.targetRating
          );
        })
      : undefined;
  const weapon =
    selected?.facetId?.startsWith("weapon-") && !selected.pauseReason
      ? await weaponMaterials(db, selected.profileId, selected.facetId)
      : null;
  const suggestions = active ? hitListSuggestions(db, active.id, goals) : [];

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <h1 className="font-display text-4xl md:hidden">Hit List</h1>
      {active ? (
        <>
          <HitListBuilder />
          <HitListSuggestions
            suggestions={suggestions}
            savedGoalIds={goals.map((goal) => goal.id)}
          />
        </>
      ) : null}
      {pinned
        .filter((pin) => pin !== matchingPin)
        .map((goal) => (
          <PinnedCraftCard key={goal.id} db={db} goal={goal} />
        ))}
      {goals.length === 0 ? (
        pinned.length === 0 ? (
          <p className="text-mute">
            {active ? "No saved goals yet." : "Choose a profile to start a Hit List."}
          </p>
        ) : null
      ) : (
        <GoalList
          selected={selected?.id}
          goals={goals.map((goal) => ({
            id: goal.id,
            title: goal.title,
            prompt: goal.prompt,
            liveProgress:
              goal.discipline &&
              goal.targetRating &&
              goal.currentRating != null &&
              goal.characterName
                ? `${goal.characterName}${selected?.id === goal.id && craftPlan ? "" : " · Rating " + goal.currentRating}${goal.ratingReason ? " · " + goal.ratingReason : ""}`
                : goal.liveAdvice?.why,
            isActive: goal.isActive,
            pauseReason: goal.pauseReason,
            doneCount: goal.steps.filter((step) => step.done).length,
            stepCount: goal.steps.length,
          }))}
        >
          {selected && (
            <>
              {selected.liveAdvice && <p className="mb-2 text-fog">{selected.liveAdvice.next}</p>}
              {selected.facetId && !craftPlan && (
                <Link
                  href={"/explore/" + selected.facetId}
                  className="text-sm text-brass underline"
                >
                  View goal details
                </Link>
              )}
              {weapon?.panel}
              {matchingPin ? (
                <PinnedCraftCard db={db} goal={matchingPin} embedded />
              ) : craftPlan ? (
                <SavedCraftCard db={db} goal={selected} embedded />
              ) : null}
              {craftPlan && checklist ? (
                <details className="mt-3 border-t border-line">
                  <summary className="cursor-pointer text-sm text-brass">
                    Saved checklist and history
                  </summary>
                  {checklist}
                </details>
              ) : (
                checklist
              )}
            </>
          )}
        </GoalList>
      )}
    </div>
  );
}
