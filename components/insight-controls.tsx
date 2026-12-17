"use client";

import { useEffect, useState } from "react";
import { hitListHref } from "@/lib/hit-list-href";
import { useRouter } from "next/navigation";

export function CopyButton({ value, label = "Copy" }: { value: string | null; label?: string }) {
  const [note, setNote] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        disabled={!value}
        onClick={() => {
          if (!value) return;
          void navigator.clipboard.writeText(value).then(
            () => setNote("Copied"),
            () => setNote("Copy failed"),
          );
        }}
        className="rounded-md border border-line px-2 py-1 text-sm text-paper disabled:opacity-40"
      >
        {label}
      </button>
      {note ? <span className="text-xs text-mute">{note}</span> : null}
      {!value ? (
        <span className="text-xs text-mute">No verified chat link in this catalog row.</span>
      ) : null}
    </span>
  );
}

export function Reveal({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="text-sm text-brass underline"
      >
        {open ? "Hide puzzle solution" : "Reveal puzzle solution"}
      </button>
      {open ? <p className="mt-2 text-sm text-paper">{text}</p> : null}
    </div>
  );
}

export function PinButton({
  kind,
  title,
  payload,
  profileId,
  label,
  openGoal,
}: {
  kind: string;
  title: string;
  payload: unknown;
  profileId?: string;
  label?: string;
  openGoal?: boolean;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const router = useRouter();
  useEffect(() => setReady(true), []);
  if (kind === "craft" && note === "Added")
    return (
      <a href="/lists" className="text-sm text-brass underline">
        View on Hit List →
      </a>
    );
  return (
    <button
      type="button"
      disabled={!ready || busy}
      onClick={() => {
        setBusy(true);
        void fetch("/api/insight/goals", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ kind, title, payload, pinned: true, profileId }),
        })
          .then(async (response) => {
            const body = await response.json().catch(() => null);
            setNote(
              response.ok
                ? kind === "craft"
                  ? "Added"
                  : "Tracking on Home"
                : (body?.error ?? "Could not track"),
            );
            if (response.ok && openGoal && typeof body?.id === "string")
              router.replace(hitListHref(body.id));
            if (response.ok && profileId) router.refresh();
          })
          .catch(() => setNote("Could not pin"))
          .finally(() => setBusy(false));
      }}
      className={
        kind === "craft"
          ? "rounded-md bg-brass px-3 py-2 text-sm font-semibold text-ink disabled:opacity-60"
          : "rounded-md border border-brass px-3 py-1 text-sm text-brass disabled:opacity-60"
      }
    >
      {busy ? "Adding…" : (note ?? label ?? (kind === "craft" ? "Add to Hit List" : "Track goal"))}
    </button>
  );
}
