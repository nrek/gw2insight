import { TIMELINE_WINDOW_MS } from "@/lib/insight/events";

export const LOOKBACK_MS = 5 * 60_000;
const duration = LOOKBACK_MS + TIMELINE_WINDOW_MS;

export function timelinePercent(offsetMs: number) {
  return ((offsetMs + LOOKBACK_MS) / duration) * 100;
}

const hour = { minutes: 60, label: "1h" };
export const timerTicks = [
  { minutes: 15, label: "15m" },
  { minutes: 30, label: "30m" },
  { minutes: 45, label: "45m" },
  hour,
];

export function TimelineRuler({ detailed = false }: { detailed?: boolean }) {
  const prefix = detailed ? "" : "+";
  return (
    <div className="relative h-4 text-xs text-mute">
      <span
        className="absolute z-10 -translate-x-1/2 bg-panel px-1"
        style={{ left: `${timelinePercent(0)}%` }}
      >
        Now
      </span>
      {(detailed ? timerTicks : [hour]).map((tick) => (
        <span
          key={tick.label}
          className="absolute -translate-x-1/2"
          style={{ left: `${timelinePercent(tick.minutes * 60_000)}%` }}
        >
          {prefix}{tick.label}
        </span>
      ))}
      <span className="absolute right-0">{prefix}2h</span>
    </div>
  );
}
