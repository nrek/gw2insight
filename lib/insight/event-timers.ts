import raw from "@/lib/insight/event-timer-data.json";

/**
 * Meta event rotations for the Events screen's timer strip, from the GW2 wiki
 * event timer dataset (`Widget:Event timer/data.json`, vendored as
 * `event-timer-data.json`; see `config.version` inside it). Rows repeat from
 * UTC midnight: an optional `partial` prefix, then the `pattern` tiles the
 * rest of the day. A day's layout clips at 24h — overlong rows (hard world
 * bosses) duplicate the next morning, so the clip is seamless.
 */

type RawStep = { r: number | string; d: number };
type RawSegment = { name: string; link?: string; chatlink?: string; bg?: unknown };
type RawRow = {
  category: string;
  name: string;
  segments: Record<string, RawSegment>;
  sequences: { partial?: RawStep[]; pattern?: RawStep[] };
};

export const TIMER_DEFAULT_REGION = "Central Tyria";
/** The wiki dataset says "Core Tyria"; the game and this app say "Central Tyria". */
const CATEGORY_LABELS: Record<string, string> = { "Core Tyria": TIMER_DEFAULT_REGION };

const DAY_MIN = 24 * 60;
const DAY_MS = DAY_MIN * 60_000;

export type TimerSlice = {
  name: string;
  /** Wiki page title for the phase, when the dataset names one. */
  link: string | null;
  chatLink?: string;
  start: number;
  end: number;
  /** Flat RGB from the dataset; gradient phases keep their ending color; gaps are null. */
  color: [number, number, number] | null;
};

export type TimerRow = { id: string; name: string; slices: TimerSlice[] };

const ROWS: Array<RawRow & { id: string }> = Object.entries(raw.events as Record<string, RawRow>)
  .map(([id, row]) => ({ id, ...row }))
  .filter((row) => row.name !== "" && row.category !== "");

function regionOf(row: RawRow): string {
  return CATEGORY_LABELS[row.category] ?? row.category;
}

/** Dataset-ordered region names for the strip's dropdown. */
export function timerRegions(): string[] {
  const seen = new Set<string>();
  const regions: string[] = [];
  for (const row of ROWS) {
    const region = regionOf(row);
    if (seen.has(region)) continue;
    seen.add(region);
    regions.push(region);
  }
  return regions;
}

function segmentColor(bg: unknown): [number, number, number] | null {
  if (!Array.isArray(bg) || bg.length === 0) return null;
  // A gradient phase (dusk, dawn) is a pair of colors; its end color reads best on one block.
  const flat = Array.isArray(bg[0]) ? bg[bg.length - 1] : bg;
  if (!Array.isArray(flat) || flat.length < 3) return null;
  return [Number(flat[0]), Number(flat[1]), Number(flat[2])];
}

type DaySlice = { segment: string; startMin: number; endMin: number };

const dayLayouts = new Map<string, DaySlice[]>();

/** One UTC day of a row: partial prefix, then the pattern tiles to midnight. */
function dayLayout(row: RawRow & { id: string }): DaySlice[] {
  const cached = dayLayouts.get(row.id);
  if (cached) return cached;
  const slices: DaySlice[] = [];
  let cursor = 0;
  const push = (step: RawStep) => {
    if (cursor >= DAY_MIN || step.d <= 0) return;
    const end = Math.min(DAY_MIN, cursor + step.d);
    slices.push({ segment: String(step.r), startMin: cursor, endMin: end });
    cursor = end;
  };
  for (const step of row.sequences.partial ?? []) push(step);
  const pattern = row.sequences.pattern ?? [];
  const patternLength = pattern.reduce((sum, step) => sum + step.d, 0);
  if (patternLength > 0) {
    while (cursor < DAY_MIN) for (const step of pattern) push(step);
  }
  dayLayouts.set(row.id, slices);
  return slices;
}

/**
 * Rows of one region with every named slice that intersects the window,
 * midnight seams merged. Gap segments (unnamed) are omitted; the strip
 * renders them as empty track.
 */
export function timerRows(region: string, windowStart: number, windowEnd: number): TimerRow[] {
  const rows: TimerRow[] = [];
  for (const row of ROWS) {
    if (regionOf(row) !== region) continue;
    const slices: TimerSlice[] = [];
    const firstDay = Math.floor(windowStart / DAY_MS);
    const lastDay = Math.floor((windowEnd - 1) / DAY_MS);
    for (let day = firstDay; day <= lastDay; day += 1) {
      const dayStart = day * DAY_MS;
      for (const piece of dayLayout(row)) {
        const start = dayStart + piece.startMin * 60_000;
        const end = dayStart + piece.endMin * 60_000;
        if (end <= windowStart || start >= windowEnd) continue;
        const segment = row.segments[piece.segment];
        if (!segment || segment.name === "") continue;
        const previous = slices.at(-1);
        if (previous && previous.name === segment.name && previous.end === start) {
          previous.end = end;
          continue;
        }
        slices.push({
          name: segment.name,
          link: segment.link ?? null,
          ...(segment.chatlink ? { chatLink: segment.chatlink.trim() } : {}),
          start,
          end,
          color: segmentColor(segment.bg),
        });
      }
    }
    rows.push({ id: row.id, name: row.name, slices });
  }
  return rows;
}

// The recurring festival timetable has no season dates. Day/night tracks and
// regional PvP brackets also aren't open-world activities.
export function currentWorldEvents(now: number) {
  const margin = 3 * 60 * 60_000;
  return timerRegions()
    .flatMap((region) =>
      timerRows(region, now - margin, now + margin).flatMap((row) => {
        if (/^(festival-|core-at(?:eu|na)$)|-dn$/.test(row.id)) return [];
        const phase = row.slices.find((s) => s.start <= now && now < s.end);
        if (!phase || phase.name === "Reset") return [];
        const boss = row.id === "core-wb" || row.id === "core-hwb";
        const locationFirst = ["core-la", "core-fi", "public-con"].includes(row.id);
        return [
          {
            ...phase,
            id: row.id,
            boss,
            region,
            title: locationFirst
              ? row.name
              : phase.name === "(continued)"
                ? (phase.link ?? row.name)
                : phase.name,
            location: locationFirst ? phase.name : row.name,
          },
        ];
      }),
    )
    .sort((a, b) => Number(b.boss) - Number(a.boss) || b.start - a.start);
}
