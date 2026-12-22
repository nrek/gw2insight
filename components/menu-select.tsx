"use client";

import { useEffect, useId, useRef, useState } from "react";

export type MenuOption = { value: string; label: string; detail?: string };

function optionLabel(option: MenuOption) {
  return option.detail ? (
    <span className="grid min-w-0 text-left leading-tight">
      <strong className="truncate font-semibold">{option.label}</strong>
      <span className="text-xs text-fog">{option.detail}</span>
    </span>
  ) : (
    option.label
  );
}

export function MenuSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: MenuOption[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  const current = options.find((option) => option.value === value) ?? options[0] ?? null;

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        root.current?.querySelector("button")?.focus();
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative min-w-0">
      <button
        type="button"
        aria-label={current?.detail ? `${label}: ${current.label}, ${current.detail}` : label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled || options.length === 0}
        onClick={() => setOpen((shown) => !shown)}
        className="flex max-w-full items-center gap-2 rounded-full border border-line bg-ink px-2 py-1.5 text-sm text-paper outline-none focus:border-brass disabled:opacity-60 sm:gap-4 sm:px-4"
      >
        <span className="min-w-0 truncate">{current ? optionLabel(current) : "Choose"}</span>
        <svg viewBox="0 0 12 8" aria-hidden className="h-2 w-3 shrink-0 text-fog">
          <path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      {open ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={label}
          className="absolute right-0 z-20 mt-2 min-w-full max-h-[55dvh] overflow-y-auto overscroll-contain rounded-md border border-line bg-overlay py-1 shadow-lg"
        >
          {options.map((option) => {
            const selected = option.value === current?.value;
            return (
              <li key={option.value} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setOpen(false);
                    root.current?.querySelector("button")?.focus();
                    if (option.value !== current?.value) onChange(option.value);
                  }}
                  className={`block w-full px-4 py-2 text-left text-sm whitespace-nowrap ${
                    selected ? "bg-canopy text-brass" : "text-paper hover:bg-canopy"
                  }`}
                >
                  {optionLabel(option)}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
