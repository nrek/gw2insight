"use client";

import { useId, useState, type ReactNode } from "react";

export function BalanceFilters({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <aside className="min-w-0 rounded-xl border border-line bg-panel p-4 lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1 lg:max-h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] lg:overflow-y-auto xl:max-h-[calc(100dvh-2rem)]">
      <button
        type="button"
        className="w-full rounded-md border border-line px-3 py-2 text-sm text-brass lg:hidden"
        aria-controls={id}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide filters" : "Sort & filter"}
      </button>
      <div id={id} className={open ? "mt-4 lg:mt-0" : "hidden lg:block"}>
        {children}
      </div>
    </aside>
  );
}
