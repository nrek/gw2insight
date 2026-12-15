"use client";

import { hitListHref } from "@/lib/hit-list-href";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Coins } from "@/components/coins";
import { DeleteGoalButton } from "@/components/delete-goal-button";
import { ItemTip } from "@/components/item-tip";
import { rarityFrame, rarityText } from "@/lib/rarity";

export type InsightLine = {
  itemId: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  method: "craft" | "purchase" | null;
  count: number;
  note: string;
  copper: number | null;
  value: number | null;
};

export type StepInsight = {
  summary: string;
  lines: InsightLine[];
  more: number;
  href: string;
};

export type HitStep = {
  id?: string;
  group?: string;
  title: string;
  detail: string;
  done: boolean;
  insight?: StepInsight | null;
};

export type HitGoal = {
  id?: string;
  title: string;
  currentRating: number | null;
  targetRating: number | null;
  characterName?: string | null;
  ratingReason?: string | null;
  remaining?: number | null;
  nextStep?: string | null;
  example?: boolean;
  steps: HitStep[];
};

const STEP_LINKS: Record<string, string> = {
  "See ingredients and storage locations": "needs",
  "Review shopping list": "shopping",
  "Open recipe checklist": "recipes",
};

export function HitListCard({
  goal,
  showGroups = false,
  detailPage = false,
  embedded = false,
}: {
  goal: HitGoal;
  showGroups?: boolean;
  detailPage?: boolean;
  embedded?: boolean;
}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [steps, setSteps] = useState(goal.steps);

  useEffect(() => {
    setSteps(goal.steps);
  }, [goal]);

  async function toggle(step: HitStep) {
    if (!goal.id || !step.id || goal.example) return;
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
        goal?: { steps: HitStep[] };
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

  const suggested = steps.filter(
    (step) => !step.done && (step.group === "Do now" || step.group === "Get next"),
  );
  const savedId = goal.example ? undefined : goal.id;
  const subtitle = goal.ratingReason
    ? `Rating unavailable. ${goal.ratingReason}`
    : goal.characterName && goal.currentRating !== null && goal.targetRating !== null
      ? `${goal.characterName} · rating ${goal.currentRating} · ${goal.remaining ?? 0} remaining`
      : goal.currentRating === null && goal.targetRating !== null
        ? "Rating unavailable."
        : goal.targetRating === null
          ? "Saved goal"
          : `Current rating ${goal.currentRating} · ${goal.targetRating} target`;

  return (
    <article className={embedded ? "min-w-0" : "rounded-xl border border-line px-4 py-4"}>
      {!embedded && (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 className="font-display text-[1.85rem] leading-tight text-paper">
              {detailPage ? (
                "Next steps"
              ) : savedId ? (
                <Link
                  href={hitListHref(savedId)}
                  className="text-brass underline underline-offset-4"
                >
                  {goal.title}
                </Link>
              ) : (
                goal.title
              )}
            </h2>
          </div>
          <p className="mt-1 text-sm text-fog">{subtitle}</p>
        </>
      )}
      {goal.nextStep ? <p className="mt-1 text-sm text-paper">Next: {goal.nextStep}</p> : null}
      {goal.example ? (
        <p className="mt-1 font-display text-base italic text-mute">Example plan</p>
      ) : null}
      {goal.currentRating !== null &&
      goal.targetRating !== null &&
      goal.currentRating >= goal.targetRating ? (
        <p className="mt-1 text-sm text-brass">
          {goal.characterName
            ? `${goal.characterName} is already at this rating.`
            : "A character is already at this rating."}
        </p>
      ) : null}
      <div className="mt-3 border-t border-line">
        {steps.map((step) => (
          <div key={step.id ?? step.title} className="border-b border-line py-3 last:border-b-0">
            {showGroups && (step === suggested[0] || step === suggested[1]) ? (
              <h3 className="mb-2 font-semibold text-brass">
                {step === suggested[0] ? "Suggested Next" : "Suggested After"}
              </h3>
            ) : showGroups && step.group && step.group !== "Do now" && step.group !== "Get next" ? (
              <p className="mb-1 text-xs tracking-[0.14em] text-brass uppercase">{step.group}</p>
            ) : null}
            <div className="flex items-start gap-3">
              {goal.example || !step.id ? (
                <span
                  className="mt-0.5 h-5 w-5 shrink-0 rounded-[3px] border border-brass"
                  aria-hidden
                />
              ) : (
                <button
                  type="button"
                  aria-pressed={step.done}
                  aria-label={
                    step.done ? `Mark not done: ${step.title}` : `Mark done: ${step.title}`
                  }
                  disabled={pending !== null}
                  onClick={() => void toggle(step)}
                  className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-[3px] border border-brass ${
                    step.done ? "bg-brass text-ink" : "bg-transparent"
                  }`}
                >
                  {step.done ? (
                    <svg viewBox="0 0 12 12" className="h-3 w-3" aria-hidden>
                      <path
                        d="M2 6.2 4.6 8.8 10 3.2"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.6"
                      />
                    </svg>
                  ) : null}
                </button>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[15px] text-paper">{step.title}</p>
                {step.insight ? (
                  <StepInsightPanel label={step.detail} insight={step.insight} />
                ) : goal.id && STEP_LINKS[step.detail] ? (
                  <Link
                    href={`/goals/${goal.id}/${STEP_LINKS[step.detail]}`}
                    className="text-sm text-brass underline underline-offset-4"
                  >
                    {step.detail}
                  </Link>
                ) : step.detail &&
                  step.detail !== "Craft this on the supported route." &&
                  step.detail !== "This discovery is not in the known recipes." ? (
                  <p className="text-sm text-mute">{step.detail}</p>
                ) : null}
              </div>
            </div>
          </div>
        ))}
      </div>
      {error ? <p className="mt-2 text-sm text-bad">{error}</p> : null}
      {savedId && !embedded && (
        <div className="flex justify-end">
          <DeleteGoalButton id={savedId} title={goal.title} backToToday={detailPage} />
        </div>
      )}
    </article>
  );
}

export function StepInsightPanel({ label, insight }: { label: string; insight: StepInsight }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((shown) => !shown)}
        className="text-left text-sm text-brass underline underline-offset-4"
      >
        {label}
      </button>
      <p className="mt-1 text-sm text-fog">{insight.summary}</p>
      {open ? <InsightList insight={insight} /> : null}
    </>
  );
}

function InsightList({ insight }: { insight: StepInsight }) {
  return (
    <div className="mt-2">
      {insight.lines.length === 0 ? null : <InsightLines lines={insight.lines} />}
      {insight.more > 0 ? (
        <p className="mt-2 text-xs text-mute">{insight.more} more on the full list.</p>
      ) : null}
      <Link
        href={insight.href}
        className="mt-2 inline-block text-sm text-brass underline underline-offset-4"
      >
        Open the full list
      </Link>
    </div>
  );
}

export function InsightLines({ lines }: { lines: InsightLine[] }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {lines.map((line) => (
        <li key={`${line.itemId}-${line.note}`} className="py-2">
          <ItemTip
            seed={{
              id: line.itemId,
              name: line.name,
              icon: line.icon,
              rarity: line.rarity,
              value: line.value,
              count: line.count,
              method: line.method,
            }}
            label={line.name}
          >
            <span className="flex w-full items-center gap-3">
              {line.icon ? (
                <img
                  src={line.icon}
                  alt=""
                  width={32}
                  height={32}
                  style={rarityFrame(line.rarity)}
                  className="h-8 w-8 shrink-0 rounded-sm"
                />
              ) : (
                <span className="h-8 w-8 shrink-0 rounded-sm bg-canopy" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-paper" style={rarityText(line.rarity)}>
                  {line.name}
                </span>
                <span className="block text-xs text-mute">
                  {line.note}
                  {line.copper !== null && line.copper > 0 ? (
                    <>
                      {" "}
                      · <Coins copper={line.copper} />
                    </>
                  ) : null}
                </span>
              </span>
              <span className="text-sm text-paper tabular-nums">{line.count}</span>
            </span>
          </ItemTip>
        </li>
      ))}
    </ul>
  );
}
