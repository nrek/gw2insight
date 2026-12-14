"use client";

import Link from "next/link";
import type { RosterChoice } from "./character-picker";
import type { preparationStep } from "@/lib/first-today";
import { fieldRoot } from "@/lib/field";

export function FirstTodayPreparation({
  step,
  roster,
  selected,
  progress,
  error,
  saveError,
  onRetry,
  onPick,
  onContinue,
}: {
  step: ReturnType<typeof preparationStep>;
  roster: RosterChoice[];
  selected: string | null;
  progress: { done: number; total: number };
  error?: string | null;
  saveError?: boolean;
  onRetry: () => void;
  onPick: (name: string) => void;
  onContinue: () => void;
}) {
  const character =
    roster.find((c) => c.name === selected) ?? (roster.length === 1 ? roster[0] : null);
  const picking = !error && step === "pick";
  const limited = !error && step === "limited";
  const title = error
    ? "We couldn’t finish syncing"
    : {
        reading: "Loading your characters",
        checking: "Checking your account",
        pick: "Where shall we start?",
        building: "Building your Today",
        limited: "Your roster isn’t available",
        ready: "Your Today is ready",
      }[step];
  const detail =
    error ||
    (picking
      ? `Found ${roster.length} characters. Choose one for Today. You can switch anytime.`
      : limited
        ? "We couldn’t find any characters to show. Check your API key’s character permissions or continue with the account data available."
        : character
          ? `Starting with ${character.name}. We’re checking your progress and available activities.`
          : "We’re reading your Guild Wars 2 account. Your first sync may take around 30 seconds.");
  const button = "rounded-md bg-action px-5 py-3 font-semibold text-ink hover:brightness-110";
  return (
    <main className="grid min-h-dvh place-items-center bg-ink px-5 py-12 text-paper">
      <div className="w-full max-w-5xl">
        <div className="relative isolate flex min-h-60 items-center py-8">
          <div
            aria-hidden
            className="absolute inset-y-0 right-0 -z-10 w-full bg-contain bg-right bg-no-repeat opacity-35 sm:w-1/2 sm:opacity-90"
            style={{
              backgroundImage: 'url("' + fieldRoot + '/art/party.webp")',
              maskImage: "linear-gradient(to right,transparent,#000 55%)",
            }}
          />
          <div className="max-w-lg">
            <p className="mb-4 text-xs font-semibold uppercase tracking-[.22em] text-brass">
              GW2 Insight · First steps
            </p>
            <div role="status" aria-atomic="true">
              <h1 className="font-display text-4xl leading-tight text-heading sm:text-5xl">
                {title}
              </h1>
              <p className="mt-3 max-w-md text-pretty text-fog">{detail}</p>
            </div>
            {character && !error && <p className="mt-4 text-selection">{summary(character)}</p>}
            {!picking && !limited && !error && step !== "ready" && (
              <progress
                aria-label="Account sync"
                className="mt-6 h-1 w-full max-w-sm accent-action"
                max={progress.total}
                value={
                  progress.done > 0 && progress.done < progress.total ? progress.done : undefined
                }
              />
            )}
          </div>
        </div>
        {saveError && (
          <p role="alert" className="mb-4 text-bad">
            We couldn’t save that character. Try again or reload to check your profile.
          </p>
        )}
        {picking && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {roster.map((c) => (
              <button
                type="button"
                key={c.name}
                onClick={() => onPick(c.name)}
                className="group flex min-h-28 cursor-pointer items-center justify-between gap-3 rounded-lg border border-line bg-panel p-5 text-left hover:border-action hover:bg-canopy focus-visible:outline-2 focus-visible:outline-focus"
              >
                <span>
                  <strong className="block font-display text-2xl text-heading">{c.name}</strong>
                  <span className="block text-sm text-fog">
                    {[c.level != null && "Level " + c.level, c.profession]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {c.crafting?.length ? (
                    <span className="mt-2 block text-sm text-selection">{ranks(c)}</span>
                  ) : null}
                </span>
                <span aria-hidden className="text-xl text-brass group-hover:text-action">
                  →
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-5">
          {error && (
            <button className={button} onClick={onRetry}>
              Try again
            </button>
          )}
          {limited && (
            <button className={button} onClick={onContinue}>
              Continue to Today
            </button>
          )}
          {step !== "ready" && (
            <Link href="/settings" className="text-sm text-link underline underline-offset-4">
              Account settings
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}

function ranks(c: RosterChoice) {
  return c.crafting?.map((r) => r.discipline + " " + r.rating).join(" · ");
}
function summary(c: RosterChoice) {
  return [c.profession, ranks(c)].filter(Boolean).join(" · ");
}
