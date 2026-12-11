"use client";

import { useEffect, useState } from "react";
import { formatTimeAgo } from "@/lib/relative-time";

export function useClock(initialNow: number, intervalMs = 1000) {
  const [now, setNow] = useState(initialNow);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, intervalMs);
    window.addEventListener("focus", tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [initialNow, intervalMs]);

  return now;
}

export function TimeAgo({
  timestamp,
  initialNow,
}: {
  timestamp: string | null;
  initialNow: number;
}) {
  const now = useClock(initialNow, 15_000);
  const label = timestamp === null ? null : formatTimeAgo(timestamp, now);
  return label === null || timestamp === null ? (
    "unavailable"
  ) : (
    <time dateTime={timestamp} className="tabular-nums">
      {label}
    </time>
  );
}
