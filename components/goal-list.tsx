"use client";

import { hitListHref } from "@/lib/hit-list-href";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { EditRating } from "@/components/edit-rating";
import { DeleteGoalButton } from "@/components/delete-goal-button";

export type ListedGoal = {
  id: string;
  title: string;
  prompt: string;
  targetRating?: number | null;
  isActive: boolean;
  pauseReason?: string | null;
  liveProgress?: string;
  next?: string;
  destination: { href: string; label: string };
  doneCount: number;
  stepCount: number;
};

export function GoalList({
  goals,
  selected,
  children,
}: {
  goals: ListedGoal[];
  selected?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const expanded = useRef<HTMLElement>(null);
  // The fragment may arrive before Next has streamed the expanded article.
  useEffect(() => {
    const card = expanded.current;
    if (!selected || !card || window.location.hash !== "#" + card.id) return;
    const frame = requestAnimationFrame(() => card.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [selected]);
  const activeCount = goals.filter((goal) => goal.isActive).length;
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function focus(goal: ListedGoal) {
    setError(null);
    setPending(goal.id);
    try {
      const response = await fetch(`/api/goals/${goal.id}/active`, {
        method: goal.isActive ? "DELETE" : "POST",
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Could not update Active Pursuit.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not update Active Pursuit. Please retry.");
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-mute">
        <span className="font-semibold text-brass">Active Pursuit · {activeCount}/4</span>
        {activeCount === 4 ? " · The next pursuit replaces the oldest." : null}
      </p>
      {error ? <p className="text-sm text-bad">{error}</p> : null}
      {goals.map((goal) => (
        <article
          ref={selected === goal.id ? expanded : undefined}
          id={"goal-" + goal.id}
          key={goal.id}
          className="relative scroll-mt-24 app-panel px-4 pt-4 pb-2"
        >
          {goal.targetRating != null && (
            <EditRating id={goal.id} title={goal.title} rating={goal.targetRating} />
          )}
          <h2 className="pr-9 font-display text-2xl">
            <Link
              scroll={selected !== goal.id}
              aria-expanded={selected === goal.id}
              href={selected === goal.id ? "/lists" : hitListHref(goal.id)}
              className="flex items-center gap-3 text-paper"
            >
              <span aria-hidden className="w-3 shrink-0 text-base text-brass">
                {selected === goal.id ? "▾" : "▸"}
              </span>
              {goal.title}
            </Link>
          </h2>
          <p className="mt-1 pl-6 text-sm text-mute">
            {goal.liveProgress ??
              (goal.pauseReason === "Complete"
                ? "Complete"
                : `${goal.doneCount} of ${goal.stepCount} checked`)}
            {goal.pauseReason === "Complete"
              ? ""
              : goal.pauseReason
                ? ` · Paused · ${goal.pauseReason}`
                : goal.isActive
                  ? " · Active Pursuit"
                  : ""}
          </p>
          {goal.next && (
            <p className="mt-2 text-sm text-paper">
              {goal.next}{" "}
              <Link className="inline-block py-2 text-brass underline" href={goal.destination.href}>
                {goal.destination.label === "View on Hit List"
                  ? "Open checklist"
                  : goal.destination.label}
              </Link>
            </p>
          )}
          {selected === goal.id && <div className="mt-4">{children}</div>}
          <div className="mt-2 flex items-center gap-3 text-sm">
            {!goal.isActive && goal.pauseReason ? null : (
              <button
                type="button"
                disabled={pending !== null}
                onClick={() => void focus(goal)}
                className="text-brass underline underline-offset-4 disabled:opacity-60"
              >
                {pending === goal.id
                  ? "Updating…"
                  : goal.isActive
                    ? "Remove from Active Pursuit"
                    : "Add to Active Pursuit"}
              </button>
            )}
            <div className="ml-auto">
              <DeleteGoalButton id={goal.id} title={goal.title} />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
