import Link from "next/link";
import { PinnedCraftCard, SavedCraftCard } from "@/components/craft-batch";
import { GoalList } from "@/components/goal-list";
import { HitListBuilder } from "@/components/hit-list-builder";
import { InsightLines } from "@/components/hit-list-card";
import { HitListSuggestions } from "@/components/hit-list-suggestions";
import { getDb } from "@/lib/db";
import { listGoals } from "@/lib/goals";
import { goalListView } from "@/lib/hit-goal";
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
        <div className="mx-auto flex max-w-3xl flex-col gap-4 pt-2">
          <p className="text-xs tracking-[0.18em] text-brass uppercase">{active.name}</p>
          <h1 className="font-display text-4xl">{detail.heading}</h1>
          <p className="text-fog">{detail.goalTitle}</p>
          {detail.lines.length > 0 ? (
            <InsightLines lines={detail.lines} />
          ) : (
            <p className="text-mute">Nothing is on this list.</p>
          )}
          <Link href="/lists" className="w-fit text-brass underline underline-offset-4">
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
  const focusCraft = goals.find(
    (goal) => goal.isActive && !goal.pauseReason && goal.discipline && goal.targetRating,
  );
  const showFocus =
    focusCraft &&
    !pinned.some((goal) => {
      const request = readCraftPin(goal)?.request;
      return (
        request?.intent === "level" &&
        request.actor === focusCraft.characterName &&
        request.discipline === focusCraft.discipline &&
        request.target === focusCraft.targetRating
      );
    });
  const suggestions = active ? hitListSuggestions(db, active.id, goals) : [];

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4 pt-2">
      <p className="text-xs tracking-[0.18em] text-brass uppercase">
        {active?.name ?? "No profile"}
      </p>
      <h1 className="font-display text-4xl md:hidden">Hit List</h1>
      {active ? (
        <>
          <HitListBuilder heading="Add a goal" />
          <HitListSuggestions
            suggestions={suggestions}
            savedGoalIds={goals.map((goal) => goal.id)}
          />
        </>
      ) : null}
      {pinned.map((goal) => (
        <PinnedCraftCard key={goal.id} db={db} goal={goal} />
      ))}
      {showFocus ? <SavedCraftCard db={db} goal={focusCraft} /> : null}
      {goals.length === 0 ? (
        pinned.length === 0 ? (
          <p className="text-mute">
            {active
              ? "No saved goals yet. Add one above."
              : "Choose a profile to start a Hit List."}
          </p>
        ) : null
      ) : (
        <GoalList
          goals={goals.map((goal) => ({
            id: goal.id,
            title: goal.title,
            prompt: goal.prompt,
            liveProgress:
              goal.discipline &&
              goal.targetRating &&
              goal.currentRating != null &&
              goal.characterName
                ? `${goal.characterName} · ${goal.discipline} ${goal.currentRating}/${goal.targetRating}${goal.ratingReason ? " · " + goal.ratingReason : ""}`
                : goal.liveAdvice?.why,
            isActive: goal.isActive,
            pauseReason: goal.pauseReason,
            doneCount: goal.steps.filter((step) => step.done).length,
            stepCount: goal.steps.length,
          }))}
        />
      )}
    </div>
  );
}
