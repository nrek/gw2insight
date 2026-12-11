"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Recommendation } from "@/lib/recommendations";

export function HitListSuggestions({
  suggestions,
  savedGoalIds,
}: {
  suggestions: Recommendation[];
  savedGoalIds: string[];
}) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<{ facetId: string; message: string } | null>(null);
  const [added, setAdded] = useState<{ id: string; name: string } | null>(null);

  async function add(item: Recommendation) {
    setPending(item.facetId);
    setError(null);
    setAdded(null);
    try {
      const response = await fetch("/api/goals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ facetId: item.facetId, focus: false }),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        goal?: { id: string; title: string };
      } | null;
      if (!response.ok || !body?.goal) {
        setError({
          facetId: item.facetId,
          message: body?.error ?? "Could not add that suggestion.",
        });
        return;
      }

      setAdded({ id: body.goal.id, name: body.goal.title });
      startTransition(() => router.refresh());
    } catch {
      setError({ facetId: item.facetId, message: "Could not add that suggestion. Try again." });
    } finally {
      setPending(null);
    }
  }

  return (
    <details className="rounded-xl border border-line bg-panel p-4">
      <summary className="cursor-pointer font-semibold text-paper">Suggestions</summary>
      {added && savedGoalIds.includes(added.id) ? (
        <p role="status" className="mt-2 text-sm text-fog">
          Added {added.name}.{" "}
          <Link href={`/goals/${added.id}`} prefetch={false} className="text-brass underline">
            Open checklist
          </Link>
        </p>
      ) : null}
      {suggestions.length === 0 ? (
        <p className="mt-2 text-sm text-mute">
          No new suggestions from your current data.{" "}
          <Link href="/explore" className="text-brass underline">
            Browse Explore
          </Link>
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {suggestions.map((item) => (
            <li key={item.facetId} className="py-3 last:pb-0">
              <h3 className="font-semibold text-paper">{item.name}</h3>
              <p className="mt-1 line-clamp-2 text-sm text-mute">{item.why}</p>
              <details className="mt-2 text-sm">
                <summary className="w-fit cursor-pointer text-brass underline underline-offset-4">
                  Read more<span className="sr-only"> about {item.name}</span>
                </summary>
                <div className="mt-2 grid gap-2 text-fog">
                  <p>{item.why}</p>
                  {item.remains !== "Unknown" ? <p>{item.remains}</p> : null}
                  {item.next !== "Unknown" ? (
                    <p>
                      <span className="text-paper">Next:</span> {item.next}
                    </p>
                  ) : null}
                  <p>
                    <span className="text-paper">Benefits:</span> {item.benefits}
                  </p>
                  <ol className="list-decimal space-y-1 pl-5">
                    {item.steps.map((step, index) => (
                      <li key={index}>
                        <span className="text-paper">{step.title}</span>
                        {step.detail ? <> — {step.detail}</> : null}
                      </li>
                    ))}
                  </ol>
                  <button
                    type="button"
                    disabled={pending !== null || refreshing}
                    onClick={() => void add(item)}
                    className="w-fit rounded-md bg-brass px-3 py-2 font-semibold text-ink disabled:opacity-60"
                  >
                    {pending === item.facetId ? "Adding…" : "Add to Hit List"}
                  </button>
                  {error?.facetId === item.facetId ? (
                    <p role="alert" className="text-bad">
                      {error.message}
                    </p>
                  ) : null}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
