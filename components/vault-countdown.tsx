"use client";

import { useClock } from "@/components/relative-time";
import { formatResetIn, nextVaultReset } from "@/lib/vault";

export function VaultCountdown({
  period,
  initialNow,
}: {
  period: "daily" | "weekly";
  initialNow: number;
}) {
  const now = new Date(useClock(initialNow));
  return (
    <p className="text-sm text-mute">
      Resets in:{" "}
      <time dateTime={nextVaultReset(period, now).toISOString()} className="tabular-nums">
        {formatResetIn(period, now)}
      </time>
    </p>
  );
}
