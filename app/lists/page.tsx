import { goalDestination } from "@/lib/today-candidates";
import { MobilePageTitle } from "@/components/page-title";
import { hitListHref, savedGoalLinks } from "@/lib/hit-list-href";
import Link from "next/link";
import { redirect } from "next/navigation";
import { craftRequest } from "@/lib/insight/batch";
import { readCraftSource } from "@/lib/insight/source";
import { nextMilestone, milestoneXp } from "@/lib/craft-xp";
import { PinButton } from "@/components/insight-controls";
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
  searchParams: Promise<{
    goal?: string;
    view?: string;
    level?: string;
    actor?: string;
    target?: string;
  }>;
}) {
  const { goal: goalId, view, level, actor, target } = await searchParams;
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
  const draft =
    active && level
      ? craftRequest({
          actor,
          discipline: level,
          intent: "level",
          target: Number(target),
          quantity: 1,
          preference: "owned",
          protected: [],
        })
      : null;
  const source = active && draft ? readCraftSource(db, active.id, draft) : null;
  const rating = source?.input.rating;
  const milestone = draft && rating != null ? nextMilestone(rating, draft.target) : null;
  if (draft && source?.hasActor) {
    const existing =
      goals.find(
        (g) =>
          g.characterName === draft.actor &&
          g.discipline === draft.discipline &&
          g.targetRating === draft.target,
      ) ??
      pinned.find((g) => {
        const pin = readCraftPin(g);
        return (
          pin?.generation === source.accountGeneration &&
          pin.request.intent === "level" &&
          pin.request.actor === draft.actor &&
          pin.request.discipline === draft.discipline &&
          pin.request.target === draft.target
        );
      });
    if (existing) redirect(hitListHref(existing.id));
  }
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
      collapsible={craftPlan}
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
      <MobilePageTitle>Hit List</MobilePageTitle>
      {active && level ? (
        <section className="flex flex-wrap items-center justify-between gap-4 app-panel border-brass/50 panel-inset p-4">
          {draft &&
          source?.hasActor &&
          rating != null &&
          milestone != null &&
          rating < draft.target ? (
            <>
              <div>
                <p className="text-xs uppercase text-brass">New leveling goal · {draft.actor}</p>
                <h2 className="font-display text-3xl">
                  {draft.discipline} to {draft.target}
                </h2>
                <p className="text-sm text-fog">
                  Rating {rating} → {milestone} · ~{milestoneXp(rating, milestone).toLocaleString()}{" "}
                  XP
                </p>
              </div>
              <PinButton
                key={JSON.stringify(draft)}
                kind="craft"
                payload={draft}
                profileId={active.id}
                title={draft.discipline + " to " + draft.target}
                openGoal
              />
            </>
          ) : (
            <p>Check your character and choose a target above your current rating.</p>
          )}
          <Link
            className="text-sm text-brass underline"
            href={"/disciplines?" + new URLSearchParams({ tab: level, character: actor ?? "" })}
          >
            Change goal
          </Link>
        </section>
      ) : active ? (
        <>
          <HitListBuilder saved={savedGoalLinks(goals, pinned)} />
          <HitListSuggestions
            suggestions={suggestions}
            savedGoalIds={goals.map((goal) => goal.id)}
          />
        </>
      ) : null}
      {pinned
        .filter((pin) => pin !== matchingPin)
        .map((goal) => (
          <div key={goal.id} className="scroll-mt-24" id={"goal-" + goal.id}>
            <PinnedCraftCard db={db} goal={goal} />
          </div>
        ))}
      {goals.length === 0 ? (
        !level && pinned.length === 0 ? (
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
            targetRating: goal.targetRating,
            prompt: goal.prompt,
            next: goal.pauseReason
              ? undefined
              : (goal.liveAdvice?.next ?? goal.steps.find((step) => !step.done)?.title),
            destination: goalDestination(goal),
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
              {craftPlan && checklist}
              {matchingPin ? (
                <PinnedCraftCard db={db} goal={matchingPin} embedded />
              ) : craftPlan ? (
                <SavedCraftCard db={db} goal={selected} embedded />
              ) : null}
              {!craftPlan && checklist}
            </>
          )}
        </GoalList>
      )}
    </div>
  );
}
