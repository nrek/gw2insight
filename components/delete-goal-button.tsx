"use client";

import { useRouter } from "next/navigation";
import { faTrash } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useId, useRef, useState } from "react";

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

  const modal = useRef<HTMLDialogElement>(null);
  const heading = useId();
  async function remove() {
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

    modal.current?.close();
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
        onClick={() => {
          setError(null);
          modal.current?.showModal();
        }}
        className="grid size-11 place-items-center rounded-full text-bad hover:bg-bad/10 disabled:opacity-60"
      >
        <FontAwesomeIcon icon={faTrash} className="size-4" />
      </button>
      <dialog
        ref={modal}
        aria-labelledby={heading}
        onCancel={(e) => {
          if (status === "deleting") e.preventDefault();
        }}
        className="m-auto w-[min(24rem,90vw)] rounded-xl border border-line bg-panel p-6 text-left text-paper shadow-xl backdrop:bg-black/70"
      >
        <h2 id={heading} className="font-display text-2xl break-words">
          Delete “{title}”?
        </h2>
        <p className="mt-2 text-sm text-fog">
          This removes the goal and its checklist from your Hit List. This can’t be undone.
        </p>
        {error && (
          <p role="alert" className="mt-2 text-bad">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            disabled={status !== "idle"}
            onClick={() => modal.current?.close()}
            className="rounded-md border border-line px-4 py-2"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={status !== "idle"}
            onClick={() => void remove()}
            className="rounded-md bg-bad px-4 py-2 font-semibold text-ink"
          >
            {status === "deleting" ? "Deleting…" : "Delete"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
