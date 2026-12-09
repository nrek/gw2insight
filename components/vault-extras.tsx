"use client";

import { useState, type ReactNode } from "react";

export function VaultExtras({
  period,
  count,
  children,
}: {
  period: "daily" | "weekly";
  count: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const noun = period === "daily" ? "Dailies" : "Weeklies";
  const hidden = period === "daily" ? "additional dailies" : "additional weeklies";

  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-label={open ? `Hide ${hidden}` : `Show ${hidden}`}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-2 text-sm text-brass"
      >
        <span>
          Additional {noun} ({count})
        </span>
        <Caret up={open} />
      </button>
      {open ? children : null}
    </div>
  );
}

function Caret({ up }: { up: boolean }) {
  return (
    <svg viewBox="0 0 320 512" className="h-4 w-3 shrink-0" aria-hidden>
      <path
        fill="currentColor"
        d={
          up
            ? "M182.6 137.4c-12.5-12.5-32.8-12.5-45.3 0l-128 128c-9.2 9.2-11.9 22.9-6.9 34.9s16.6 19.8 29.6 19.8H288c12.9 0 24.6-7.8 29.6-19.8s2.2-25.7-6.9-34.9l-128-128z"
            : "M137.4 374.6c12.5 12.5 32.8 12.5 45.3 0l128-128c9.2-9.2 11.9-22.9 6.9-34.9s-16.6-19.8-29.6-19.8H32c-12.9 0-24.6 7.8-29.6 19.8s-2.2 25.7 6.9 34.9l128 128z"
        }
      />
    </svg>
  );
}
