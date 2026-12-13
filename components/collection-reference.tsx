"use client";

import Link from "next/link";
import { useState } from "react";

export type CollectionReferenceItem = {
  id: number;
  name: string;
  icon?: string | null;
  description?: string | null;
  requirement?: string | null;
  sourceUrl?: string | null;
  objectiveCount: number;
};

export function CollectionReference({
  label,
  collections,
}: {
  label: string;
  collections: CollectionReferenceItem[];
}) {
  const [pending, setPending] = useState<number | null>(null);
  const [tracked, setTracked] = useState<Set<number>>(() => new Set());
  const [error, setError] = useState<string | null>(null);

  async function track(id: number) {
    setPending(id);
    setError(null);
    try {
      const response = await fetch("/api/goals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ facetId: `collection-${id}`, focus: false }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "Could not track this collection.");
        return;
      }
      setTracked((current) => new Set(current).add(id));
    } finally {
      setPending(null);
    }
  }

  return (
    <details className="group relative inline-block align-baseline">
      <summary className="cursor-pointer list-none font-semibold text-brass underline decoration-brass/50 underline-offset-4 [&::-webkit-details-marker]:hidden">
        {label}
      </summary>
      <div className="absolute left-0 z-30 mt-2 hidden w-[min(34rem,calc(100vw-3rem))] rounded-xl border border-brass/50 bg-ink/98 p-4 shadow-2xl group-open:block group-hover:block group-focus-within:block">
        <p className="text-xs tracking-[0.15em] text-brass uppercase">Verified collections</p>
        <p className="mt-1 text-sm text-mute">
          View a regional checklist or add it to your Hit List. Progress remains account-wide.
        </p>
        <ul className="mt-3 grid gap-2">
          {collections.map((collection) => (
            <li
              key={collection.id}
              className="flex items-center gap-3 rounded-lg border border-line p-2"
            >
              {collection.icon ? (
                <img
                  src={collection.icon}
                  alt=""
                  width={40}
                  height={40}
                  className="h-10 w-10 rounded-md"
                />
              ) : (
                <span
                  aria-hidden
                  className="grid h-10 w-10 place-items-center rounded-md border border-line text-brass"
                >
                  ◆
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-paper">{collection.name}</p>
                <p className="text-xs text-mute">
                  {collection.objectiveCount > 0
                    ? `${collection.objectiveCount} objectives`
                    : collection.requirement || "Objective count unavailable"}
                </p>
              </div>
              <Link
                href={`/explore/collection-${collection.id}`}
                className="text-xs text-brass underline"
              >
                View
              </Link>
              <button
                type="button"
                disabled={pending !== null || tracked.has(collection.id)}
                onClick={() => void track(collection.id)}
                className="rounded-md border border-brass px-2 py-1 text-xs text-brass disabled:opacity-60"
              >
                {tracked.has(collection.id)
                  ? "Tracked"
                  : pending === collection.id
                    ? "Adding…"
                    : "Track"}
              </button>
            </li>
          ))}
        </ul>
        {error ? <p className="mt-2 text-xs text-bad">{error}</p> : null}
      </div>
    </details>
  );
}
