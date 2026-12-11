export type BossSchedule = {
  id: string;
  name: string;
  kind: "boss" | "event";
  zone: string | null;
  map: string;
  area: string;
  waypointName: string | null;
  chatLink: string | null;
  wiki: string;
  utcMinutes: number[] | null;
  preEvent: string | null;
  appearance: string | null;
  source: string;
};

const WIKI_SCHEDULE = "https://wiki.guildwars2.com/wiki/World_boss";

function at(times: string[]) {
  return times.map((time) => {
    const [hour, minute] = time.split(":").map(Number);
    return hour * 60 + minute;
  });
}

function boss(
  id: string,
  name: string,
  zone: string,
  area: string,
  times: string[],
  extra: Partial<Pick<BossSchedule, "waypointName" | "preEvent" | "appearance" | "wiki">> = {},
): BossSchedule {
  return {
    id,
    name,
    kind: "boss",
    zone,
    map: zone,
    area,
    waypointName: extra.waypointName ?? null,
    chatLink: null,
    wiki: extra.wiki ?? `https://wiki.guildwars2.com/wiki/${name.replaceAll(" ", "_")}`,
    utcMinutes: at(times),
    preEvent: extra.preEvent ?? null,
    appearance: extra.appearance ?? null,
    source: WIKI_SCHEDULE,
  };
}

/** Scheduled world event that is not a world boss (wiki-verified clocks only). */
function worldEvent(
  id: string,
  name: string,
  map: string,
  area: string,
  times: string[],
  extra: Partial<Pick<BossSchedule, "preEvent" | "appearance" | "wiki" | "source">> = {},
): BossSchedule {
  return {
    id,
    name,
    kind: "event",
    zone: map,
    map,
    area,
    waypointName: null,
    chatLink: null,
    wiki: extra.wiki ?? `https://wiki.guildwars2.com/wiki/${name.replaceAll(" ", "_")}`,
    utcMinutes: at(times),
    preEvent: extra.preEvent ?? null,
    appearance: extra.appearance ?? null,
    source: extra.source ?? WIKI_SCHEDULE,
  };
}

