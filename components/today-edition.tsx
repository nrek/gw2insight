"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CharacterPicker, type RosterChoice } from "@/components/character-picker";
import { composeTodaySections, groupTodayMapTasks } from "@/lib/today-dashboard";
import type { TodayItem } from "@/lib/today-inference";

type TodayEditionProps = {
  items: TodayItem[];
  editionKey: string;
  profileName: string;
  characterName: string | null;
  roster: RosterChoice[];
  freshness: string | null;
  limitedEvidence: boolean;
  hasApiKey: boolean;
};

export function TodayEdition({
  items,
  editionKey,
  profileName,
  characterName,
  roster,
  freshness,
  limitedEvidence,
  hasApiKey,
}: TodayEditionProps) {
  const router = useRouter();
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
  const visibleCount = sections.reduce((count, section) => count + section.items.length, 0);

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
      setNotice(`${item.title} was added to the Hit List.`);
      router.refresh();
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
      setNotice(`${item.title} was dismissed for this profile.`);
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  return (
    <section
      className="rounded-xl border border-line bg-panel p-4 sm:p-5"
      aria-labelledby="today-edition-title"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs tracking-[0.16em] text-brass uppercase">Today’s edition</p>
          <h2 id="today-edition-title" className="mt-1 font-display text-3xl text-paper">
            A plan for {profileName}
          </h2>
          <p className="mt-1 text-sm text-mute">
            {freshness ? `Evidence updated ${formatTimestamp(freshness)}` : "No usable sync yet"}
            {limitedEvidence ? " · showing the last usable evidence with limitations" : ""}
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

      <div aria-live="polite" className="mt-3 min-h-5 text-sm">
        {error ? (
          <p className="text-bad">{error}</p>
        ) : notice ? (
          <p className="text-fog">{notice}</p>
        ) : null}
      </div>

      {sections.length ? (
        <div className="mt-2 grid gap-6">
          {sections.map((section) => (
            <section key={section.kind} aria-labelledby={`today-${section.kind}`}>
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h3 id={`today-${section.kind}`} className="text-lg font-semibold text-paper">
                    {section.title}
                  </h3>
                  <p className="text-xs text-mute">{section.description}</p>
                </div>
                <p className="text-xs text-mute">
                  {section.items.length} {section.items.length === 1 ? "action" : "actions"}
                </p>
              </div>
              {section.kind === "while-there" ? (
                <div className="mt-3 grid gap-4">
                  {groupTodayMapTasks(section.items).map((group) => (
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
                      <ol className="mt-3 grid gap-3 lg:grid-cols-2">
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
                  ))}
                </div>
              ) : (
                <ol className="mt-3 grid gap-3 lg:grid-cols-2">
                  {section.items.map((item) => (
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
              )}
            </section>
          ))}
        </div>
      ) : (
        <div className="mt-3 rounded-lg border border-line bg-ink/30 p-5">
          <h3 className="font-semibold text-paper">No personalized actions qualify right now</h3>
          <p className="mt-2 max-w-2xl text-sm text-mute">
            {hasApiKey
              ? "The current evidence and activity choices do not support a useful recommendation. Refresh account data or browse public goals without pretending missing evidence is progress."
              : "Connect an ArenaNet API key to personalize Today, or browse public goals without connecting an account."}
          </p>
          <div className="mt-3 flex flex-wrap gap-4 text-sm">
            <Link href="/settings" className="text-brass underline underline-offset-4">
              {hasApiKey ? "Review sync and activities" : "Connect or refresh"}
            </Link>
            <Link href="/explore" className="text-brass underline underline-offset-4">
              Browse public goals
            </Link>
          </div>
        </div>
      )}

      {visibleCount > 0 && visibleCount < 4 ? (
        <p className="mt-4 text-xs text-mute">
          This edition is intentionally short: fewer than four actions have enough relevant
          evidence.
        </p>
      ) : null}
    </section>
  );
}

function TodayCard({
  item,
  pending,
  onTrack,
  onDismiss,
}: {
  item: TodayItem;
  pending: boolean;
  onTrack: () => void;
  onDismiss: () => void;
}) {
  const routeHref =
    item.kind === "while-there" && item.destination.mapSlug
      ? `/marketplace/maps/${item.destination.mapSlug}`
      : item.destination.href;
  const primaryLabel =
    item.tracking && !item.intent.tracked
      ? "Track on Hit List"
      : item.kind === "while-there"
        ? "View route"
        : item.destination.label;
  return (
    <article className="flex h-full flex-col rounded-lg border border-line bg-ink/25 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs tracking-wide text-brass uppercase">{item.source}</p>
        <p className="text-xs text-mute">
          {item.scope === "account" ? "Account-wide" : (item.characterName ?? "Selected character")}
        </p>
      </div>
      <h4 className="mt-2 text-lg font-semibold text-paper">{item.title}</h4>
      <p className="mt-1 text-sm text-fog">{item.action}</p>
      <dl className="mt-3 grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
        <Fact label="Why" value={item.explanation} />
        <Fact label="What remains" value={remainingLabel(item)} />
        {item.progress ? (
          <Fact label="Progress" value={`${item.progress.completed} of ${item.progress.total}`} />
        ) : null}
        {item.destination.map ? <Fact label="Location" value={item.destination.map} /> : null}
        {item.window?.endsAt ? (
          <Fact label="Deadline" value={formatTimestamp(item.window.endsAt)} />
        ) : null}
        <Fact label="Affected goal" value={item.title} />
      </dl>
      {item.uncertainty ? (
        <p className="mt-3 text-xs text-warn">Data limitation: {item.uncertainty}</p>
      ) : null}
      {item.conflictsWith.length ? (
        <p className="mt-2 text-xs text-warn">
          Shared resources may conflict with {item.conflictsWith.join(", ")}.
        </p>
      ) : null}
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
        {item.tracking && !item.intent.tracked ? (
          <button
            type="button"
            onClick={onTrack}
            disabled={pending}
            className="rounded-md bg-brass px-3 py-2 text-sm font-semibold text-ink disabled:opacity-60"
          >
            {pending ? "Updating…" : primaryLabel}
          </button>
        ) : (
          <Link
            href={routeHref}
            className="rounded-md bg-brass px-3 py-2 text-sm font-semibold text-ink no-underline"
          >
            {primaryLabel}
          </Link>
        )}
        {item.tracking && !item.intent.tracked ? (
          <Link
            href={item.destination.href}
            className="text-xs text-brass underline underline-offset-4"
          >
            View evidence
          </Link>
        ) : null}
        {!item.intent.tracked ? (
          <button
            type="button"
            onClick={onDismiss}
            disabled={pending}
            className="ml-auto text-xs text-mute underline underline-offset-4 disabled:opacity-60"
          >
            Dismiss suggestion
          </button>
        ) : null}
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
  if (item.remaining.effort === null) return "Unknown; open the linked evidence before deciding.";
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
