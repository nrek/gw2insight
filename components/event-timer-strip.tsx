"use client";

import { useClock } from "@/components/relative-time";
import { TipBubble } from "@/components/tip-bubble";
import { TIMELINE_WINDOW_MS } from "@/lib/insight/events";
import { timerRows, type TimerSlice } from "@/lib/insight/event-timers";
import { wikiPageUrl } from "@/lib/wiki";

/** The chart previews this much of the recent past before the Now line. */
const LOOKBACK_MS = 5 * 60_000;
const TOTAL_MS = LOOKBACK_MS + TIMELINE_WINDOW_MS;
/** Fraction (0–1) of an offset-from-now inside the chart. */
function frac(msFromNow: number) {
  return (msFromNow + LOOKBACK_MS) / TOTAL_MS;
}

/** Ruler labels: the first hour in 15-minute steps, then the 2h window end. */
const TICKS = [
  { minutes: 15, label: "15m" },
  { minutes: 30, label: "30m" },
  { minutes: 45, label: "45m" },
  { minutes: 60, label: "1h" },
];

/** Desktop row labels occupy this left column; tracks start after it. */
const LABEL_COLUMN = "7.5rem";

/**
 * Lightweight take on the wiki's Event timers table: one row per map meta in
 * the chosen region, phases as blocks across the next two hours plus a
 * five-minute lookback. A bronze line marks now; the active phase is outlined
 * in brass. The region comes from the page's unified region/map selector.
 */
export function EventTimerStrip({ region, initialNow }: { region: string; initialNow: number }) {
  const now = useClock(initialNow);
  const rows = timerRows(region, now - LOOKBACK_MS, now + TIMELINE_WINDOW_MS);
  const nowFrac = frac(0);

  return (
    <div className="mt-4 rounded-xl border border-line bg-panel px-4 py-3">
      <p className="text-xs tracking-wide text-brass uppercase">Event timers</p>
      <div className="relative mt-2">
        {/* Bronze now line, full chart height. z-10 lifts it above the opaque track
            backgrounds; the Now ruler label is a later z-10 sibling, so it masks it.
            Desktop tracks start after the label column, hence the calc(). */}
        <div
          aria-hidden
          className="absolute inset-y-0 z-10 hidden w-px bg-bronze-muted sm:block"
          style={{ left: `calc(${LABEL_COLUMN} + (100% - ${LABEL_COLUMN}) * ${nowFrac})` }}
        />
        <div
          aria-hidden
          className="absolute inset-y-0 z-10 w-px bg-bronze-muted sm:hidden"
          style={{ left: `${nowFrac * 100}%` }}
        />
        <div className="sm:pl-[7.5rem]">
          <div className="relative h-4 text-xs text-mute">
            <span
              className="absolute z-10 -translate-x-1/2 bg-panel px-1"
              style={{ left: `${nowFrac * 100}%` }}
            >
              Now
            </span>
            {TICKS.map((tick) => (
              <span
                key={tick.label}
                className="absolute -translate-x-1/2"
                style={{ left: `${frac(tick.minutes * 60_000) * 100}%` }}
              >
                {tick.label}
              </span>
            ))}
            <span className="absolute right-0">2h</span>
          </div>
        </div>
        {rows.map((row) => (
          <div key={row.id} className="mt-1.5 sm:flex sm:items-center sm:gap-2">
            {/* Truncation lives on the inner span: overflow-hidden on the <p> would clip the bubble. */}
            <p className="group relative text-xs text-fog sm:w-28 sm:shrink-0 sm:text-right">
              <span className="block truncate">{row.name}</span>
              <TipBubble>{row.name}</TipBubble>
            </p>
            {/* No overflow-hidden here: the hover bubble rises above the track. Blocks are already clamped. */}
            <div className="relative mt-0.5 h-7 flex-1 rounded-md border border-line/60 bg-ink sm:mt-0">
              {TICKS.map((tick) => (
                <div
                  key={tick.label}
                  className={`absolute inset-y-0 w-px ${tick.minutes === 60 ? "bg-line/60" : "bg-line/30"}`}
                  style={{ left: `${frac(tick.minutes * 60_000) * 100}%` }}
                  aria-hidden
                />
              ))}
              {row.slices.map((slice) => (
                <Block key={`${slice.name}-${slice.start}`} slice={slice} now={now} />
              ))}
            </div>
          </div>
        ))}
        {rows.length === 0 ? (
          <p className="mt-3 text-sm text-mute">No timers for this region.</p>
        ) : null}
      </div>
    </div>
  );
}

function clock(ms: number) {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function timing(slice: TimerSlice, now: number) {
  if (slice.end <= now) return `ended ${Math.ceil((now - slice.end) / 60_000)}m ago`;
  if (slice.start <= now) return `ends in ${Math.ceil((slice.end - now) / 60_000)}m`;
  return `starts in ${Math.ceil((slice.start - now) / 60_000)}m`;
}

function Block({ slice, now }: { slice: TimerSlice; now: number }) {
  const windowStart = now - LOOKBACK_MS;
  const windowEnd = now + TIMELINE_WINDOW_MS;
  const left = (Math.max(slice.start, windowStart) - windowStart) / TOTAL_MS;
  const right = (Math.min(slice.end, windowEnd) - windowStart) / TOTAL_MS;
  // A sliver at the window edge renders as a stray letter fragment; skip it.
  if (right - left < 0.005) return null;
  const active = slice.start <= now && now < slice.end;
  const tip = `${slice.name} · ${clock(slice.start)}–${clock(slice.end)} · ${timing(slice, now)}`;
  const [r, g, b] = slice.color ?? [122, 134, 171];
  const style = {
    left: `${left * 100}%`,
    width: `${(right - left) * 100}%`,
    backgroundColor: `rgba(${r}, ${g}, ${b}, ${active ? 0.3 : 0.14})`,
  };
  const label = (
    <span className="block overflow-hidden px-1.5 text-[10px] leading-[1.625rem] whitespace-nowrap text-ellipsis text-paper/90">
      {slice.name}
    </span>
  );
  const bubble = <TipBubble>{tip}</TipBubble>;
  const frame = `group absolute inset-y-0 border-l ${active ? "border-l-brass" : "border-l-line/60"}`;
  const href = slice.link ? wikiPageUrl(slice.link) : null;
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={tip}
      style={style}
      className={`${frame} hover:bg-brass/20 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brass`}
    >
      {label}
      {bubble}
    </a>
  ) : (
    <span style={style} className={frame}>
      {label}
      <span className="sr-only">{tip}</span>
      {bubble}
    </span>
  );
}
