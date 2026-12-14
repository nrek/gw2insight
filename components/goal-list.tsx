"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DeleteGoalButton } from "@/components/delete-goal-button";

export type ListedGoal = {
  id: string;
  title: string;
  prompt: string;
  isActive: boolean;
  pauseReason?: string | null;
  liveProgress?: string;
  doneCount: number;
  stepCount: number;
};

export function GoalList({ goals }: { goals: ListedGoal[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function focus(goal: ListedGoal) {
    setError(null);
    setPending(goal.id);
    try {
      const response = await fetch(`/api/goals/${goal.id}/active`, { method: "POST" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Could not restore that goal.");
        return;
      }
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {error ? <p className="text-sm text-bad">{error}</p> : null}
      {goals.map((goal) => (
        <article key={goal.id} className="rounded-xl border border-line px-4 py-4">
          <h2 className="font-display text-2xl">{goal.title}</h2>
          <p className="mt-1 text-sm text-mute">
            {goal.liveProgress ??
              (goal.pauseReason === "Complete"
                ? "Complete"
                : `${goal.doneCount} of ${goal.stepCount} checked`)}
            {goal.pauseReason === "Complete"
              ? ""
              : goal.pauseReason
                ? ` · Paused · ${goal.pauseReason}`
                : goal.isActive
                  ? " · Current focus"
                  : ""}
          </p>
          <div className="mt-3 flex flex-wrap gap-4 text-sm">
            <Link href={`/goals/${goal.id}`} className="text-brass underline underline-offset-4">
              Open plan
            </Link>
            {goal.isActive || goal.pauseReason ? null : (
              <button
                type="button"
                disabled={pending !== null}
                onClick={() => void focus(goal)}
                className="text-brass underline underline-offset-4 disabled:opacity-60"
              >
                {pending === goal.id ? "Restoring…" : "Make current focus"}
              </button>
            )}
            <DeleteGoalButton id={goal.id} title={goal.title} />
          </div>
        </article>
      ))}
    </div>
  );
}
