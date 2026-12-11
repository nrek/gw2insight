"use client";

import { useClock } from "@/components/relative-time";
import { formatCountdown, nextWindow } from "@/lib/insight/events";

export function BossCountdown({
  utcMinutes,
  initialNow,
}: {
  utcMinutes: number[] | null;
  initialNow: number;
}) {
  const now = new Date(useClock(initialNow));
  const { startsAt } = nextWindow(utcMinutes, now);
  return startsAt ? (
    <>
      Starts in{" "}
      <time dateTime={startsAt} className="tabular-nums">
        {formatCountdown(startsAt, now)}
      </time>
      .
    </>
  ) : (
    "No verified start time."
  );
}
