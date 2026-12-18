"use client";

import { LOOKBACK_MS, timelinePercent, TimelineRuler } from "./timeline-ruler";
import { useClock } from "@/components/relative-time";
import { useState } from "react";
import {
  formatCountdown,
  TIMELINE_WINDOW_MS,
  timelineMarkers,
  type BossSchedule,
  type TimelineMarker,
} from "@/lib/insight/events";

/**
 * Real-time horizontal view of the next two hours (plus a five-minute
 * lookback). Markers sit by minutes-until-start: World bosses on the first
 * row, world events below. A bronze line marks now.
 */
export function EventTimeline({
  catalog,
  initialNow,
}: {
  catalog: BossSchedule[];
  initialNow: number;
}) {
  const now = new Date(useClock(initialNow));
  const markers = timelineMarkers(catalog, now, TIMELINE_WINDOW_MS, LOOKBACK_MS);
  const upcoming = markers
    .filter((marker) => marker.msUntil >= 0)
    .sort((a, b) => a.msUntil - b.msUntil);
  const bosses = markers.filter((marker) => marker.kind === "boss");
  const events = markers.filter((marker) => marker.kind === "event");

  return (
    <div className="mt-4 app-frame px-4 py-3">
      <div className="relative">
        {/* z-10 lifts the line above the opaque track backgrounds; labels and tooltips are later z-10 siblings, so they still paint over it. */}
        <div
          aria-hidden
          className="absolute inset-y-0 z-10 w-px bg-bronze-muted"
          style={{ left: `${timelinePercent(0)}%` }}
        />
        <TimelineRuler />
        <Track label="World bosses" markers={bosses} now={now} />
        <Track label="World events" markers={events} now={now} />
      </div>
      {upcoming.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="min-h-11 cursor-pointer py-3 text-brass">
            Next · {upcoming[0].name} · {countdownText(upcoming[0], now)}
          </summary>
          <ol className="divide-y divide-line">
            {upcoming.map((marker) => (
              <li
                key={marker.id + marker.startsAt}
                className="flex flex-wrap justify-between gap-2 py-2"
              >
                <span>
                  {marker.name} · {marker.map}
                </span>
                <span className="tabular-nums text-fog">{countdownText(marker, now)}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
      {markers.length === 0 ? (
        <p className="mt-3 text-sm text-mute">
          Nothing on this map&apos;s schedule starts in the next two hours.
        </p>
      ) : null}
    </div>
  );
}

function countdownText(marker: TimelineMarker, now: Date) {
  if (marker.msUntil >= 0) return `starts in ${formatCountdown(marker.startsAt, now)}`;
  const seconds = Math.ceil(-marker.msUntil / 1000);
  const minutes = Math.floor(seconds / 60);
  return `started ${minutes > 0 ? `${minutes}m ${seconds % 60}s` : `${seconds}s`} ago`;
}

function Track({ label, markers, now }: { label: string; markers: TimelineMarker[]; now: Date }) {
  const [selected, setSelected] = useState<string | null>(null);
  const detail = markers.find((marker) => marker.id + marker.startsAt === selected);
  return (
    <div className="mt-2">
      <p className="relative z-10 w-fit bg-panel pr-1 text-xs tracking-wide text-brass uppercase">
        {label}
      </p>
      <div className="relative mt-1 h-9 rounded-md border border-line/60 bg-ink">
        <div
          className="absolute inset-y-0 w-px bg-line/60"
          style={{ left: `${timelinePercent(3_600_000)}%` }}
          aria-hidden
        />
        {markers.map((marker) => {
          const percent = Math.min(100, Math.max(0, timelinePercent(marker.msUntil)));
          return (
            <button
              type="button"
              data-event-marker
              key={marker.id + marker.startsAt}
              aria-label={marker.name + " on " + marker.map}
              aria-expanded={detail === marker}
              onFocus={() => setSelected(marker.id + marker.startsAt)}
              onClick={() => setSelected(marker.id + marker.startsAt)}
              onMouseEnter={() => setSelected(marker.id + marker.startsAt)}
              onMouseLeave={(event) => {
                if (!event.currentTarget.matches(":focus")) setSelected(null);
              }}
              onBlur={() => setSelected(null)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setSelected(null);
              }}
              className="absolute top-1/2 z-20 grid h-9 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded focus-visible:z-30"
              style={{ left: `${percent}%` }}
            >
              <span className="block h-3 w-3 rounded-full border border-ink bg-action" aria-hidden />
              <span className="sr-only">{countdownText(marker, now)}</span>
            </button>
          );
        })}
        {markers.length === 0 ? (
          <p className="px-2 py-2 text-xs text-mute">No starts in this window.</p>
        ) : null}
      </div>
      {detail && (
        <p data-event-detail className="mt-1 text-sm text-paper">
          {detail.name} · {detail.map} · {countdownText(detail, now)}
        </p>
      )}
    </div>
  );
}
