"use client";

import { hitListHref } from "@/lib/hit-list-href";
import Link from "next/link";
import { useChecklist, nextChecklistStep } from "./use-checklist";
import { useEffect, useState } from "react";
import { Coins } from "@/components/coins";
import { EditRating } from "@/components/edit-rating";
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
  collapsible = false,
}: {
  goal: HitGoal;
  showGroups?: boolean;
  detailPage?: boolean;
  embedded?: boolean;
  collapsible?: boolean;
}) {
  const { steps, pending, error, toggle, focus, advance } = useChecklist(
    goal.example ? undefined : goal.id,
    goal.steps,
  );
  const Container = collapsible ? "details" : "section";
  const Header = collapsible ? "summary" : "div";
  const checked = steps.filter((step) => step.done).length;
  const candidate = nextChecklistStep(steps);
  const suggested =
    showGroups && candidate && (!candidate.insight || candidate.insight.lines.length)
      ? candidate
      : null;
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
    <article className={embedded ? "min-w-0" : "relative rounded-xl border border-line px-4 py-4"}>
      {!embedded && (
        <>
          {savedId && goal.targetRating != null && (
            <EditRating id={savedId} title={goal.title} rating={goal.targetRating} />
          )}
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pr-9">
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
      {steps.length > 0 && (
        <Container className="my-3 rounded-lg border border-line bg-ink/20">
          <Header
            className={collapsible ? "cursor-pointer px-3 py-3 text-brass" : "px-3 py-2 text-paper"}
          >
            <span className="font-semibold">{embedded ? "Saved checklist" : "Checklist"}</span>
            <span aria-live="polite" className="ml-3 inline-block text-sm tabular-nums text-fog">
              {checked} / {steps.length} checked
            </span>
          </Header>
          <ul className="divide-y divide-line border-t border-line">
            {steps.map((step) => (
              <li key={step.id ?? step.title} className={step === suggested ? "bg-brass/5" : ""}>
                <div className="flex items-start pr-3 py-1">
                  {goal.example || !step.id ? (
                    <span className="grid size-11 shrink-0 place-items-center" aria-hidden>
                      <span className="size-5 rounded border border-line" />
                    </span>
                  ) : (
                    <button
                      type="button"
                      ref={advance?.id === step.id ? focus : undefined}
                      aria-pressed={step.done}
                      aria-label={
                        step.done ? `Mark not done: ${step.title}` : `Mark done: ${step.title}`
                      }
                      disabled={pending !== null}
                      onClick={() => void toggle(step)}
                      className="group grid scroll-my-24 size-11 shrink-0 place-items-center disabled:opacity-60"
                    >
                      <span
                        aria-hidden
                        className={`grid size-5 place-items-center rounded border border-brass group-hover:ring-2 group-hover:ring-brass/30 ${step.done ? "bg-brass text-ink" : "text-brass"}`}
                      >
                        {step.done ? "✓" : null}
                      </span>
                    </button>
                  )}
                  <div className="min-w-0 flex-1 py-2.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <p
                        className={step.done ? "text-mute line-through" : "font-medium text-paper"}
                      >
                        {step.title}
                      </p>
                      {step === suggested ? (
                        <span className="text-xs font-semibold uppercase tracking-wide text-brass">
                          Next
                        </span>
                      ) : showGroups &&
                        !step.done &&
                        step.group &&
                        step.group !== "Do now" &&
                        step.group !== "Get next" ? (
                        <span className="text-xs text-fog">{step.group}</span>
                      ) : null}
                    </div>
                    {step.insight ? (
                      <StepInsightPanel
                        reveal={advance ? advance.id === step.id : undefined}
                        label={step.detail}
                        insight={step.insight}
                      />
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
              </li>
            ))}
          </ul>
        </Container>
      )}
      <p role="status" className={candidate ? "sr-only" : "text-sm text-brass"}>
        {advance && (candidate ? "Next: " + candidate.title : "Checklist complete")}
      </p>
      {error ? <p className="mt-2 text-sm text-bad">{error}</p> : null}
      {savedId && !embedded && (
        <div className="flex justify-end">
          <DeleteGoalButton id={savedId} title={goal.title} backToToday={detailPage} />
        </div>
      )}
    </article>
  );
}

export function StepInsightPanel({
  label,
  insight,
  reveal,
}: {
  label: string;
  insight: StepInsight;
  reveal?: boolean;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (reveal !== undefined) setOpen(reveal);
  }, [reveal]);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
        <p className="text-fog">{insight.summary}</p>
        {insight.lines.length ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((shown) => !shown)}
            className="text-left text-brass underline underline-offset-4"
          >
            {open ? "Hide details" : label}
          </button>
        ) : (
          <Link href={insight.href} className="text-brass underline underline-offset-4">
            {label}
          </Link>
        )}
      </div>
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
