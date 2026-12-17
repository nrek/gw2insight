"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { HitListBuilder } from "@/components/hit-list-builder";
import { useState } from "react";
import { HitListCard, type HitGoal } from "@/components/hit-list-card";
import { TrackedGoals, type TrackedGoal } from "@/components/tracked-goals";

export function TodayScreen({
  goal,
  saved,
  tracked = [],
  craftFocus = false,
  featuredFocus = false,
}: {
  goal: HitGoal | null;
  saved?: Record<string, string>;
  tracked?: TrackedGoal[];
  craftFocus?: boolean;
  featuredFocus?: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const next = goal?.steps.find((step) => !step.done) ?? null;
  const doneCount = goal?.steps.filter((step) => step.done).length ?? 0;

  async function changeFocus() {
    if (!goal?.id) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/goals/${goal.id}/active`, { method: "DELETE" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Could not update Active Pursuit.");
        return;
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  if (goal?.id) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4 pt-2">
        {!featuredFocus && (
          <>
            <p className="text-xs tracking-[0.16em] text-brass uppercase">
              {craftFocus ? "Checklist" : "Next"}
            </p>
            <h2 className="font-display text-4xl leading-tight">
              {craftFocus
                ? goal.title
                : next?.group === "Blocked"
                  ? "Review the blocked step"
                  : (next?.title ?? "Everything on this list is checked")}
            </h2>
            <p className="text-fog">
              {doneCount} of {goal.steps.length} checked
            </p>
          </>
        )}
        <button
          type="button"
          onClick={() => void changeFocus()}
          disabled={pending}
          className="min-h-11 w-fit text-left text-brass underline underline-offset-4 disabled:opacity-60"
        >
          Remove from Active Pursuit
        </button>
        {error ? <p className="text-sm text-bad">{error}</p> : null}
        {craftFocus ? (
          <details>
            <summary className="cursor-pointer py-3 text-sm text-brass">
              Saved checklist and history
            </summary>
            <div className="mt-2">
              <HitListCard goal={goal} showGroups />
            </div>
          </details>
        ) : (
          <HitListCard goal={goal} showGroups />
        )}
        <TrackedGoals goals={tracked} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4 pt-3">
      <HitListBuilder saved={saved} />
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link href="/disciplines" className="text-brass underline">
          Level a discipline
        </Link>
        <Link href="/workshop" className="text-brass underline">
          Craft an item
        </Link>
      </div>
      {tracked.length > 0 ? <TrackedGoals goals={tracked} /> : null}
      <Link href="/lists" className="w-fit text-brass underline underline-offset-4">
        Open Hit List
      </Link>
    </div>
  );
}
