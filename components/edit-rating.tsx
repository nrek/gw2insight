"use client";

import { faPencil } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export function EditRating({ id, title, rating }: { id: string; title: string; rating: number }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(targetRating: number) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/goals/" + encodeURIComponent(id), {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targetRating }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setError(result.error ?? "Could not update this goal.");
        return;
      }
      dialog.current?.close();
      router.refresh();
    } catch {
      setError("Could not update this goal. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        aria-label={"Edit goal: " + title}
        title="Edit goal"
        className="absolute right-1 top-1 grid size-11 place-items-center rounded-md text-brass hover:bg-brass/10"
        onClick={() => {
          setError("");
          const field = dialog.current?.querySelector("input");
          if (field) field.value = String(rating);
          dialog.current?.showModal();
          field?.select();
        }}
      >
        <FontAwesomeIcon icon={faPencil} className="size-4" />
      </button>
      <dialog
        ref={dialog}
        aria-label="Edit goal"
        className="m-auto w-80 max-w-[92vw] rounded-xl border border-line bg-panel p-5 text-paper backdrop:bg-black/70"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save(Number(new FormData(event.currentTarget).get("rating")));
          }}
        >
          <h3 className="font-display text-2xl">Edit goal</h3>
          <p className="text-sm text-fog">{title}</p>
          <label className="mt-4 block text-sm">
            Target rating (1–500)
            <input
              required
              type="number"
              name="rating"
              min={1}
              max={500}
              step={1}
              defaultValue={rating}
              className="mt-1 block w-full rounded-md border border-line bg-ink p-2 text-paper"
            />
          </label>
          {error && (
            <p role="alert" className="mt-2 text-sm text-bad">
              {error}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-4 text-sm">
            <button type="button" onClick={() => dialog.current?.close()} disabled={busy}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-brass px-4 py-2 font-semibold text-ink"
            >
              {busy ? "Saving…" : "Save goal"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
