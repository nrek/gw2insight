import Link from "next/link";
import { EventBoard } from "@/components/event-board";
import { EventTimeline } from "@/components/event-timeline";
import { EventTimerStrip } from "@/components/event-timer-strip";
import { QuerySelect } from "@/components/query-select";
import { getDb } from "@/lib/db";
import { catalogGaps, EVENT_CATALOG, eventMaps } from "@/lib/insight/events";
import { TIMER_DEFAULT_REGION, timerRegions } from "@/lib/insight/event-timers";
import { listInsightGoals } from "@/lib/insight/goals";
import { getActiveProfile } from "@/lib/session";
import { profileFreshness } from "@/lib/view";

const CENTRAL_TYRIA = "Central Tyria";

export default async function EventsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; map?: string }>;
}) {
  const { q = "", map = "" } = await searchParams;
  const active = await getActiveProfile();
  const db = active ? getDb() : null;
  const freshness = active && db ? profileFreshness(db, active.id) : null;
  const bosses = freshness?.rows.find((row) => row.resource === "worldbosses");
  const favorites = (active && db ? listInsightGoals(db, active.id) : [])
    .filter((goal) => goal.kind === "event" && goal.pinned)
    .map((goal) => {
      const payload = goal.payload as { bossId?: string } | null;
      return payload?.bossId ?? "";
    })
    .filter(Boolean);
  const maps = eventMaps();
  const regions = timerRegions();
  // One selector drives both the timer strip and the boss board: a region
  // picks the strip's timers (board shows the full Central Tyria catalog),
  // and a named Central Tyria map narrows the board instead.
  const selected = regions.includes(map) || maps.includes(map) ? map : CENTRAL_TYRIA;
  const timerRegion = regions.includes(selected) ? selected : TIMER_DEFAULT_REGION;
  const catalog = maps.includes(selected)
    ? EVENT_CATALOG.filter((entry) => entry.map === selected)
    : EVENT_CATALOG;
  const initialNow = Date.now();

  return (
    <section>
      {/* Timers only: fill the main column so the 2h tracks can breathe on wide
          monitors. Region selector stays flush with the strip's top-right. */}
      <div className="w-full">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="font-display text-4xl text-paper md:hidden">World Events</h1>
          <div className="ml-auto">
            <QuerySelect
              name="map"
              value={selected}
              label="Region / map"
              groups={[
                { label: "Regions", options: regions.map((value) => ({ value, label: value })) },
                {
                  label: "Central Tyria maps",
                  options: maps.map((value) => ({ value, label: value })),
                },
              ]}
            />
          </div>
        </div>
        <EventTimerStrip region={timerRegion} initialNow={initialNow} />
        <EventTimeline catalog={catalog} initialNow={initialNow} />
      </div>
      {/* Search filters the board below — keep both at reading width. */}
      <div className="mx-auto max-w-3xl">
        <form action="/events" className="mt-4">
          {selected !== CENTRAL_TYRIA ? <input type="hidden" name="map" value={selected} /> : null}
          <label className="grid gap-1 text-sm">
            Search
            <input
              name="q"
              defaultValue={q}
              className="rounded-md border border-line bg-ink px-3 py-2"
            />
          </label>
        </form>
        <EventBoard
          query={q}
          map={maps.includes(selected) ? selected : null}
          favorites={favorites}
          worldBosses={{
            payload: bosses?.payload ?? null,
            error: bosses?.error ?? (bosses ? null : "No world boss snapshot yet."),
          }}
          canPin={Boolean(active)}
          initialNow={initialNow}
        />
        <p className="mt-4 text-sm text-mute">
          Public boss ids still without a verified clock: {catalogGaps().join(", ")}.{" "}
          <Link href="/mastery" className="text-brass underline">
            Mastery points
          </Link>{" "}
          can link here when a point names one of these bosses.
        </p>
      </div>
    </section>
  );
}
