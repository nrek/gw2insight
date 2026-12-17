"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export function CraftConfirmation({
  id,
  revision,
  profileId,
  discipline,
  estimatedLevel,
}: {
  id: string;
  revision: string | null;
  profileId: string;
  discipline: string;
  estimatedLevel?: number | null;
}) {
  const router = useRouter();
  const controls = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => setReady(true), []);

  async function submit(rating?: string) {
    setBusy(true);
    setNote("");
    try {
      if (rating !== undefined && revision) {
        const saved = await fetch(`/api/insight/goals/${id}/confirm`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            profileId,
            revision,
            rating: rating !== "" ? Number(rating) : null,
          }),
        });
        if (!saved.ok) {
          setNote((await saved.json().catch(() => null))?.error ?? "Could not confirm the batch.");
          router.refresh();
          return;
        }
        setConfirmed(true);
        const plan = controls.current?.closest("article");
        plan?.focus({ preventScroll: true });
        plan?.scrollIntoView({ block: "start" });
        setNote("Batch recorded · updating your next step…");
        router.refresh();
        void fetch("/api/sync", {
          method: "POST",
          headers: { "x-expected-profile": profileId },
        })
          .then(() => router.refresh())
          .catch(() => undefined);
        return;
      }
      const refreshed = await fetch("/api/sync", {
        method: "POST",
        headers: { "x-expected-profile": profileId },
      });
      setNote(
        refreshed.ok
          ? "Sync checked. ArenaNet may take time to report changes."
          : "Could not refresh right now.",
      );
      router.refresh();
    } catch {
      setNote("Connection interrupted. You can safely retry.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={controls} className="mt-3 space-y-2">
      {confirmed ? null : !revision ? (
        <button
          type="button"
          disabled={!ready || busy}
          onClick={() => void submit()}
          className="rounded-md border border-brass px-3 py-1 text-sm text-brass disabled:opacity-60"
        >
          Refresh from ArenaNet
        </button>
      ) : (
        <div className="rounded-lg border border-brass/30 bg-brass/5 p-3">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit(String(new FormData(event.currentTarget).get("rating") ?? ""));
            }}
            className="flex flex-wrap items-center gap-3"
          >
            <label className="flex flex-wrap items-center gap-2 text-sm text-paper">
              <span>
                {discipline} level after this batch <span className="text-mute">(optional)</span>
              </span>
              <input
                name="rating"
                type="number"
                placeholder={estimatedLevel != null ? `e.g. ${estimatedLevel}` : undefined}
                min={0}
                max={500}
                step={1}
                disabled={!ready || busy}
                className="min-h-11 w-28 rounded-md border border-line bg-ink px-2 py-1 text-paper placeholder:text-mute"
              />
            </label>
            <button
              type="submit"
              disabled={!ready || busy}
              className="min-h-11 rounded-md bg-brass px-4 py-2 text-sm font-medium text-ink disabled:opacity-60"
            >
              {busy ? "Updating…" : "Mark batch complete"}
            </button>
          </form>
        </div>
      )}
      <p role="status" className="text-sm text-mute">
        {note}
      </p>
    </div>
  );
}
