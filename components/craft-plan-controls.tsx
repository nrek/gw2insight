"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function SaveCraftPlan({
  title,
  quantity,
  recipeId,
}: {
  title: string;
  quantity: number;
  recipeId: string | null;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <button
      type="button"
      disabled={busy || !title.trim()}
      className="rounded-md bg-brass px-4 py-2 font-semibold text-ink disabled:opacity-50"
      onClick={() => {
        setBusy(true);
        void fetch("/api/insight/goals", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            kind: "craft-plan",
            title: title.trim(),
            pinned: false,
            payload: {
              status: "saved",
              quantity,
              recipeId,
              href: "/crafting",
              summary: `Prepare ${quantity.toLocaleString()} × ${title.trim()}.`,
            },
          }),
        })
          .then(async (response) => {
            const body = await response.json().catch(() => null);
            setNote(response.ok ? "Plan saved" : (body?.error ?? "Could not save plan"));
            if (response.ok) router.refresh();
          })
          .catch(() => setNote("Could not save plan"))
          .finally(() => setBusy(false));
      }}
    >
      {note ?? "Save plan"}
    </button>
  );
}

export function CraftPlanActions({ id, status }: { id: string; status: string }) {
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const change = (next: string) => {
    setBusy(true);
    void fetch("/api/insight/goals", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, status: next }),
    }).finally(() => {
      setBusy(false);
      router.refresh();
    });
  };
  return (
    <div className="flex flex-wrap gap-2 text-xs">
      {status !== "active" ? (
        <button
          disabled={busy}
          onClick={() => change("active")}
          className="rounded border border-brass px-2 py-1 text-brass"
        >
          Resume
        </button>
      ) : (
        <button
          disabled={busy}
          onClick={() => change("saved")}
          className="rounded border border-line px-2 py-1 text-paper"
        >
          Pause
        </button>
      )}
      {status !== "completed" ? (
        <button
          disabled={busy}
          onClick={() => change("completed")}
          className="rounded border border-line px-2 py-1 text-paper"
        >
          Complete
        </button>
      ) : null}
      <button
        disabled={busy}
        onClick={() => change("archived")}
        className="rounded border border-line px-2 py-1 text-mute"
      >
        Archive
      </button>
      <button
        disabled={busy}
        onClick={() => {
          if (!window.confirm("Delete this crafting plan?")) return;
          setBusy(true);
          void fetch("/api/insight/goals", {
            method: "DELETE",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ id }),
          }).finally(() => {
            setBusy(false);
            router.refresh();
          });
        }}
        className="rounded border border-bad/50 px-2 py-1 text-bad"
      >
        Delete
      </button>
    </div>
  );
}
