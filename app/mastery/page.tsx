import { masteryNeeds, readTracks } from "@/lib/mastery-needs";
import Link from "next/link";
import { after } from "next/server";
import { BossCountdown } from "@/components/boss-countdown";
import { CopyButton, PinButton, Reveal } from "@/components/insight-controls";
import { QuerySelect } from "@/components/query-select";
import { getDb } from "@/lib/db";
import { EVENT_CATALOG } from "@/lib/insight/events";
import {
  masteryGameMode,
  scoreMastery,
  type AccountAchievement,
  type Activity,
  type MasteryStatus,
  type Party,
  type Timing,
} from "@/lib/insight/mastery";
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
  searchParams: Promise<{
    party?: string;
    timing?: string;
    activity?: string;
    region?: string;
    page?: string;
    browse?: string;
  }>;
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
  const training = freshness?.rows.find(
    (r) => r.resource === "account_masteries" && !r.error,
  )?.payload;
  const points = freshness?.rows.find((r) => r.resource === "mastery_points" && !r.error)
    ?.payload as { totals?: unknown } | undefined;
  const needs = masteryNeeds(
    readTracks(db, active?.id),
    Array.isArray(training) ? training.filter(Boolean) : [],
    Array.isArray(points?.totals) ? points.totals.filter(Boolean) : [],
  );
  const covered = needs && !needs.deficits.has(region);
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
  const pageSize = 12;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(query.page) || 1)));
  function pageHref(n: number) {
    const params = new URLSearchParams({ browse: "1", region, page: String(n) });
    for (const key of ["party", "timing", "activity"] as const) {
      const value = query[key];
      if (typeof value === "string") params.set(key, value);
    }
    return "/mastery?" + params;
  }
  const initialNow = Date.now();

  return (
    <section className="mx-auto w-full max-w-7xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="font-display text-4xl text-paper">Mastery points</h1>
        <QuerySelect
          name="region"
          resetPage
          value={region}
          label="Region"
          options={regions.map((value) => ({ value, label: masteryRegionLabel(value) }))}
        />
      </div>
      {covered && (
        <p className="mt-4 text-fog">
          {needs.complete
            ? "All reported tracks are fully trained."
            : "No additional points are needed for reported tracks in this region."}{" "}
          {query.browse !== "1" && (
            <a
              className="text-brass underline"
              href={"/mastery?browse=1&region=" + encodeURIComponent(region)}
            >
              Browse optional points
            </a>
          )}
        </p>
      )}
      {!progressKnown ? (
        <p className="mt-3 text-mute">
          Account progress is unavailable, so nothing is marked complete.
        </p>
      ) : null}
      {(!covered || query.browse === "1") && (
        <>
          <nav className="mt-4 flex flex-wrap gap-2 text-sm">
            <Filter href={filterHref(region)} label="All" />
            <Filter href={filterHref(region, "party", "solo")} label="Solo" />
            <Filter href={filterHref(region, "party", "group")} label="Group" />
            <Filter href={filterHref(region, "timing", "timed")} label="Timed" />
            <Filter href={filterHref(region, "timing", "anytime")} label="Anytime" />
            <Filter href={filterHref(region, "activity", "puzzle")} label="Puzzle" />
            <Filter href={filterHref(region, "activity", "boss")} label="Boss" />
          </nav>
          <ul className="mt-4 grid gap-4 lg:grid-cols-2">
            {rows.slice((page - 1) * pageSize, page * pageSize).map((row) => {
              const boss = row.linkedBossId
                ? EVENT_CATALOG.find((entry) => entry.id === row.linkedBossId)
                : null;
              return (
                <li key={row.achievementId} className="app-frame p-4">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold tracking-wide uppercase ${statusBadgeTone(row.status)}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`h-2 w-2 rounded-full ${statusDotTone(row.status)}`}
                      />
                      {statusLabel(row.status)}
                    </span>
                    <span className="rounded-full border border-selection/40 bg-selection/5 px-2.5 py-1 text-xs font-medium text-selection">
                      {masteryGameMode(row.activity)}
                    </span>
                    <span className="rounded-full border border-line px-2.5 py-1 text-xs text-fog">
                      {partyLabel(row.party)}
                    </span>
                    <span className="rounded-full border border-line px-2.5 py-1 text-xs text-fog">
                      {timingLabel(row.timing)}
                    </span>
                    <span className="rounded-full border border-line px-2.5 py-1 text-xs text-fog">
                      {activityLabel(row.activity)}
                    </span>
                  </div>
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
                      <BossCountdown
                        utcMinutes={boss?.utcMinutes ?? null}
                        initialNow={initialNow}
                      />{" "}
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
          {pages > 1 && (
            <nav
              aria-label="Mastery pages"
              className="mt-6 flex items-center justify-center gap-5 text-sm"
            >
              {page > 1 && (
                <Link className="py-3 text-brass underline" href={pageHref(page - 1)}>
                  Previous
                </Link>
              )}
              <span>
                Page {page} of {pages} · {rows.length} points
              </span>
              {page < pages && (
                <Link className="py-3 text-brass underline" href={pageHref(page + 1)}>
                  Next
                </Link>
              )}
            </nav>
          )}
          {rows.length === 0 ? (
            <p className="mt-4 text-mute">No opportunities match these filters.</p>
          ) : null}
        </>
      )}
    </section>
  );
}

function filterHref(region: string, key?: string, value?: string) {
  const params = new URLSearchParams();
  params.set("browse", "1");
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

function statusLabel(status: MasteryStatus) {
  if (status === "in-progress") return "In progress";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function statusBadgeTone(status: MasteryStatus) {
  switch (status) {
    case "eligible":
      return "border-selection/50 text-selection";
    case "in-progress":
      return "border-brass/50 text-brass";
    case "complete":
      return "border-action/50 text-action";
    case "gated":
      return "border-bad/50 text-bad";
    default:
      return "border-line text-mute";
  }
}

function statusDotTone(status: MasteryStatus) {
  switch (status) {
    case "eligible":
      return "bg-selection";
    case "in-progress":
      return "bg-action";
    case "complete":
      return "bg-action";
    case "gated":
      return "bg-bad";
    default:
      return "bg-mute";
  }
}

function partyLabel(party: Party) {
  if (party === "either") return "Solo or group";
  return party === "solo" ? "Solo" : "Group";
}

function timingLabel(timing: Timing) {
  return timing === "timed" ? "Timed" : "Anytime";
}

function activityLabel(activity: Activity) {
  switch (activity) {
    case "puzzle":
      return "Puzzle";
    case "story":
      return "Story";
    case "fractal":
      return "Fractal";
    case "dive":
      return "Diving";
    case "dungeon":
      return "Dungeon";
    case "boss":
      return "World boss";
    default:
      return "Other";
  }
}
