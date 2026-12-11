import Link from "next/link";
import { after } from "next/server";
import { BossCountdown } from "@/components/boss-countdown";
import { CopyButton, PinButton, Reveal } from "@/components/insight-controls";
import { QuerySelect } from "@/components/query-select";
import { getDb } from "@/lib/db";
import { EVENT_CATALOG } from "@/lib/insight/events";
import { scoreMastery, type AccountAchievement } from "@/lib/insight/mastery";
import {
  listMasteryRegions,
  masteryCatalogDue,
  masteryOpportunities,
  masteryRegionLabel,
  refreshMasteryCatalog,
} from "@/lib/insight/mastery-catalog";
import { getActiveProfile } from "@/lib/session";
import { WikiLink } from "@/components/wiki-link";
import { profileFreshness } from "@/lib/view";

export default async function MasteryPage({
  searchParams,
}: {
  searchParams: Promise<{ party?: string; timing?: string; activity?: string; region?: string }>;
}) {
  const query = await searchParams;
  const active = await getActiveProfile();
  const db = getDb();
  if (masteryCatalogDue(db))
    after(async () => {
      try {
        await refreshMasteryCatalog(db);
      } catch (error) {
        console.warn(
          "Mastery achievement refresh failed:",
          error instanceof Error ? error.message : "Unavailable.",
        );
      }
    });
  const regions = listMasteryRegions(db);
  const region =
    typeof query.region === "string" && regions.includes(query.region) ? query.region : "Tyria";
  const freshness = active ? profileFreshness(db, active.id) : null;
  const achievementRow = freshness?.rows.find((row) => row.resource === "achievements");
  const progressKnown = Boolean(
    achievementRow && !achievementRow.error && Array.isArray(achievementRow.payload),
  );
  const progress = progressKnown ? (achievementRow?.payload as AccountAchievement[]) : null;
  const rows = scoreMastery({
    catalog: masteryOpportunities(db, region),
    progress,
    progressKnown,
    region,
    filters: {
      party: query.party === "solo" || query.party === "group" ? query.party : "any",
      timing: query.timing === "timed" || query.timing === "anytime" ? query.timing : "any",
      activity: isActivity(query.activity) ? query.activity : "any",
      hideComplete: true,
    },
  });
  const initialNow = Date.now();

  return (
    <section className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="font-display text-4xl text-paper">Find my next Mastery Point</h1>
        <QuerySelect
          name="region"
          value={region}
          label="Region"
          options={regions.map((value) => ({ value, label: masteryRegionLabel(value) }))}
        />
      </div>
      {!progressKnown ? (
        <p className="mt-3 text-mute">
          Account progress is unavailable, so nothing is marked complete.
        </p>
      ) : null}
      <nav className="mt-4 flex flex-wrap gap-2 text-sm">
        <Filter href={filterHref(region)} label="All" />
        <Filter href={filterHref(region, "party", "solo")} label="Solo" />
        <Filter href={filterHref(region, "party", "group")} label="Group" />
        <Filter href={filterHref(region, "timing", "timed")} label="Timed" />
        <Filter href={filterHref(region, "timing", "anytime")} label="Anytime" />
        <Filter href={filterHref(region, "activity", "puzzle")} label="Puzzle" />
        <Filter href={filterHref(region, "activity", "boss")} label="Boss" />
      </nav>
      <ul className="mt-4 grid gap-3">
        {rows.map((row) => {
          const boss = row.linkedBossId
            ? EVENT_CATALOG.find((entry) => entry.id === row.linkedBossId)
            : null;
          return (
            <li key={row.achievementId} className="rounded-xl border border-line bg-panel p-4">
              <p className="text-xs tracking-wide text-brass uppercase">{row.status}</p>
              <h2 className="text-lg text-paper">{row.name}</h2>
              <p className="text-sm text-mute">
                {row.points} {masteryRegionLabel(row.region)} mastery point
                {row.points === 1 ? "" : "s"}
                {row.masteryPointId != null ? <> · id {row.masteryPointId}</> : null}
              </p>
              {row.requirement ? (
                <p className="mt-2 text-sm text-paper">{row.requirement}</p>
              ) : null}
              {row.tierCount != null ? (
                <p className="text-sm text-mute">Tier count from the API: {row.tierCount}.</p>
              ) : null}
              {row.map ? <p className="mt-2 text-sm text-mute">{row.map}</p> : null}
              {row.entrance ? <p className="mt-2 text-sm text-paper">{row.entrance}</p> : null}
              {row.access ? <p className="mt-2 text-sm text-mute">{row.access}</p> : null}
              {row.waypointName ? (
                <p className="mt-2 text-sm">Waypoint: {row.waypointName}</p>
              ) : null}
              {row.chatLink ? (
                <div className="mt-2">
                  <CopyButton value={row.chatLink} label="Copy waypoint" />
                </div>
              ) : null}
              {row.linkedBossId ? (
                <p className="mt-2 text-sm text-paper">
                  <BossCountdown utcMinutes={boss?.utcMinutes ?? null} initialNow={initialNow} />{" "}
                  <Link className="text-brass underline" href="/events">
                    Open World Events
                  </Link>
                </p>
              ) : null}
              {row.solution ? <Reveal text={row.solution} /> : null}
              <p className="mt-2 text-sm">
                <WikiLink href={row.wiki || undefined} />
              </p>
              {active ? (
                <div className="mt-3">
                  <PinButton
                    kind="mastery"
                    title={row.name}
                    payload={{ summary: row.entrance || row.requirement, href: "/mastery" }}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {rows.length === 0 ? (
        <p className="mt-4 text-mute">No opportunities match these filters.</p>
      ) : null}
    </section>
  );
}

function filterHref(region: string, key?: string, value?: string) {
  const params = new URLSearchParams();
  if (region !== "Tyria") params.set("region", region);
  if (key && value) params.set(key, value);
  return params.size ? `/mastery?${params}` : "/mastery";
}

function Filter({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="rounded-full border border-line px-3 py-1 text-paper">
      {label}
    </Link>
  );
}

function isActivity(
  value: string | undefined,
): value is "puzzle" | "story" | "fractal" | "dive" | "dungeon" | "boss" | "other" {
  return (
    value === "puzzle" ||
    value === "story" ||
    value === "fractal" ||
    value === "dive" ||
    value === "dungeon" ||
    value === "boss" ||
    value === "other"
  );
}
