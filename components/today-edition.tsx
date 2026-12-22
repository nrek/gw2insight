"use client";

import { fieldEnabled, activityScene, type Scene, type Glyph } from "@/lib/field";
import { FieldArt, FieldIcon } from "./field-art";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useLayoutEffect, useEffect, useMemo, useState } from "react";
import { CharacterPicker, type RosterChoice } from "@/components/character-picker";
import { composeTodaySections, groupTodayMapTasks } from "@/lib/today-dashboard";
import type { TodayItem } from "@/lib/today-inference";

type TodayEditionProps = {
  panels: React.ReactNode[];
  items: TodayItem[];
  mobilePanels: React.ReactNode;
  editionKey: string;
  profileName: string;
  characterName: string | null;
  roster: RosterChoice[];
  freshness: string | null;
  limitedEvidence: boolean;
};

export function TodayEdition({
  panels,
  items,
  mobilePanels,
  editionKey,
  profileName,
  characterName,
  roster,
  freshness,
  limitedEvidence,
}: TodayEditionProps) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setHidden(new Set());
    setPending(null);
    setNotice(null);
    setError(null);
  }, [editionKey]);

  const sections = useMemo(
    () => composeTodaySections(items.filter((item) => !hidden.has(item.actionId))),
    [hidden, items],
  );

  async function track(item: TodayItem) {
    if (!item.tracking) return;
    setPending(item.actionId);
    setError(null);
    try {
      const response = await fetch("/api/goals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ facetId: item.tracking.facetId, focus: false }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "Could not add that suggestion to the Hit List.");
        return;
      }
      setHidden((current) => new Set(current).add(item.actionId));
      setNotice(`${item.title} saved.`);
      router.refresh();
    } catch {
      setError("Could not save this goal. Please retry.");
    } finally {
      setPending(null);
    }
  }

  async function dismiss(item: TodayItem) {
    setPending(item.actionId);
    setError(null);
    try {
      const response = await fetch("/api/today/dismissals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ actionId: item.actionId }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error ?? "Could not dismiss that suggestion.");
        return;
      }
      setHidden((current) => new Set(current).add(item.actionId));
      setNotice(`${item.title} dismissed.`);
      router.refresh();
    } catch {
      setError("Could not dismiss this suggestion. Please retry.");
    } finally {
      setPending(null);
    }
  }
  const nearby = sections.find((s) => s.kind === "within-reach")?.items ?? [];
  const rest = fieldEnabled
    ? sections.filter((s) => s.kind !== "within-reach").filter((s) => s.items.length)
    : sections;

  return (
    <section
      className={fieldEnabled ? "field-edition" : "app-panel panel-inset p-4 sm:p-5"}
      aria-labelledby="today-edition-title"
    >
      {fieldEnabled ? (
        <>
          <h2 className="sr-only" id="today-edition-title">
            Today’s suggestions
          </h2>
          {limitedEvidence && (
            <p role="status" className="text-warn">
              Some data is unavailable. {freshness && <>Last sync {formatTimestamp(freshness)}. </>}
              <Link href="/settings" className="inline-flex min-h-11 items-center underline">
                Review sync
              </Link>
            </p>
          )}
        </>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs tracking-[0.16em] text-brass uppercase">Today’s edition</p>
            <h2 id="today-edition-title" className="mt-1 font-display text-3xl text-paper">
              A plan for {profileName}
            </h2>
            <p className="mt-1 text-sm text-mute">
              {freshness ? `Last sync ${formatTimestamp(freshness)}` : "No usable sync yet"}
              {limitedEvidence ? " · partial data" : ""}
            </p>
          </div>
          <div className="min-w-48 rounded-lg border border-line bg-ink/35 p-3">
            <p className="text-xs text-mute">Selected character</p>
            <p className="mb-2 text-sm font-medium text-paper">
              {characterName ?? "Account-wide only"}
            </p>
            <CharacterPicker roster={roster} characterName={characterName} />
          </div>
        </div>
      )}

      <div aria-live="polite" className={error ? "text-sm" : "sr-only"}>
        {error ? (
          <p className="text-bad">{error}</p>
        ) : notice ? (
          <p className="text-fog">{notice}</p>
        ) : null}
      </div>

      {fieldEnabled && (
        <>
          <Link href="/world" className="field-world">
            <h2>Explore Tyria</h2>
            <FieldArt name="coast" slot="strip" />
            <FieldIcon name="arrow" />
          </Link>
        </>
      )}

      <TodayMosaic>
        {rest.flatMap((section) => {
          const cards =
            section.kind === "while-there"
              ? groupTodayMapTasks(section.items).map((group) => (
                  <section key={group.key} className="rounded-lg border border-line p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-semibold text-paper">{group.map}</h4>
                      {group.mapSlug ? (
                        <Link
                          href={`/marketplace/maps/${group.mapSlug}`}
                          className="text-xs text-brass underline underline-offset-4"
                        >
                          Plan this trip · {group.items.length}{" "}
                          {group.items.length === 1 ? "action" : "actions"}
                        </Link>
                      ) : null}
                    </div>
                    <ol className="mt-3 grid gap-3">
                      {group.items.map((item) => (
                        <li key={item.actionId}>
                          <TodayCard
                            item={item}
                            pending={pending === item.actionId}
                            onTrack={() => void track(item)}
                            onDismiss={() => void dismiss(item)}
                          />
                        </li>
                      ))}
                    </ol>
                  </section>
                ))
              : section.items.map((item) => (
                  <TodayCard
                    key={item.actionId}
                    item={item}
                    pending={pending === item.actionId}
                    onTrack={() => void track(item)}
                    onDismiss={() => void dismiss(item)}
                  />
                ));
          return cards.map((card, index) => (
            <div key={section.kind + ":" + card.key} className="min-w-0">
              {index === 0 && (
                <h3 className="mb-2 text-lg font-semibold text-paper">{section.title}</h3>
              )}
              {card}
            </div>
          ));
        })}
        {panels.map((panel, index) =>
          panel ? (
            <div key={index} className="hidden min-w-0 @min-[52rem]/workspace:block">
              {panel}
            </div>
          ) : null,
        )}
      </TodayMosaic>
      {mobilePanels}
      {fieldEnabled && (
        <>
          {" "}
          {nearby.length > 0 && (
            <section aria-labelledby="almost-there">
              <div className="field-heading">
                <h2 id="almost-there">Almost There</h2>
                <span className="fg-rule" aria-hidden="true">
                  <i />
                </span>
                {nearby.length > 3 && (
                  <button
                    aria-expanded={expanded}
                    aria-controls="field-suggestions"
                    onClick={() => setExpanded(!expanded)}
                  >
                    {expanded ? "Show fewer" : `View all ${nearby.length}`}{" "}
                    <FieldIcon name="arrow" />
                  </button>
                )}
              </div>
              <ol id="field-suggestions">
                {nearby.slice(0, expanded ? nearby.length : 3).map((item) => (
                  <li key={item.actionId}>
                    <TodayCard
                      illustrated
                      item={item}
                      pending={pending === item.actionId}
                      onTrack={() => void track(item)}
                      onDismiss={() => void dismiss(item)}
                    />
                  </li>
                ))}
              </ol>
            </section>
          )}
        </>
      )}
    </section>
  );
}

