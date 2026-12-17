"use client";

import { useEffect, useState } from "react";
import { reconcileMarks, type GuideStep } from "@/lib/guide";

type Props = {
  scope: string;
  steps: GuideStep[];
  observed?: number;
  finish?: string;
  checklist?: boolean;
};

export function StepGuide(props: Props) {
  return <Progress key={props.scope} {...props} />;
}

function Progress({ scope, steps, observed = 0, finish, checklist }: Props) {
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
      {checklist && (
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-line pb-2">
          <h3 className="text-base font-semibold text-paper">Batch checklist</h3>
          <progress
            className="mx-1 h-1.5 min-w-0 flex-1 accent-brass"
            aria-label="Steps checked"
            value={pending.length}
            max={steps.length}
          />
          <span className="tabular-nums text-fog">
            {pending.length} / {steps.length} checked
          </span>
        </div>
      )}
      <div aria-live="polite">
        <p className="text-xs tracking-wide text-brass uppercase">
          {next ? "Next step" : "Steps checked"}
        </p>
        <p className="text-base font-semibold text-paper">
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
            {checklist ? "✓ Mark done" : "Done · What’s next?"}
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
      {checklist && steps.length > 1 && (
        <details className="mt-2 border-t border-line">
          <summary className="cursor-pointer py-2 text-brass">All batch steps</summary>
          <ol className="list-decimal space-y-2 pl-6 marker:tabular-nums">
            {steps.map((step) => (
              <li
                key={step.id}
                aria-current={step === next ? "step" : undefined}
                className={
                  marks[step.id]
                    ? "text-mute line-through"
                    : step === next
                      ? "font-semibold text-brass"
                      : "text-fog"
                }
              >
                {step.title}
              </li>
            ))}
          </ol>
        </details>
      )}
      {previous && (
        <p className="mt-2 text-xs text-mute">
          {checklist ? (
            temporary ? (
              "Saved on this page only"
            ) : (
              "Saved in this browser"
            )
          ) : (
            <>
              {pending.length} marked by you {temporary ? "on this page" : "in this browser"} ·
              Account credit unverified.
            </>
          )}
        </p>
      )}
    </section>
  );
}
