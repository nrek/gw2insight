import Link from "next/link";
import { PinnedCraftCard, SavedCraftCard } from "@/components/craft-batch";
import { HitListBuilder } from "@/components/hit-list-builder";
import { HitListCard } from "@/components/hit-list-card";
import { TodayScreen } from "@/components/today-screen";
import { TrackedGoals } from "@/components/tracked-goals";
import { VaultBoard } from "@/components/vault-board";
import { getDb } from "@/lib/db";
import { readActivityPreferences } from "@/lib/activities";
import { listGoals } from "@/lib/goals";
import { hitFromGoal } from "@/lib/hit-goal";
import { listInsightGoals } from "@/lib/insight/goals";
import { readCraftPin } from "@/lib/insight/craft-goals";
import { getActiveProfile } from "@/lib/session";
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
  const pinned = active ? listInsightGoals(db, active.id).filter((goal) => goal.pinned) : [];
  const craft = pinned.filter(readCraftPin);
  const otherPins = pinned.filter((goal) => !readCraftPin(goal));
  const focus = goals.find((goal) => goal.isActive) ?? null;
  const hit = focus ? await hitFromGoal(db, focus) : null;
  const craftFocus = Boolean(focus?.discipline && focus.targetRating);
  const checklist = hit && craftFocus ? { ...hit, nextStep: null } : hit;
  const tracked = goals
    .filter((goal) => goal.id !== focus?.id)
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
  const wishlistHitList =
    wishlistTasks.length > 0 ? (
      <section className="rounded-xl border border-line bg-panel p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-paper">Wishlist next steps</h2>
          <Link href="/wishlist" className="text-sm text-brass underline">
            Open Wishlist
          </Link>
        </div>
        <ul className="mt-3 grid gap-3">
          {wishlistTasks.map((task) => (
            <li key={task.goalId} className="rounded-lg border border-line p-3">
              <Link href={task.href} className="font-medium text-brass underline">
                {task.title}
              </Link>
              <p className="mt-1 text-sm text-mute">{task.detail}</p>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  return (
    <>
      <div className="md:hidden">
        {vault ? (
          <div className="mx-auto mb-4 max-w-lg">
            <VaultBoard
              daily={vault.daily}
              weekly={vault.weekly}
              hasApiKey={Boolean(active?.hasApiKey)}
              initialNow={initialNow}
            />
          </div>
        ) : null}
        {crafting}
        {wishlistHitList}
        <TodayScreen goal={checklist} tracked={tracked} craftFocus={craftFocus} />
      </div>
      <div className="hidden grid-cols-2 items-start gap-4 pt-[100px] md:grid">
        <div className="flex flex-col gap-4">
          <section className="rounded-xl border border-line bg-panel p-5">
            <h2 className="text-lg font-semibold text-paper">Item search</h2>
            <form action="/workshop" className="mt-4 grid gap-2 text-sm text-mute">
              <input type="hidden" name="view" value="bags" />
              <label>
                <span className="sr-only">Item search</span>
                <input
                  name="q"
                  placeholder="Search items..."
                  className="w-full rounded-md border border-line bg-ink px-3 py-2 text-base text-paper outline-none focus:border-brass"
                />
              </label>
              Search this profile&apos;s bags, bank, materials, and shared inventory.
            </form>
          </section>
          {hasCrafting ? crafting : null}
          {wishlistHitList}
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
          ) : (
            <section className="rounded-xl border border-line bg-panel p-5">
              <h2 className="text-lg font-semibold text-paper">To-do</h2>
              <p className="mt-3 text-mute">No current focus. Pick one from Explore.</p>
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
