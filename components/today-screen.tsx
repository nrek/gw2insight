"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { HitListCard, type HitGoal } from "@/components/hit-list-card";
import { TrackedGoals, type TrackedGoal } from "@/components/tracked-goals";

function goalFromApi(body: {
  id: string;
  title: string;
  currentRating: number | null;
  targetRating: number | null;
  characterName?: string | null;
  ratingReason?: string | null;
  remaining?: number | null;
  nextStep?: string | null;
  steps: { id: string; group: string; title: string; detail: string; done: boolean }[];
}): HitGoal {
  return {
    id: body.id,
    title: body.title,
    currentRating: body.currentRating,
    targetRating: body.targetRating,
    characterName: body.characterName ?? null,
    ratingReason: body.ratingReason ?? null,
    remaining: body.remaining ?? null,
    nextStep: body.nextStep ?? null,
    steps: body.steps.map((step) => ({
      id: step.id,
      group: step.group,
      title: step.title,
      detail: step.detail,
      done: step.done,
    })),
  };
}

export function TodayScreen({
  goal,
  tracked = [],
  craftFocus = false,
  featuredFocus = false,
}: {
  goal: HitGoal | null;
  tracked?: TrackedGoal[];
  craftFocus?: boolean;
  featuredFocus?: boolean;
}) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [override, setOverride] = useState<HitGoal | null | undefined>(undefined);
  const shown = override === undefined ? goal : override;
  const next = shown?.steps.find((step) => !step.done) ?? null;
  const doneCount = shown?.steps.filter((step) => step.done).length ?? 0;

  useEffect(() => {
    if (override && goal?.id === override.id) setOverride(undefined);
    if (override === null && !goal) setOverride(undefined);
  }, [goal, override]);

  async function build(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const field = new FormData(event.currentTarget).get("prompt");
    const text = typeof field === "string" ? field : prompt;
    setError(null);
    setPending(true);
    try {
      const response = await fetch("/api/goals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: text }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        goal?: Parameters<typeof goalFromApi>[0] & { isActive?: boolean; facetId?: string | null };
      } | null;
      if (!response.ok || !body?.goal) {
        setError(body?.error ?? "Could not build that hit list.");
        return;
      }
      setPrompt("");
      if (body.goal.facetId?.startsWith("weapon-")) {
        router.push("/explore/" + body.goal.facetId);
        return;
      }
      if (body.goal.isActive === false) {
        setNotice("Added to Today. The current focus stays.");
      } else {
        setNotice(null);
        setOverride(goalFromApi(body.goal));
      }
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function changeFocus() {
    if (!shown?.id) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch(`/api/goals/${shown.id}/active`, { method: "DELETE" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Could not change focus.");
        return;
      }
      setOverride(null);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  if (shown?.id) {
    return (
      <div className="mx-auto flex w-full max-w-lg flex-col gap-4 pt-2">
        {(!featuredFocus || shown.id !== goal?.id) && (
          <>
            <p className="text-xs tracking-[0.16em] text-brass uppercase">
              {craftFocus ? "Checklist" : "Next"}
            </p>
            <h2 className="font-display text-4xl leading-tight">
              {craftFocus
                ? shown.title
                : next?.group === "Blocked"
                  ? "Review the blocked step"
                  : (next?.title ?? "Everything on this list is checked")}
            </h2>
            <p className="text-fog">
              {doneCount} of {shown.steps.length} checked
            </p>
          </>
        )}
        <button
          type="button"
          onClick={() => void changeFocus()}
          disabled={pending}
          className="min-h-11 w-fit text-left text-brass underline underline-offset-4 disabled:opacity-60"
        >
          Change focus
        </button>
        {error ? <p className="text-sm text-bad">{error}</p> : null}
        {craftFocus ? (
          <details>
            <summary className="cursor-pointer py-3 text-sm text-brass">
              Saved checklist and history
            </summary>
            <div className="mt-2">
              <HitListCard goal={shown} showGroups />
            </div>
          </details>
        ) : (
          <HitListCard goal={shown} showGroups />
        )}
        {notice ? <p className="text-sm text-fog">{notice}</p> : null}
        <TrackedGoals goals={tracked} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4 pt-3">
      <h2 className="font-display text-[2.15rem] leading-tight text-paper">
        What are you working on?
      </h2>
      <form onSubmit={build} className="grid gap-3">
        <input
          name="prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder="Goal or legendary weapon"
          maxLength={160}
          aria-label="What are you working on?"
          className="min-w-0 rounded-md border border-brass/40 bg-transparent px-3 py-3 text-base text-paper outline-none placeholder:text-fog focus:border-brass"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md bg-brass py-3 text-base font-semibold text-ink disabled:opacity-60"
        >
          {pending ? "Building…" : "Build hit list"}
        </button>
      </form>
      {error ? <p className="text-sm text-bad">{error}</p> : null}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link href="/disciplines" className="text-brass underline">
          Level a discipline
        </Link>
        <Link href="/workshop" className="text-brass underline">
          Craft an item
        </Link>
        <Link href="/explore?weapons=1" className="text-brass underline">
          Choose a legendary weapon
        </Link>
      </div>
      {notice ? <p className="text-sm text-fog">{notice}</p> : null}
      {tracked.length > 0 ? <TrackedGoals goals={tracked} /> : null}
      <Link href="/lists" className="w-fit text-brass underline underline-offset-4">
        Open Hit List
      </Link>
    </div>
  );
}