export const EVENT_CATALOG: BossSchedule[] = [
  boss(
    "admiral_taidha_covington",
    "Admiral Taidha Covington",
    "Bloodtide Coast",
    "Laughing Gull Island",
    ["00:00", "03:00", "06:00", "09:00", "12:00", "15:00", "18:00", "21:00"],
  ),
  boss("svanir_shaman_chief", "Svanir Shaman Chief", "Wayfarer Foothills", "Hunter's Lake", [
    "00:15",
    "02:15",
    "04:15",
    "06:15",
    "08:15",
    "10:15",
    "12:15",
    "14:15",
    "16:15",
    "18:15",
    "20:15",
    "22:15",
  ]),
  boss("megadestroyer", "Megadestroyer", "Mount Maelstrom", "Maelstrom's Bile", [
    "00:30",
    "03:30",
    "06:30",
    "09:30",
    "12:30",
    "15:30",
    "18:30",
    "21:30",
  ]),
  boss("fire_elemental", "Fire Elemental", "Metrica Province", "Thaumanova Reactor", [
    "00:45",
    "02:45",
    "04:45",
    "06:45",
    "08:45",
    "10:45",
    "12:45",
    "14:45",
    "16:45",
    "18:45",
    "20:45",
    "22:45",
  ]),
  boss("the_shatterer", "The Shatterer", "Blazeridge Steppes", "Lowland Burns", [
    "01:00",
    "04:00",
    "07:00",
    "10:00",
    "13:00",
    "16:00",
    "19:00",
    "22:00",
  ]),
  boss(
    "triple_trouble_wurm",
    "Evolved Jungle Wurm",
    "Bloodtide Coast",
    "Firth of Revanion",
    ["01:00", "04:00", "08:00", "12:30", "17:00", "20:00"],
    { wiki: "https://wiki.guildwars2.com/wiki/Triple_Trouble" },
  ),
  boss("great_jungle_wurm", "Great Jungle Wurm", "Caledon Forest", "Wychmire Swamp", [
    "01:15",
    "03:15",
    "05:15",
    "07:15",
    "09:15",
    "11:15",
    "13:15",
    "15:15",
    "17:15",
    "19:15",
    "21:15",
    "23:15",
  ]),
  boss("modniir_ulgoth", "Modniir Ulgoth", "Harathi Hinterlands", "Modniir Gorge", [
    "01:30",
    "04:30",
    "07:30",
    "10:30",
    "13:30",
    "16:30",
    "19:30",
    "22:30",
  ]),
  boss(
    "shadow_behemoth",
    "Shadow Behemoth",
    "Queensdale",
    "Godslost Swamp",
    [
      "01:45",
      "03:45",
      "05:45",
      "07:45",
      "09:45",
      "11:45",
      "13:45",
      "15:45",
      "17:45",
      "19:45",
      "21:45",
      "23:45",
    ],
    {
      waypointName: "Godslost Waypoint",
      preEvent: "Portals to the Underworld open before the behemoth can be targeted.",
      appearance:
        "The wiki schedule lists these UTC starts. The boss is not targetable until the portals are destroyed.",
    },
  ),
  boss("inquest_golem_mark_ii", "Inquest Golem Mark II", "Mount Maelstrom", "Whitland Flats", [
    "02:00",
    "05:00",
    "08:00",
    "11:00",
    "14:00",
    "17:00",
    "20:00",
    "23:00",
  ]),
  boss("karka_queen", "Karka Queen", "Southsun Cove", "Driftglass Springs", [
    "02:00",
    "06:00",
    "10:30",
    "15:00",
    "18:00",
    "23:00",
  ]),
  boss("claw_of_jormag", "Claw of Jormag", "Frostgorge Sound", "Frostwalk Tundra", [
    "02:30",
    "05:30",
    "08:30",
    "11:30",
    "14:30",
    "17:30",
    "20:30",
    "23:30",
  ]),
  boss(
    "tequatl_the_sunless",
    "Tequatl the Sunless",
    "Sparkfly Fen",
    "Splintered Coast",
    ["00:00", "03:00", "07:00", "11:30", "16:00", "19:00"],
    {
      preEvent: "Defend the megalaser and the three batteries before Tequatl lands.",
      appearance:
        "The wiki table lists these as the event start, which is earlier than the landing.",
    },
  ),
  // World events beyond bosses. The Ley-Line Anomaly rotates between three maps
  // on a fixed 6-hour cycle (wiki: spawns every 2 hours at :20, same map every 6 hours).
  worldEvent(
    "ley_line_anomaly_timberline_falls",
    "Legendary Ley-Line Anomaly",
    "Timberline Falls",
    "Roams across the map",
    ["00:20", "06:20", "12:20", "18:20"],
    {
      wiki: "https://wiki.guildwars2.com/wiki/Ley-Line_Anomaly",
      source: "https://wiki.guildwars2.com/wiki/Ley-Line_Anomaly",
    },
  ),
  worldEvent(
    "ley_line_anomaly_iron_marches",
    "Legendary Ley-Line Anomaly",
    "Iron Marches",
    "Roams across the map",
    ["02:20", "08:20", "14:20", "20:20"],
    {
      wiki: "https://wiki.guildwars2.com/wiki/Ley-Line_Anomaly",
      source: "https://wiki.guildwars2.com/wiki/Ley-Line_Anomaly",
    },
  ),
  worldEvent(
    "ley_line_anomaly_gendarran_fields",
    "Legendary Ley-Line Anomaly",
    "Gendarran Fields",
    "Roams across the map",
    ["04:20", "10:20", "16:20", "22:20"],
    {
      wiki: "https://wiki.guildwars2.com/wiki/Ley-Line_Anomaly",
      source: "https://wiki.guildwars2.com/wiki/Ley-Line_Anomaly",
    },
  ),
];

export const PUBLIC_WORLD_BOSS_IDS = [
  "admiral_taidha_covington",
  "claw_of_jormag",
  "drakkar",
  "fire_elemental",
  "great_jungle_wurm",
  "inquest_golem_mark_ii",
  "karka_queen",
  "megadestroyer",
  "mists_and_monsters_titans",
  "modniir_ulgoth",
  "shadow_behemoth",
  "svanir_shaman_chief",
  "tequatl_the_sunless",
  "the_shatterer",
  "triple_trouble_wurm",
] as const;

export function catalogGaps(catalog = EVENT_CATALOG) {
  const covered = new Set(
    catalog.filter((entry) => entry.utcMinutes != null).map((entry) => entry.id),
  );
  return PUBLIC_WORLD_BOSS_IDS.filter((id) => !covered.has(id));
}

