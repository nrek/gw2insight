"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ExploreCard, type ExploreGoal } from "@/components/explore-card";
import type { ExploreFacet, ExploreStep } from "@/lib/explore";

export type ExploreBoardItem = {
  facetId: string;
  name: string;
  checked: boolean;
  progress: "partial" | "zero" | "done" | "unknown";
  why: string;
  remains: string;
  next: string;
  benefits: string;
  steps: ExploreStep[];
};

export function ExploreBoard({
  sections,
  facets,
  goals,
  pinnedFacets = [],
  blocked,
}: {
  sections: { title: string; items: ExploreBoardItem[] }[];
  facets: ExploreFacet[];
  goals: Record<string, ExploreGoal>;
  pinnedFacets?: string[];
  blocked: Record<string, string | null>;
}) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState(sections[0]?.items[0]?.facetId ?? "");
  const needle = query.trim().toLowerCase().replace(/[’']/g, "");
  const visible = useMemo(
    () =>
      sections
        .map((section) => ({
          ...section,
          items: section.items.filter(
            (item) =>
              !needle ||
              [
                item.name,
                item.why,
                item.next,
                item.benefits,
                ...item.steps.map((step) => step.title),
              ]
                .join(" ")
                .toLowerCase()
                .replace(/[’']/g, "")
                .includes(needle),
          ),
        }))
        .filter((section) => section.items.length > 0),
    [sections, needle],
  );
  const flat = visible.flatMap((section) => section.items);
  const selected = flat.find((item) => item.facetId === selectedId) ?? flat[0] ?? null;
  const selectedFacet = selected
    ? (facets.find((facet) => facet.id === selected.facetId) ?? null)
    : null;

  return (
    <div className="grid items-start gap-4 @min-[52rem]/workspace:grid-cols-[18rem_minmax(0,1fr)]">
      <div>
        <label>
          <span className="sr-only">Search goals</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search goals or items"
            className="w-full rounded-md border border-line bg-ink px-3 py-2 text-base text-paper outline-none focus:border-brass"
          />
        </label>
        <div className="mt-4 flex flex-col gap-4">
          {visible.map((section) => (
            <section key={section.title}>
              <h2 className="text-xs tracking-[0.16em] text-brass uppercase">{section.title}</h2>
              <ul className="mt-2">
                {section.items.map((item) => {
                  const on = selected?.facetId === item.facetId;
                  const tracked =
                    Boolean(goals[item.facetId]) || pinnedFacets.includes(item.facetId);
                  return (
                    <li key={item.facetId} className="border-t border-line">
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.facetId)}
                        className={`hidden w-full px-2 py-2 text-left text-sm @min-[52rem]/workspace:block ${on ? "bg-canopy text-brass" : "text-paper"}`}
                        aria-current={on ? "true" : undefined}
                      >
                        {item.name}
                        {item.facetId.startsWith("weapon-") && (
                          <span className="mt-0.5 block text-xs text-mute">{item.why}</span>
                        )}
                        {tracked ? (
                          <span className="mt-0.5 block text-xs text-mute">On Hit List</span>
                        ) : null}
                      </button>
                      <Link
                        href={`/explore/${item.facetId}`}
                        className="block min-h-11 px-2 py-3 text-sm text-paper @min-[52rem]/workspace:hidden"
                      >
                        {item.name}
                        {item.facetId.startsWith("weapon-") && (
                          <span className="mt-0.5 block text-xs text-mute">{item.why}</span>
                        )}
                        {tracked ? (
                          <span className="mt-0.5 block text-xs text-mute">On Hit List</span>
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {flat.length === 0 ? <p className="text-mute">No goals match “{query.trim()}”.</p> : null}
        </div>
      </div>
      <div className="hidden @min-[52rem]/workspace:block">
        {selected && selectedFacet ? (
          <ExploreCard
            key={goals[selected.facetId]?.id ?? selected.facetId}
            facet={selectedFacet}
            goal={goals[selected.facetId] ?? null}
            pinned={pinnedFacets.includes(selected.facetId)}
            blocked={blocked[selected.facetId] ?? null}
            details={selected}
          />
        ) : (
          <p className="text-mute">No goals match that search.</p>
        )}
      </div>
    </div>
  );
}
