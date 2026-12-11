"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function DeleteGoalButton({
  id,
  title,
  backToToday = false,
}: {
  id: string;
  title: string;
  backToToday?: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "deleting" | "deleted">("idle");
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm(`Delete “${title}” and its checklist? This can’t be undone.`)) return;
    setError(null);
    setStatus("deleting");

    try {
      const response = await fetch(`/api/goals/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Could not delete that goal.");
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not delete that goal.");
      setStatus("idle");
      return;
    }

    setStatus("deleted");
    if (backToToday) window.location.replace("/");
    else router.refresh();
  }

  return (
    <div>
      <button
        type="button"
        aria-label={`Delete ${title}`}
        disabled={status !== "idle"}
        onClick={() => void remove()}
        className="text-sm text-bad underline underline-offset-4 disabled:opacity-60"
      >
        {status === "deleting" ? "Deleting…" : status === "deleted" ? "Deleted" : "Delete"}
      </button>
      {error ? (
        <p role="alert" className="mt-1 text-sm text-bad">
          {error}
        </p>
      ) : null}
    </div>
  );
}