export type BossWindow = {
  phase: "upcoming" | "at-window" | "unscheduled";
  startsAt: string | null;
  localLabel: string | null;
};

export function nextWindow(minutes: number[] | null, now: Date, timeZone?: string): BossWindow {
  if (!minutes || minutes.length === 0) {
    return { phase: "unscheduled", startsAt: null, localLabel: null };
  }
  const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const nowMs = now.getTime();
  const ordered = [...minutes].sort((a, b) => a - b);
  let start = day + ordered[0] * 60_000 + 86_400_000;
  let phase: BossWindow["phase"] = "upcoming";
  for (const minute of ordered) {
    const candidate = day + minute * 60_000;
    if (candidate >= nowMs) {
      start = candidate;
      if (candidate === nowMs) phase = "at-window";
      break;
    }
  }
  const startsAt = new Date(start).toISOString();
  const localLabel = timeZone
    ? new Intl.DateTimeFormat("en-US", {
        timeZone,
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(start))
    : null;
  return { phase, startsAt, localLabel };
}

export const UPCOMING_WINDOW_MS = 4 * 60 * 60 * 1000;

export type UpcomingBoss = {
  boss: BossSchedule;
  startsAt: string;
};

export function upcomingBosses(
  catalog: BossSchedule[],
  now: Date,
  windowMs = UPCOMING_WINDOW_MS,
): UpcomingBoss[] {
  const rows: UpcomingBoss[] = [];
  for (const entry of catalog) {
    const window = nextWindow(entry.utcMinutes, now);
    if (!window.startsAt) continue;
    const remaining = Date.parse(window.startsAt) - now.getTime();
    if (remaining < 0 || remaining > windowMs) continue;
    rows.push({ boss: entry, startsAt: window.startsAt });
  }
  rows.sort(
    (a, b) => a.startsAt.localeCompare(b.startsAt) || a.boss.name.localeCompare(b.boss.name),
  );
  return rows;
}

export const TIMELINE_WINDOW_MS = 2 * 60 * 60 * 1000;

export type TimelineMarker = {
  id: string;
  name: string;
  kind: "boss" | "event";
  map: string;
  startsAt: string;
  msUntil: number;
};

/**
 * Every scheduled start inside the window, one marker per start (an entry can
 * appear twice). `lookbackMs` extends the window before now so a chart can
 * preview starts that just passed (negative `msUntil`).
 */
export function timelineMarkers(
  catalog: BossSchedule[],
  now: Date,
  windowMs = TIMELINE_WINDOW_MS,
  lookbackMs = 0,
): TimelineMarker[] {
  const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const markers: TimelineMarker[] = [];
  for (const entry of catalog) {
    if (!entry.utcMinutes) continue;
    for (const minute of entry.utcMinutes) {
      // The previous-day offset catches a lookback window that crosses UTC midnight.
      for (const offset of [-86_400_000, 0, 86_400_000]) {
        const start = day + minute * 60_000 + offset;
        const msUntil = start - now.getTime();
        if (msUntil < -lookbackMs || msUntil > windowMs) continue;
        markers.push({
          id: entry.id,
          name: entry.name,
          kind: entry.kind,
          map: entry.map,
          startsAt: new Date(start).toISOString(),
          msUntil,
        });
      }
    }
  }
  markers.sort((a, b) => a.msUntil - b.msUntil || a.name.localeCompare(b.name));
  return markers;
}

/** Distinct maps with at least one scheduled entry, sorted by name. */
export function eventMaps(catalog = EVENT_CATALOG): string[] {
  return [...new Set(catalog.map((entry) => entry.map))].sort((a, b) => a.localeCompare(b));
}

export function formatCountdown(startsAt: string, now: Date) {
  const remaining = Math.max(0, Date.parse(startsAt) - now.getTime());
  const totalSeconds = Math.ceil(remaining / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

export function bossCompletion(input: { payload: unknown; error: string | null; bossId: string }) {
  if (
    input.error ||
    !Array.isArray(input.payload) ||
    input.payload.some((entry) => typeof entry !== "string")
  ) {
    return "unavailable" as const;
  }
  return input.payload.includes(input.bossId) ? ("done" as const) : ("open" as const);
}
