"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { TipBubble } from "@/components/tip-bubble";
import type { CatalogIngredient } from "@/lib/insight/catalog";
import { rarityFrame, rarityText } from "@/lib/rarity";

export function CraftRecipeCard({
  name,
  recipe,
}: {
  name: string;
  recipe: {
    source: string;
    yield: number;
    ingredients: Array<CatalogIngredient & { icon?: string | null; rarity?: string | null }>;
  };
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const button = trigger.current;
    const card = popover.current;
    if (!open || !button || !card) return;

    function place() {
      if (!button || !card || !card.matches(":popover-open")) return;
      const rect = button.getBoundingClientRect();
      const gap = 8;
      if (!button.getClientRects().length || rect.bottom <= 0 || rect.top >= window.innerHeight) {
        card.hidePopover();
        return;
      }
      const below = window.innerHeight - rect.bottom - 2 * gap;
      const above = rect.top - 2 * gap;
      const fullHeight = card.scrollHeight + card.offsetHeight - card.clientHeight;
      const flip = fullHeight > below && above > below;
      card.style.maxHeight = `${Math.max(0, flip ? above : below)}px`;
      const left = Math.max(gap, Math.min(rect.left, window.innerWidth - card.offsetWidth - gap));
      const top = flip ? rect.top - gap - card.offsetHeight : rect.bottom + gap;
      card.style.inset = `${top}px auto auto ${left}px`;
    }

    function closeWithAncestor(event: Event) {
      const parent = event.target;
      if (parent instanceof HTMLDetailsElement && !parent.open && parent.contains(button))
        card?.hidePopover();
    }

    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, { capture: true, passive: true });
    document.addEventListener("toggle", closeWithAncestor, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("toggle", closeWithAncestor, true);
      card.style.removeProperty("inset");
      card.style.removeProperty("max-height");
    };
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        popoverTarget={id}
        aria-label={`Recipe for ${name}`}
        className="craft-recipe-trigger group relative inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-brass/10 text-brass hover:bg-brass hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass"
      >
        <TipBubble>Recipe</TipBubble>
        {/* Font Awesome Free 6.7.2, File Lines, © Fonticons, Inc. (CC BY 4.0). */}
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 384 512"
          fill="currentColor"
          className="size-3.5"
        >
          <path d="M64 0C28.7 0 0 28.7 0 64L0 448c0 35.3 28.7 64 64 64l256 0c35.3 0 64-28.7 64-64l0-288-128 0c-17.7 0-32-14.3-32-32L224 0 64 0zM256 0l0 128 128 0L256 0zM112 256l160 0c8.8 0 16 7.2 16 16s-7.2 16-16 16l-160 0c-8.8 0-16-7.2-16-16s7.2-16 16-16zm0 64l160 0c8.8 0 16 7.2 16 16s-7.2 16-16 16l-160 0c-8.8 0-16-7.2-16-16s7.2-16 16-16zm0 64l160 0c8.8 0 16 7.2 16 16s-7.2 16-16 16l-160 0c-8.8 0-16-7.2-16-16s7.2-16 16-16z" />
        </svg>
      </button>
      <div
        ref={popover}
        id={id}
        popover="auto"
        role="region"
        aria-labelledby={`${id}-title`}
        onToggle={(event) => setOpen(event.currentTarget.matches(":popover-open"))}
        className="fixed inset-0 m-auto h-fit max-h-[calc(100vh-16px)] w-72 max-w-[calc(100vw-16px)] overflow-auto rounded-lg border border-control bg-overlay p-3 text-left text-sm text-paper shadow-lg"
      >
        <p id={`${id}-title`} className="break-words font-semibold">
          Recipe: {name}
        </p>
        <p className="mt-1 text-xs text-mute">Makes {recipe.yield} per craft</p>
        <ul
          aria-label="Ingredients per craft"
          className="my-2 divide-y divide-line border-y border-line"
        >
          {recipe.ingredients.map((ingredient, index) => (
            <li key={`${ingredient.itemId}:${index}`} className="flex items-start gap-2 py-1.5">
              <span className="shrink-0 tabular-nums text-brass">{ingredient.count} ×</span>
              {ingredient.icon ? (
                <img
                  src={ingredient.icon}
                  alt=""
                  width={20}
                  height={20}
                  style={rarityFrame(ingredient.rarity)}
                  className="h-5 w-5 shrink-0 rounded-sm"
                />
              ) : null}
              <span className="min-w-0 break-words" style={rarityText(ingredient.rarity)}>
                {ingredient.name}
              </span>
            </li>
          ))}
        </ul>
        <a
          href={recipe.source}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-8 items-center text-xs text-brass underline"
        >
          View recipe source
        </a>
      </div>
    </>
  );
}
