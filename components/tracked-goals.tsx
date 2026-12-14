"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DeleteGoalButton } from "@/components/delete-goal-button";

export type TrackedGoal = {
  id: string;
  title: string;
  doneCount: number;
  stepCount: number;
};

export function TrackedGoals({ goals }: { goals: TrackedGoal[] }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (goals.length === 0) return null;

  async function focus(id: string) {
    setError(null);
    setPending(id);
    try {
      const response = await fetch(`/api/goals/${id}/active`, { method: "POST" });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "Could not update Active Pursuit.");
        return;
      }
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="rounded-xl border border-line px-4 py-4">
      <h2 className="text-sm tracking-[0.16em] text-brass uppercase">On your Hit List</h2>
      {error ? <p className="mt-2 text-sm text-bad">{error}</p> : null}
      <ul className="mt-2">
        {goals.map((goal) => (
          <li
            key={goal.id}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-line py-2"
          >
            <div className="min-w-0">
              <a
                href={`/lists?goal=${goal.id}#goal-${goal.id}`}
                className="text-brass underline underline-offset-4"
              >
                {goal.title}
              </a>
              <p className="text-xs text-mute">
                {goal.doneCount} of {goal.stepCount} checked
              </p>
            </div>
            <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
              <button
                type="button"
                disabled={pending !== null}
                onClick={() => void focus(goal.id)}
                className="text-sm text-brass underline underline-offset-4 disabled:opacity-60"
              >
                {pending === goal.id ? "Updating…" : "Add to Active Pursuit"}
              </button>
              <DeleteGoalButton id={goal.id} title={goal.title} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
