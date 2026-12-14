import { fieldEnabled } from "@/lib/field";
import { FieldPursuit } from "@/components/field-pursuit";
import Link from "next/link";
import { PinnedCraftCard, SavedCraftCard } from "@/components/craft-batch";
import { HitListBuilder } from "@/components/hit-list-builder";
import { HitListCard } from "@/components/hit-list-card";
import { TodayScreen } from "@/components/today-screen";
import { TodayEdition } from "@/components/today-edition";
import { TrackedGoals } from "@/components/tracked-goals";
import { VaultBoard } from "@/components/vault-board";
import { getDb } from "@/lib/db";
import { readActivityPreferences } from "@/lib/activities";
import { readCharacterContext } from "@/lib/character-context";
import {
  firstTodayObservation,
  firstTodaySnapshotState,
  observeFirstTodayEdition,
} from "@/lib/first-today";
import { listGoals } from "@/lib/goals";
import { hitFromGoal } from "@/lib/hit-goal";
import { listInsightGoals } from "@/lib/insight/goals";
import { readCraftPin } from "@/lib/insight/craft-goals";
import { getActiveProfile } from "@/lib/session";
import { hitListSuggestions } from "@/lib/recommendations";
import { todayCandidates } from "@/lib/today-candidates";
import { readTodayDismissals } from "@/lib/today-dashboard";
import { inferTodayCached } from "@/lib/today-inference";
import { profileFreshness, vaultView } from "@/lib/view";
import {
  listWishlistGoals,
  readWalletState,
  wishlistHitTask,
  wishlistProgress,
} from "@/lib/wishlist";

