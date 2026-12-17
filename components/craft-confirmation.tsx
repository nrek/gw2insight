"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export function CraftConfirmation({
  id,
  revision,
  profileId,
}: {
  id: string;
  revision: string | null;
  profileId: string;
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
            className="flex flex-wrap items-end justify-between gap-2"
          >
            <label className="grid gap-1 text-sm text-mute">
              Rating in game (optional)
              <input
                name="rating"
                type="number"
                min={0}
                max={500}
                step={1}
                disabled={!ready || busy}
                className="w-32 rounded-md border border-line bg-ink px-2 py-1 text-paper"
              />
            </label>
            <button
              type="submit"
              disabled={!ready || busy}
              className="rounded-md bg-brass px-3 py-1 text-sm text-ink disabled:opacity-60"
            >
              {busy ? "Updating…" : "Batch done · Next →"}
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
