"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { StepInsightPanel, type StepInsight } from "@/components/hit-list-card";
import { WikiLink } from "@/components/wiki-link";
import type { ExploreFacet } from "@/lib/explore";

export type ExploreGoal = {
  id: string;
  isActive: boolean;
  steps: {
    id: string;
    title: string;
    detail: string;
    done: boolean;
    insight?: StepInsight | null;
  }[];
};

export function ExploreCard({
  facet,
  goal,
  blocked,
  details,
}: {
  facet: ExploreFacet;
  goal: ExploreGoal | null;
  blocked: string | null;
  details?: {
    name?: string;
    progress?: "partial" | "zero" | "done" | "unknown";
    why: string;
    remains: string;
    next: string;
    benefits: string;
    steps: ExploreFacet["steps"];
  } | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState(goal?.steps ?? []);

  useEffect(() => {
    setSteps(goal?.steps ?? []);
  }, [goal]);

  async function save(focus: boolean) {
    setError(null);
    setPending(focus ? "focus" : "add");
    try {
      const response = await fetch("/api/goals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ facetId: facet.id, focus }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "Could not save that goal.");
        return;
      }
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  async function toggle(step: ExploreGoal["steps"][number]) {
    if (!goal) return;
    setError(null);
    setPending(step.id);
    try {
      const response = await fetch(`/api/goals/${goal.id}/steps/${step.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ done: !step.done }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        goal?: { steps: ExploreGoal["steps"] };
      } | null;
      if (!response.ok || !body?.goal) {
        setError(body?.error ?? "Could not update that step.");
        return;
      }
      setSteps(
        body.goal.steps.map((step) => ({
          ...step,
          insight: steps.find((current) => current.id === step.id)?.insight ?? null,
        })),
      );
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  const planned = goal ? steps : (details?.steps ?? facet.steps);
  const title = details?.name ?? facet.name;
  const inProgress = details?.progress === "partial";
  const wikiTitle =
    facet.id === "vault-note"
      ? "Wizard's Vault"
      : facet.id === "craft-armorsmith-400"
        ? "Armorsmith"
        : title;

  return (
    <article className="rounded-xl border border-line bg-panel p-5">
      <p className="text-xs tracking-[0.16em] text-brass uppercase">{facet.group}</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-4xl text-paper">{title}</h2>
        {inProgress ? <WikiLink title={wikiTitle} /> : null}
      </div>
      <p className="mt-3 text-sm text-fog">Why it surfaced</p>
      <p className="text-paper">{details?.why ?? facet.summary}</p>
      <p className="mt-3 text-sm text-fog">What remains</p>
      <p className="text-paper">{details?.remains ?? "Unknown"}</p>
      <p className="mt-3 text-sm text-fog">Next action</p>
      <p className="flex flex-wrap items-center gap-3 text-paper">
        <span>{details?.next ?? facet.next}</span>
        {inProgress ? <WikiLink title={details?.next ?? facet.next} /> : null}
      </p>
      <p className="mt-3 text-sm text-fog">Who benefits</p>
      <p className="text-paper">{details?.benefits ?? facet.benefit}</p>
      {blocked ? <p className="mt-3 text-sm text-bad">{blocked}</p> : null}
      {error ? <p className="mt-3 text-sm text-bad">{error}</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        {goal ? (
          <p className="rounded-md border border-line px-3 py-2 text-sm text-fog">On Today</p>
        ) : (
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => void save(false)}
            className="rounded-md bg-brass px-3 py-2 text-sm font-semibold text-ink disabled:opacity-60"
          >
            {pending === "add" ? "Adding…" : "Add to Hit List"}
          </button>
        )}
        {goal?.isActive ? (
          <p className="rounded-md border border-brass px-3 py-2 text-sm text-brass">
            Current focus
          </p>
        ) : (
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => void save(true)}
            className="rounded-md border border-brass px-3 py-2 text-sm text-brass disabled:opacity-60"
          >
            {pending === "focus" ? "Updating…" : "Make current focus"}
          </button>
        )}
      </div>
      <ol className="mt-5 border-t border-line">
        {planned.map((step, index) => {
          const saved = "id" in step ? step : null;
          return (
            <li
              key={saved?.id ?? `${step.title}-${index}`}
              className="border-b border-line py-3 last:border-b-0"
            >
              <div className="flex items-start gap-3">
                {saved && goal ? (
                  <button
                    type="button"
                    disabled={pending !== null}
                    aria-pressed={saved.done}
                    aria-label={
                      saved.done ? `Mark not done: ${step.title}` : `Mark done: ${step.title}`
                    }
                    onClick={() => void toggle(saved)}
                    className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-[3px] border border-brass text-xs disabled:opacity-60 ${
                      saved.done ? "bg-brass text-ink" : "bg-transparent text-transparent"
                    }`}
                  >
                    ✓
                  </button>
                ) : null}
                <div className="min-w-0 flex-1">
                  <span
                    className={`block text-paper ${saved?.done ? "line-through opacity-70" : ""}`}
                  >
                    {step.title}
                  </span>
                  {saved?.insight ? (
                    <StepInsightPanel label={step.detail} insight={saved.insight} />
                  ) : step.detail ? (
                    <span className="mt-1 block text-sm text-mute">{step.detail}</span>
                  ) : null}
                </div>
                {inProgress ? <WikiLink title={step.title} /> : null}
              </div>
            </li>
          );
        })}
      </ol>
    </article>
  );
}
