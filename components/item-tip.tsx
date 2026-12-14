"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Coins } from "@/components/coins";
import { presentGearStats } from "@/lib/character-sheet";
import { rarityFrame, rarityText } from "@/lib/rarity";
import type { ItemMethod } from "@/lib/needs";

export type TipSeed = {
  id: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  description?: string | null;
  itemType?: string | null;
  value?: number | null;
  count?: number | null;
  method?: ItemMethod | null;
  traits?: string[];
  attributes?: Record<string, number> | null;
};

type CardBody = TipSeed & {
  regions: string[];
  price?: number | null;
};

export function ItemTip({
  seed,
  view,
  label,
  children,
}: {
  seed: TipSeed;
  view?: "traits";
  label?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [card, setCard] = useState<CardBody | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const tipRef = useRef<HTMLSpanElement>(null);
  const tap = useRef(false);
  const dismissed = useRef(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const tipId = useId();

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!open) return;
    function close(event: PointerEvent) {
      const target = event.target as Node;
      if (trigger.current?.contains(target) || tipRef.current?.contains(target)) return;
      setOpen(false);
    }
    function dismiss(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (trigger.current?.closest("dialog")) event.preventDefault();
      dismissed.current = true;
      setOpen(false);
    }
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", dismiss);
    };
  }, [open]);

  useLayoutEffect(() => {
    const button = trigger.current;
    const tooltip = tipRef.current;
    if (!open || !button || !tooltip) return;

    const place = () => {
      const rect = button.getBoundingClientRect();
      const gap = 8;
      if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
        setOpen(false);
        return;
      }
      const { offsetWidth: width } = tooltip;
      const fullHeight = tooltip.scrollHeight + tooltip.offsetHeight - tooltip.clientHeight;
      const below = window.innerHeight - rect.bottom - 2 * gap;
      const above = rect.top - 2 * gap;
      const placeAbove = fullHeight > below && above > below;
      const available = Math.max(0, placeAbove ? above : below);
      tooltip.style.maxHeight = `${available}px`;
      tooltip.style.left = `${Math.max(gap, Math.min(rect.left, window.innerWidth - width - gap))}px`;
      tooltip.style.top = `${placeAbove ? rect.top - gap - tooltip.offsetHeight : rect.bottom + gap}px`;
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(tooltip);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open || card?.id === seed.id) return;
    let cancelled = false;
    setFailed(false);
    void fetch(`/api/items/${seed.id}${view === "traits" ? "?view=traits" : ""}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { card?: CardBody } | null) => {
        if (!cancelled && body?.card) {
          setCard({
            ...body.card,
            description: body.card.description || seed.description,
            value: seed.value,
            count: seed.count,
            attributes: seed.attributes ?? body.card.attributes,
          });
        } else if (!cancelled) setFailed(true);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [open, view, seed.id, seed.value, seed.count, card?.id]);

  function show() {
    window.clearTimeout(closeTimer.current);
    setOpen(true);
  }

  function closeAfterHover(event: React.PointerEvent) {
    if (event.pointerType === "touch" || trigger.current?.matches(":focus-visible")) return;
    window.clearTimeout(closeTimer.current);
    // Let the pointer cross the gap between the button and the portaled card.
    closeTimer.current = window.setTimeout(() => setOpen(false), 150);
  }

  const shown = card?.id === seed.id ? card : { ...seed, regions: [] as string[] };
  const stats = presentGearStats(shown.attributes ?? {});
  const stack =
    seed.value !== null && seed.value !== undefined && seed.count ? seed.value * seed.count : null;

  return (
    <span className="relative inline-flex min-w-0 max-w-full align-middle">
      <button
        ref={trigger}
        type="button"
        className="item-tip-trigger inline-flex min-w-0 max-w-full items-center text-left"
        aria-label={label}
        aria-describedby={open ? tipId : undefined}
        onPointerEnter={(event) => {
          dismissed.current = false;
          if (event.pointerType !== "touch") show();
        }}
        onPointerMove={(event) => {
          if (!open && !dismissed.current && event.pointerType !== "touch") show();
        }}
        onPointerLeave={closeAfterHover}
        onPointerDown={(event) => {
          tap.current = event.pointerType === "touch";
        }}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible")) show();
        }}
        onBlur={() => setOpen(false)}
        onClick={(event) => {
          if (event.detail > 0 && tap.current && open) setOpen(false);
          else show();
        }}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <span
            ref={tipRef}
            id={tipId}
            role="tooltip"
            onPointerEnter={() => window.clearTimeout(closeTimer.current)}
            onPointerLeave={closeAfterHover}
            className="fixed z-40 w-[17.5rem] max-w-[calc(100vw-16px)] overflow-auto rounded-lg border border-control bg-overlay p-3 shadow-lg"
          >
            {shown.description ? (
              <span className="block text-sm text-paper">
                {plainDescription(shown.description)}
              </span>
            ) : null}
            <span className={`${shown.description ? "mt-2" : ""} flex items-start gap-2`}>
              {shown.icon ? (
                <img
                  src={shown.icon}
                  alt=""
                  width={36}
                  height={36}
                  style={rarityFrame(shown.rarity)}
                  className="h-9 w-9 shrink-0"
                />
              ) : null}
              <span>
                <span className="block text-[15px] text-paper" style={rarityText(shown.rarity)}>
                  {shown.name}
                </span>
                <span className="block text-xs text-mute">
                  {shown.rarity ? (
                    <span style={rarityText(shown.rarity)}>{shown.rarity}</span>
                  ) : null}
                  {shown.rarity && shown.itemType ? " · " : null}
                  {shown.itemType}
                </span>
              </span>
            </span>
            {stats.length > 0 ? (
              <span className="mt-2 block text-sm text-paper">
                {stats.map((row) => (
                  <span key={row.key} className="flex justify-between gap-4">
                    <span>{row.label}</span>
                    <span>{row.value}</span>
                  </span>
                ))}
              </span>
            ) : null}
            {shown.traits?.map((trait, index) => (
              <span key={index} className="mt-1 block text-sm text-fog">
                {trait.split("\n").map((line, i) => (
                  <span key={i} className="block">
                    {plainDescription(line)}
                  </span>
                ))}
              </span>
            ))}
            {view === "traits" && card?.id !== seed.id ? (
              <span role="status" className="mt-2 block text-sm text-fog">
                {failed ? "Item details unavailable. Reopen to retry." : "Loading item details…"}
              </span>
            ) : null}
            {seed.value !== null && seed.value !== undefined ? (
              <span className="mt-2 block text-sm text-paper">
                <Coins copper={seed.value} />
                {stack !== null && seed.count !== 1 ? (
                  <span className="text-mute">
                    {" "}
                    (<Coins copper={stack} />)
                  </span>
                ) : null}
              </span>
            ) : null}
            {shown.regions.length > 0 ? (
              <span className="mt-2 block text-sm text-fog">
                Found in {shown.regions.join(", ")}
              </span>
            ) : null}
            {shown.method === "craft" ? (
              <span className="mt-2 block text-sm text-brass">Craft</span>
            ) : null}
            {shown.method === "purchase" && shown.price != null ? (
              <span className="mt-2 block text-sm text-brass">
                <Coins copper={shown.price} />
              </span>
            ) : null}
          </span>,
          trigger.current?.closest("dialog") ?? document.body,
        )}
    </span>
  );
}

function plainDescription(description: string) {
  return description
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
