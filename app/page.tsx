import { pickerRoster } from "@/lib/simulation";
import { fieldEnabled } from "@/lib/field";
import { TodayColumns } from "@/components/today-layout";
import { FieldArt, FieldIcon } from "@/components/field-art";
import { SIM_PREFIX } from "@/lib/constants";
import { todayStories } from "@/lib/today-stories";
import { allActivities } from "@/lib/activities";
import { FieldPursuit } from "@/components/field-pursuit";
import Link from "next/link";
import { PinnedCraftCard, SavedCraftCard } from "@/components/craft-batch";
import { savedGoalLinks } from "@/lib/hit-list-href";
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

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ activities?: string }>;
}) {
  const all = fieldEnabled && (await searchParams).activities === "all";
  const active = await getActiveProfile();
  const db = getDb();
  const character = active ? readCharacterContext(db, active.id) : null;
  const activities = all ? allActivities() : active ? readActivityPreferences(db, active.id) : [];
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
  const savedLinks = savedGoalLinks(goals, craft);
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
        }).filter(
          (task) =>
            !vault ||
            (task.destination.href !== "/explore/vault-note" &&
              !goals.some((g) => g.id === task.goalId && g.facetId === "vault-note")),
        ),
        {
          selectedActivities: activities,
          now: new Date(initialNow),
          includeAllWithinReach: fieldEnabled,
          maxItems: fieldEnabled
            ? 6 + goals.filter((goal) => goal.isActive && !goal.pauseReason).length
            : 6,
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
  const remainingPins = otherPins.filter(
    (pin) => !todayItems.some((item) => item.goalId === "insight:" + pin.id),
  );
  const editionKey = [
    active?.id ?? "none",
    character?.characterName ?? "account-wide",
    activities.join(","),
    todayItems.map((item) => item.actionId).join(","),
  ].join(":");
  const focus =
    goals.find((goal) => goal.isActive && !goal.pauseReason && !goal.liveAdvice) ?? null;
  const hit = focus ? await hitFromGoal(db, focus) : null;
  const pursuits = todayStories(goals);
  const craftFocus = Boolean(focus?.discipline && focus.targetRating);
  const checklist = hit && craftFocus ? { ...hit, nextStep: null } : hit;
  const tracked = goals
    .filter((goal) => !goal.isActive && !goal.pauseReason && !goal.liveAdvice)
    .map((goal) => ({
      id: goal.id,
      title: goal.title,
      doneCount: goal.steps.filter((step) => step.done).length,
      stepCount: goal.steps.length,
    }));
  const featuredFocus = fieldEnabled && focus != null;
  const focusPin =
    focus && craftFocus && focus.characterName
      ? craft.find((goal) => {
          const request = readCraftPin(goal)?.request;
          return (
            request?.intent === "level" &&
            request.actor === focus.characterName &&
            request.discipline === focus.discipline &&
            request.target === focus.targetRating
          );
        })
      : undefined;
  const featuredCraft = featuredFocus && craftFocus && focus.characterName;
  const otherCraft = featuredCraft ? craft.filter((goal) => goal !== focusPin) : craft;
  const showFocusBatch = focus && craftFocus && focus.characterName && !focusPin && !featuredCraft;
  const hasCrafting = otherCraft.length > 0 || showFocusBatch;
  const crafting = (
    <div className="grid gap-3">
      {otherCraft.slice(0, 4).map((goal) => (
        <PinnedCraftCard key={goal.id} db={db} goal={goal} />
      ))}
      {showFocusBatch ? <SavedCraftCard db={db} goal={focus} /> : null}
      {otherCraft.length > 4 ? (
        <Link href="/lists" className="text-sm text-brass underline">
          All pinned craft goals
        </Link>
      ) : null}
    </div>
  );
  if (fieldEnabled && active) {
    const paused = goals.some((g) => g.pauseReason && !pursuits.includes(g));
    const story = (goal: (typeof goals)[number] | null, lead = false) => (
      <FieldPursuit
        key={goal?.id ?? "empty"}
        db={db}
        goal={goal}
        lead={lead}
        paused={paused}
        connected={active.hasApiKey}
        simulated={active.id.startsWith(SIM_PREFIX)}
        lastSync={freshness?.succeededAt}
        task={todayItems.find((item) => item.goalId === goal?.id)}
      />
    );
    const others = pursuits.slice(1);
    const extraItems = todayItems.filter((item) => !pursuits.some((g) => g.id === item.goalId));
    return (
      <div className="ty-page" key={active.id}>
        {character?.selectionNotice && <p role="status">{character.selectionNotice}</p>}
        {story(pursuits[0] ?? null, true)}
        <TodayColumns
          stories={
            others.length ? (
              <>
                {others.slice(0, 2).map((g) => story(g))}
                {others.length > 2 && (
                  <details className="ty-rest">
                    <summary>More pursuits ({others.length - 2})</summary>
                    {others.slice(2).map((g) => story(g))}
                  </details>
                )}
              </>
            ) : null
          }
          vault={
            vault ? (
              <VaultBoard
                compact
                profileId={active.id}
                daily={vault.daily}
                weekly={vault.weekly}
                hasApiKey={active.hasApiKey}
                initialNow={initialNow}
              />
            ) : (
              <p>Vault unavailable</p>
            )
          }
        />
        <Link href="/world" className="ty-travel">
          <h2>
            Explore Tyria <FieldIcon name="arrow" />
          </h2>
          <FieldArt responsive name="coast" slot="strip" />
        </Link>
        <div id="goal-tools">
          <HitListBuilder saved={savedLinks} today />
          <details>
            <summary>Saved checklist and history</summary>
            {checklist ? (
              <TodayScreen
                goal={checklist}
                saved={savedLinks}
                tracked={tracked}
                featuredFocus
                craftFocus={false}
              />
            ) : (
              <TrackedGoals goals={tracked} />
            )}
            <div className="ty-links">
              <Link href="/lists">Open Hit List</Link>
              <Link href="/disciplines">Level a discipline</Link>
              <Link href="/workshop">Craft an item</Link>
            </div>
          </details>
        </div>
        {hasCrafting && crafting}
        {remainingPins.length > 0 && (
          <ul aria-label="Pinned goals">
            {remainingPins.map((pin) => {
              const payload = pin.payload as { href?: string; summary?: string } | null;
              return (
                <li key={pin.id}>
                  <Link href={payload?.href || "/lists"}>{pin.title}</Link>
                  {payload?.summary && <p>{payload.summary}</p>}
                </li>
              );
            })}
          </ul>
        )}
        <TodayEdition
          items={extraItems}
          panels={[]}
          mobilePanels={null}
          editionKey={editionKey}
          profileName={active.name}
          characterName={character?.characterName ?? null}
          roster={[]}
          freshness={freshness?.succeededAt ?? null}
          limitedEvidence={Boolean(freshness?.problems.length)}
        />
      </div>
    );
  }
  const panels = [
    vault && (
      <VaultBoard
        profileId={active?.id}
        daily={vault.daily}
        weekly={vault.weekly}
        hasApiKey={Boolean(active?.hasApiKey)}
        initialNow={initialNow}
      />
    ),
    checklist &&
      (craftFocus ? (
        <details className="app-frame p-4">
          <summary className="cursor-pointer text-sm text-brass">
            Saved checklist and history
          </summary>
          <div className="mt-2">
            <HitListCard goal={checklist} showGroups />
          </div>
        </details>
      ) : (
        <HitListCard goal={checklist} showGroups />
      )),
    <HitListBuilder key="builder" saved={savedLinks} />,
    hasCrafting && crafting,
    remainingPins.length > 0 && (
      <ul aria-label="Pinned goals" className="grid gap-2 app-frame p-5 text-sm">
        {remainingPins.slice(0, 4).map((goal) => {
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
    ),
    tracked.length > 0 && <TrackedGoals key="tracked" goals={tracked} />,
  ];
  const mobilePanels = (
    <div className="grid gap-4 @min-[52rem]/workspace:hidden">
      <TodayScreen
        saved={savedLinks}
        key={editionKey}
        goal={checklist}
        tracked={tracked}
        craftFocus={craftFocus}
        featuredFocus={featuredFocus}
      />
      {hasCrafting ? crafting : null}
      {vault ? (
        <div className="mx-auto w-full max-w-lg">
          <VaultBoard
            profileId={active?.id}
            daily={vault.daily}
            weekly={vault.weekly}
            hasApiKey={Boolean(active?.hasApiKey)}
            initialNow={initialNow}
          />
        </div>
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
          <TodayEdition
            key={editionKey}
            items={
              fieldEnabled
                ? todayItems.filter((item) => !pursuits.some((g) => g.id === item.goalId))
                : todayItems
            }
            panels={panels}
            mobilePanels={mobilePanels}
            editionKey={editionKey}
            profileName={active.name}
            characterName={character?.characterName ?? null}
            roster={active && character ? pickerRoster(getDb(), active.id, character.roster) : []}
            freshness={freshness?.succeededAt ?? null}
            limitedEvidence={Boolean(freshness?.problems.length)}
          />
        </div>
      ) : (
        <div className="hidden @min-[52rem]/workspace:block">
          <HitListBuilder saved={savedLinks} />
        </div>
      )}
      {!active && mobilePanels}
    </>
  );
}