// Let CSS place cards in reading order. Measure intrinsic heights so opening a
// checklist, loading icons or resizing the workspace also moves the cards below.
function TodayMosaic({ children }: { children: React.ReactNode }) {
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = grid.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const size = (card: HTMLElement) => {
      card.style.setProperty(
        "--rows",
        String(Math.ceil(card.getBoundingClientRect().height / 8) + 2),
      );
    };
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) size(entry.target as HTMLElement);
    });
    for (const card of element.children) {
      size(card as HTMLElement);
      observer.observe(card);
    }
    element.style.setProperty("--track", "8px");
    return () => observer.disconnect();
  }, [children]);
  return (
    <div
      ref={grid}
      className="mt-2 grid items-start gap-4 @min-[52rem]/workspace:grid-cols-2 @min-[52rem]/workspace:gap-y-0 @min-[52rem]/workspace:auto-rows-[var(--track,auto)] @min-[52rem]/workspace:[&>*]:[grid-row-end:span_var(--rows,1)]"
    >
      {children}
    </div>
  );
}

const glyphs: Partial<Record<Scene, Glyph>> = {
  fractals: "fractal",
  forge: "craft",
  treasure: "collections",
  crystal: "mastery",
  totem: "craft",
  shrine: "progression",
};
function TodayCard({
  illustrated = false,
  item,
  pending,
  onTrack,
  onDismiss,
}: {
  illustrated?: boolean;
  item: TodayItem;
  pending: boolean;
  onTrack: () => void;
  onDismiss: () => void;
}) {
  const scene = activityScene(item.tracking?.facetId ?? "") ?? "journal";
  const routeHref =
    item.kind === "while-there" && item.destination.mapSlug
      ? `/marketplace/maps/${item.destination.mapSlug}`
      : item.destination.href;
  const primaryLabel =
    item.tracking && !item.intent.tracked
      ? "Add to Hit List"
      : item.kind === "while-there"
        ? "View route"
        : item.destination.label;
  return (
    <article
      className={
        illustrated
          ? "field-card quest-scroll"
          : "flex flex-col rounded-lg border border-line bg-ink/25 p-4"
      }
    >
      {illustrated && (
        <>
          <FieldArt name={scene} slot="card" />
          <FieldIcon name={glyphs[scene] ?? "compass"} />
        </>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!illustrated && (
          <p className="text-xs tracking-wide text-brass uppercase">{item.source}</p>
        )}
        <p className="text-xs text-mute">
          {item.scope === "account" ? "Account-wide" : (item.characterName ?? "Selected character")}
        </p>
      </div>
      <h4 className="mt-2 text-lg font-semibold text-paper">{item.title}</h4>
      <p className="mt-1 text-sm text-fog">{item.action}</p>
      {item.wiki && (
        <a
          className="inline-block py-2 text-sm text-brass underline"
          href={item.wiki}
          target="_blank"
          rel="noreferrer"
        >
          Achievement wiki
        </a>
      )}
      <details open={!fieldEnabled} className="field-facts">
        <summary className={fieldEnabled ? "cursor-pointer min-h-11 py-3" : "hidden"}>
          Details
        </summary>
        <dl className="mt-3 grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
          {item.explanation && <Fact label="Why" value={item.explanation} />}
          {item.remaining.effort !== null &&
            (!item.progress ||
              item.remaining.gates ||
              item.remaining.effort !== item.progress.total - item.progress.completed) && (
              <Fact label="What remains" value={remainingLabel(item)} />
            )}
          {item.progress ? (
            <Fact label="Progress" value={`${item.progress.completed} of ${item.progress.total}`} />
          ) : null}
          {item.destination.map ? <Fact label="Location" value={item.destination.map} /> : null}
          {item.window?.endsAt ? (
            <Fact label="Deadline" value={formatTimestamp(item.window.endsAt)} />
          ) : null}
        </dl>
        {item.uncertainty ? <p className="mt-3 text-xs text-warn">{item.uncertainty}</p> : null}
        {item.conflictsWith.length ? (
          <p className="mt-2 text-xs text-warn">
            Shared resources may conflict with {item.conflictsWith.join(", ")}.
          </p>
        ) : null}
        {item.tracking && !item.intent.tracked && (
          <Link
            href={item.destination.href}
            className="inline-flex min-h-11 items-center text-sm underline"
          >
            View evidence
          </Link>
        )}
        {!item.intent.tracked && (
          <button
            type="button"
            onClick={onDismiss}
            disabled={pending}
            className="ml-2 text-sm underline"
          >
            Dismiss suggestion
          </button>
        )}
      </details>
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
        {item.tracking && !item.intent.tracked ? (
          <button type="button" onClick={onTrack} disabled={pending} className="app-action text-sm">
            {illustrated && <FieldIcon name="add" />}
            {pending ? "Updating…" : primaryLabel}
          </button>
        ) : (
          <Link
            href={routeHref}
            className="inline-flex min-h-11 items-center app-action text-sm no-underline"
          >
            {primaryLabel}
          </Link>
        )}
      </div>
    </article>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-mute">{label}</dt>
      <dd className="mt-0.5 text-paper">{value}</dd>
    </div>
  );
}

function remainingLabel(item: TodayItem) {
  if (item.remaining.effort === null) return "";
  const count = item.remaining.effort;
  const unit = count === 1 ? item.remaining.unit.replace(/s$/, "") : item.remaining.unit;
  const gates = item.remaining.gates
    ? ` · ${item.remaining.gates} verified gate${item.remaining.gates === 1 ? "" : "s"}`
    : "";
  return `${count} ${unit}${gates}`;
}

function formatTimestamp(value: string) {
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return value;
  return `${parsed.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}