export default async function HomePage() {
  const active = await getActiveProfile();
  const db = getDb();
  const character = active ? readCharacterContext(db, active.id) : null;
  const activities = active ? readActivityPreferences(db, active.id) : [];
  const wallet = active ? readWalletState(db, active.id) : null;
  const wishlistTasks =
    active && wallet
      ? listWishlistGoals(db, active.id)
          .map((goal) => wishlistHitTask(wishlistProgress(goal, wallet, activities), activities))
          .filter((task) => task !== null)
      : [];
  const freshness = active ? profileFreshness(db, active.id) : null;
  const initialNow = Date.now();
  const vault = freshness ? vaultView(freshness.rows, new Date(initialNow)) : null;
  const goals = active ? listGoals(db, active.id) : [];
  const pinned = active
    ? listInsightGoals(db, active.id).filter((goal) => goal.pinned && goal.kind !== "craft-plan")
    : [];
  const craft = pinned.filter(readCraftPin);
  const otherPins = pinned.filter((goal) => !readCraftPin(goal));
  const recommendations = active ? hitListSuggestions(db, active.id, goals) : [];
  const inferredTodayItems = active
    ? inferTodayCached(
        todayCandidates({
          goals,
          wishlist: wishlistTasks,
          pinned: otherPins,
          recommendations,
          now: new Date(initialNow),
        }),
        {
          selectedActivities: activities,
          now: new Date(initialNow),
          includeAllWithinReach: fieldEnabled,
        },
        {
          account: active.id,
          character: character?.characterName ?? "account-wide",
          preferences: activities.join("|"),
          intent: [
            ...goals.map(
              (goal) =>
                `${goal.id}:${goal.isActive}:${goal.steps.map((step) => Number(step.done)).join("")}`,
            ),
            ...pinned.map((goal) => `${goal.id}:${goal.updatedAt}:${goal.pinned}`),
            ...wishlistTasks.map((task) => `${task.goalId}:${task.state}:${task.detail}`),
          ].join("|"),
          snapshots: (freshness?.rows ?? [])
            .map((row) => `${row.resource}:${row.checkedAt}:${row.succeededAt}:${row.error ?? ""}`)
            .join("|"),
          catalog: wishlistTasks.map((task) => `${task.goalId}:${task.detail}`).join("|"),
        },
      )
    : [];
  const dismissed = active ? readTodayDismissals(db, active.id) : new Set<string>();
  const todayItems = inferredTodayItems.filter(
    (item) => item.intent.tracked || !dismissed.has(item.actionId),
  );
  if (active && freshness) {
    const firstToday = firstTodaySnapshotState(freshness.rows, active.hasApiKey);
    observeFirstTodayEdition(
      active.id,
      active.keyCheckedAt,
      firstTodayObservation(firstToday, todayItems.length, active.keyCheckedAt, initialNow),
    );
  }
  const editionKey = [
    active?.id ?? "none",
    character?.characterName ?? "account-wide",
    activities.join(","),
    todayItems.map((item) => item.actionId).join(","),
  ].join(":");
  const focus =
    goals.find((goal) => goal.isActive && !goal.pauseReason && !goal.liveAdvice) ?? null;
  const hit = focus ? await hitFromGoal(db, focus) : null;
  const pursuit = fieldEnabled
    ? (todayItems.find(
        (item) =>
          item.intent.active &&
          item.intent.tracked &&
          item.eligibility !== "completed" &&
          (item.scope === "account" ||
            !item.characterName ||
            item.characterName === character?.characterName) &&
          !(
            focus?.id === item.goalId &&
            focus?.targetRating != null &&
            focus.currentRating != null &&
            focus.currentRating >= focus.targetRating
          ),
      ) ??
      todayItems.find(
        (item) =>
          item.intent.tracked &&
          !item.intent.active &&
          (!item.characterName || item.characterName === character?.characterName),
      ))
    : undefined;
  const craftFocus = Boolean(focus?.discipline && focus.targetRating);
  const checklist = hit && craftFocus ? { ...hit, nextStep: null } : hit;
  const tracked = goals
    .filter((goal) => goal.id !== focus?.id && !goal.pauseReason && !goal.liveAdvice)
    .map((goal) => ({
      id: goal.id,
      title: goal.title,
      doneCount: goal.steps.filter((step) => step.done).length,
      stepCount: goal.steps.length,
    }));
  const showFocusBatch =
    focus &&
    craftFocus &&
    Boolean(focus.characterName) &&
    !craft.some((goal) => {
      const request = readCraftPin(goal)?.request;
      return (
        request?.intent === "level" &&
        request.actor === focus.characterName &&
        request.discipline === focus.discipline &&
        request.target === focus.targetRating
      );
    });
  const hasCrafting = craft.length > 0 || showFocusBatch;
  const crafting = (
    <div className="grid gap-3">
      {craft.slice(0, 4).map((goal) => (
        <PinnedCraftCard key={goal.id} db={db} goal={goal} />
      ))}
      {showFocusBatch ? <SavedCraftCard db={db} goal={focus} /> : null}
      {craft.length > 4 ? (
        <Link href="/lists" className="text-sm text-brass underline">
          All pinned craft goals
        </Link>
      ) : null}
    </div>
  );
  return (
    <>
      {!fieldEnabled && (
        <>
          <h1 className="mb-2 font-display text-3xl md:hidden">Today</h1>
          <form action="/inventory" role="search" className="mb-4 flex items-center gap-3">
            <label htmlFor="today-item" className="hidden font-semibold sm:block">
              Item search
            </label>
            <input
              id="today-item"
              name="q"
              type="search"
              aria-label="Item search"
              placeholder="Search inventory…"
              className="min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-ink px-3 text-base text-paper focus:border-brass"
            />
            <button className="min-h-11 rounded-lg border border-brass px-3 text-brass">
              Search
            </button>
          </form>
        </>
      )}
      {active ? (
        <div className="mb-4">
          {character?.selectionNotice && (
            <p role="status" className="text-sm text-warn">
              {character.selectionNotice}
            </p>
          )}
          {goals.some((goal) => goal.pauseReason) && (
            <a className="text-sm text-brass underline" href="/lists">
              Review paused goals
            </a>
          )}
          {fieldEnabled && (
            <FieldPursuit
              db={db}
              task={pursuit}
              goal={focus}
              character={character?.roster.find((c) => c.name === character.characterName)}
            />
          )}
          <TodayEdition
            key={editionKey}
            items={todayItems}
            featuredId={pursuit?.actionId}
            editionKey={editionKey}
            profileName={active.name}
            characterName={character?.characterName ?? null}
            roster={character?.roster ?? []}
            freshness={freshness?.succeededAt ?? null}
            limitedEvidence={Boolean(freshness?.problems.length)}
            hasApiKey={active.hasApiKey}
          />
        </div>
      ) : null}
      <div className="grid gap-4 @min-[52rem]/workspace:hidden">
        <TodayScreen key={editionKey} goal={checklist} tracked={tracked} craftFocus={craftFocus} />
        {hasCrafting ? crafting : null}
        {vault ? (
          <div className="mx-auto w-full max-w-lg">
            <VaultBoard
              daily={vault.daily}
              weekly={vault.weekly}
              hasApiKey={Boolean(active?.hasApiKey)}
              initialNow={initialNow}
            />
          </div>
        ) : null}
      </div>
      <div className="hidden grid-cols-2 items-start gap-4 @min-[52rem]/workspace:grid">
        <div className="flex flex-col gap-4">
          {hasCrafting ? crafting : null}
          {otherPins.length > 0 ? (
            <ul
              aria-label="Pinned goals"
              className="grid gap-2 rounded-xl border border-line bg-panel p-5 text-sm"
            >
              {otherPins.slice(0, 4).map((goal) => {
                const payload = goal.payload as { href?: string; summary?: string } | null;
                return (
                  <li key={goal.id}>
                    <Link href={payload?.href || "/"} className="text-brass underline">
                      {goal.title}
                    </Link>
                    {payload?.summary ? <p className="text-mute">{payload.summary}</p> : null}
                  </li>
                );
              })}
            </ul>
          ) : !hasCrafting ? (
            <p className="text-sm text-mute">
              Pin a step from{" "}
              <Link href="/disciplines" className="text-brass underline">
                Disciplines
              </Link>
              ,{" "}
              <Link href="/mastery" className="text-brass underline">
                Mastery
              </Link>
              ,{" "}
              <Link href="/forge" className="text-brass underline">
                Forge
              </Link>
              , or{" "}
              <Link href="/events" className="text-brass underline">
                Events
              </Link>
              .
            </p>
          ) : null}
          {checklist ? (
            craftFocus ? (
              <details className="rounded-xl border border-line bg-panel p-4">
                <summary className="cursor-pointer text-sm text-brass">
                  Saved checklist and history
                </summary>
                <div className="mt-2">
                  <HitListCard goal={checklist} showGroups />
                </div>
              </details>
            ) : (
              <HitListCard goal={checklist} showGroups />
            )
          ) : fieldEnabled ? null : (
            <section className="rounded-xl border border-line bg-panel p-5">
              <h2 className="text-lg font-semibold text-paper">To-do</h2>
              <p className="mt-3 text-mute">
                {goals.some((goal) => goal.isActive && goal.liveAdvice)
                  ? "Your current focus is in Today above."
                  : "No current focus. Pick one from Explore."}
              </p>
              <Link
                href="/explore"
                className="mt-3 inline-block text-brass underline underline-offset-4"
              >
                Open Explore
              </Link>
            </section>
          )}
          <TrackedGoals goals={tracked} />
        </div>
        <div className="flex flex-col gap-4">
          <HitListBuilder />
          {vault ? (
            <VaultBoard
              daily={vault.daily}
              weekly={vault.weekly}
              hasApiKey={Boolean(active?.hasApiKey)}
              initialNow={initialNow}
            />
          ) : (
            <section className="rounded-xl border border-line bg-panel px-4 py-4">
              <h2 className="font-display text-3xl text-paper">Wizard&apos;s Vault</h2>
              <p className="mt-3 text-sm text-mute">
                Choose a profile to load dailies and weeklies.
              </p>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
