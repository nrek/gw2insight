"use client";
import { Children, useRef, useState, type ReactNode } from "react";

export function PursuitGallery({ children }: { children: ReactNode }) {
  const slides = Children.toArray(children);
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  function go(i: number) {
    const el = track.current;
    if (el)
      el.scrollTo({
        left: ((i + slides.length) % slides.length) * el.clientWidth,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "instant"
          : "smooth",
      });
  }
  return (
    <section aria-label="Active Pursuit" aria-roledescription="carousel" className="mb-4 min-w-0">
      <div
        ref={track}
        className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
        onScroll={({ currentTarget: t }) => {
          if (t.clientWidth)
            setIndex(
              Math.max(0, Math.min(slides.length - 1, Math.round(t.scrollLeft / t.clientWidth))),
            );
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            go(index + (e.key === "ArrowLeft" ? -1 : 1));
          }
        }}
      >
        {slides.map((slide, i) => (
          <div
            className="w-full min-w-0 shrink-0 snap-start snap-always"
            key={i}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}`}
            inert={index !== i}
          >
            {slide}
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <div className="flex items-center justify-center gap-2 text-brass">
          <button
            type="button"
            aria-label="Previous pursuit"
            className="size-11 text-2xl"
            onClick={() => go(index - 1)}
          >
            ‹
          </button>
          <span aria-live="polite" className="sr-only">
            Pursuit {index + 1} of {slides.length}
          </span>
          {slides.map((_, i) => (
            <button
              type="button"
              key={i}
              aria-label={"Show pursuit " + (i + 1)}
              aria-current={index === i}
              className="grid size-9 place-items-center"
              onClick={() => go(i)}
            >
              <span
                className={
                  index === i ? "h-2 w-6 rounded-full bg-brass" : "size-2 rounded-full bg-line"
                }
              />
            </button>
          ))}
          <button
            type="button"
            aria-label="Next pursuit"
            className="size-11 text-2xl"
            onClick={() => go(index + 1)}
          >
            ›
          </button>
        </div>
      )}
    </section>
  );
}
