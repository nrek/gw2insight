"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { HitStep } from "./hit-list-card";

export function nextChecklistStep<T extends HitStep>(steps: T[]) {
  const remaining = steps.filter((step) => !step.done);
  return remaining.find((step) => !step.insight || step.insight.lines.length > 0) ?? remaining[0];
}

export function useChecklist<T extends HitStep>(id: string | undefined, initial: T[] | undefined) {
  const router = useRouter();
  const [steps, setSteps] = useState(initial ?? []);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [advance, setAdvance] = useState<{ id?: string } | null>(null);
  const focus = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    setSteps(initial ?? []);
  }, [initial]);
  useEffect(() => {
    setAdvance(null);
  }, [id]);
  useEffect(() => {
    if (!advance?.id) return;
    const frame = requestAnimationFrame(() => {
      const button = focus.current;
      button?.focus({ preventScroll: true });
      button?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [advance]);

  async function toggle(step: T) {
    if (!id || !step.id) return;
    setPending(step.id);
    setError(null);
    try {
      const response = await fetch(`/api/goals/${id}/steps/${step.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ done: !step.done }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        goal?: { steps: T[] };
      } | null;
      if (!response.ok || !body?.goal) {
        setError(body?.error ?? "Could not update that step.");
        return;
      }
      const updated = body.goal.steps.map((saved) => ({
        ...saved,
        insight: steps.find((current) => current.id === saved.id)?.insight ?? null,
      }));
      setSteps(updated);
      setAdvance(step.done ? null : { id: nextChecklistStep(updated)?.id });
      router.refresh();
    } catch {
      setError("Could not update that step. Try again.");
    } finally {
      setPending(null);
    }
  }
  return { steps, pending, error, setPending, setError, toggle, focus, advance };
}
