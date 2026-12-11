"use client";

import { CopyButton, PinButton } from "@/components/insight-controls";
import { useClock } from "@/components/relative-time";
import { WikiLink } from "@/components/wiki-link";
import {
  bossCompletion,
  EVENT_CATALOG,
  formatCountdown,
  upcomingBosses,
} from "@/lib/insight/events";

export function EventBoard({
  query,
  map = null,
  favorites,
  worldBosses,
  canPin,
  initialNow,
}: {
  query: string;
  map?: string | null;
  favorites: string[];
  worldBosses: { payload: unknown; error: string | null };
  canPin: boolean;
  initialNow: number;
}) {
  const now = new Date(useClock(initialNow));

  const needle = query.trim().toLowerCase();
  const favoriteSet = new Set(favorites);
  const rows = upcomingBosses(EVENT_CATALOG, now).filter(
    (row) =>
      (!map || row.boss.map === map) &&
      `${row.boss.name} ${row.boss.zone ?? ""} ${row.boss.area}`.toLowerCase().includes(needle),
  );

  if (rows.length === 0) {
    return <p className="mt-4 text-mute">No scheduled boss starts in the next 4 hours.</p>;
  }

  return (
    <ul className="mt-4 grid gap-3">
      {rows.map((row) => {
        const completion = bossCompletion({ ...worldBosses, bossId: row.boss.id });
        return (
          <li key={row.boss.id} className="rounded-xl border border-line px-4 py-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg text-paper">{row.boss.name}</h2>
              {favoriteSet.has(row.boss.id) ? (
                <span className="text-xs text-brass">Favorite</span>
              ) : null}
            </div>
            <p className="text-sm text-mute">
              {[row.boss.zone, row.boss.area].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-2 text-lg text-paper tabular-nums">
              Starts in <time dateTime={row.startsAt}>{formatCountdown(row.startsAt, now)}</time>
            </p>
            {row.boss.preEvent ? (
              <p className="mt-2 text-sm text-mute">Before the boss: {row.boss.preEvent}</p>
            ) : null}
            {row.boss.appearance ? (
              <p className="mt-1 text-sm text-mute">{row.boss.appearance}</p>
            ) : null}
            {row.boss.kind === "boss" ? (
              <p className="mt-2 text-sm">
                Since daily reset:{" "}
                {completion === "done"
                  ? "killed"
                  : completion === "open"
                    ? "not in the reset list"
                    : "unavailable"}
              </p>
            ) : null}
            {row.boss.waypointName ? (
              <p className="mt-2 text-sm">Waypoint: {row.boss.waypointName}</p>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <CopyButton value={row.boss.chatLink} label="Copy waypoint" />
              <WikiLink href={row.boss.wiki} />
            </div>
            {canPin ? (
              <div className="mt-3">
                <PinButton
                  kind="event"
                  title={row.boss.name}
                  payload={{ bossId: row.boss.id, summary: row.boss.area, href: "/events" }}
                />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
