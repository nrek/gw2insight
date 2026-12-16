"use client";

import { useEffect, useState } from "react";
import { reconcileMarks, type GuideStep } from "@/lib/guide";

type Props = {
  scope: string;
  steps: GuideStep[];
  observed?: number;
  finish?: string;
};

export function StepGuide(props: Props) {
  return <Progress key={props.scope} {...props} />;
}

function Progress({ scope, steps, observed = 0, finish }: Props) {
  const key = "gw2:guide:" + scope;
  const ids = JSON.stringify(steps.map((s) => s.id));
  const [marks, setMarks] = useState<Record<string, number>>({});
  const [temporary, setTemporary] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(key);
      const current = reconcileMarks(JSON.parse(ids), JSON.parse(saved || "{}") ?? {}, observed);
      setMarks(current);
      if (saved) localStorage.setItem(key, JSON.stringify(current));
    } catch {
      setTemporary(true);
    }
  }, [key, ids, observed]);

  function save(next: Record<string, number>) {
    setMarks(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setTemporary(true);
    }
  }

  const pending = steps.filter((step) => marks[step.id]);
  const next = steps.find((step) => !marks[step.id]);
  const previous = pending.sort((a, b) => marks[a.id] - marks[b.id]).at(-1);
  if (!steps.length) return null;
  return (
    <section className="my-3 rounded-lg border border-brass/40 bg-brass/5 p-3 text-sm">
      <div aria-live="polite">
        <p className="text-xs tracking-wide text-brass uppercase">
          {next ? "Next step" : "Steps checked"}
        </p>
        <p className="font-medium text-paper">
          {next?.title ?? finish ?? "Refresh account data to check for remaining steps."}
        </p>
        {next?.detail && <p className="break-words text-mute">{next.detail}</p>}
        {next?.url && (
          <a className="text-brass underline" href={next.url} target="_blank" rel="noreferrer">
            Sources and locations ↗
          </a>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {next && (
          <button
            type="button"
            className="rounded-md bg-brass px-3 py-2 font-semibold text-ink"
            onClick={() => save({ ...marks, [next.id]: Date.now() })}
          >
            Done · What’s next?
          </button>
        )}
        {previous && (
          <button
            type="button"
            className="text-brass underline"
            onClick={() => {
              const updated = { ...marks };
              delete updated[previous.id];
              save(updated);
            }}
          >
            Undo {previous.title}
          </button>
        )}
      </div>
      {previous && (
        <p className="mt-2 text-xs text-mute">
          {pending.length} marked by you {temporary ? "on this page" : "in this browser"} · Account
          credit unverified.
        </p>
      )}
    </section>
  );
}
