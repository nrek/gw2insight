const REGION_LINE = /^;\s*\[\[([^\]|#]+?)(?:\|[^\]]*)?\]\]/gm;
const REGION_HEADING = /<dt>\s*<a [^>]*title="([^"]+)"/g;
const PLACE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const REGION_ALIAS: Record<string, string> = {
  "Fractals of the Mists (region)": "Fractals of the Mists",
  "World vs. World": "World versus World",
};

const REGIONS = new Set([
  "Ascalon",
  "Cantha",
  "Castora",
  "Crystal Desert",
  "Fractals of the Mists",
  "Heart of Maguuma",
  "Horn of Maguuma",
  "Janthir",
  "Kryta",
  "Mad King's Realm",
  "Maguuma Jungle",
  "Maguuma Wastes",
  "Nayos",
  "Player vs. Player",
  "Realm of Torment",
  "Ring of Fire",
  "Ruins of Orr",
  "Sea of Sorrows",
  "Shiverpeak Mountains",
  "The Mists",
  "Wintersday Celebration",
  "World versus World",
]);

export function regionsInGuide(source: string) {
  const names = new Set<string>();
  const add = (raw: string) => {
    const cleaned = raw.replace(/_/g, " ").trim();
    const name = REGION_ALIAS[cleaned] ?? cleaned;
    if (REGIONS.has(name)) names.add(name);
  };
  for (const match of source.matchAll(REGION_LINE)) add(match[1]);
  for (const match of source.matchAll(REGION_HEADING)) add(match[1]);
  return [...names];
}

export function limitedRegions(regions: string[]) {
  const unique = [...new Set(regions.map((region) => region.trim()).filter(Boolean))];
  return unique.length > 0 && unique.length < 4 ? unique : [];
}

export function gatheredPages(payload: unknown) {
  const results = (payload as { query?: { results?: Record<string, unknown> } } | null)?.query
    ?.results;
  if (!results) return [];
  const pages = new Set<string>();
  for (const key of Object.keys(results)) {
    const title = key.split("#")[0].replace(/_/g, " ").trim();
    if (title) pages.add(title);
  }
  return [...pages];
}

export function wikitextOf(payload: unknown) {
  const parsed = (
    payload as { parse?: { wikitext?: { "*"?: unknown }; text?: { "*"?: unknown } } } | null
  )?.parse;
  const text = parsed?.text?.["*"] ?? parsed?.wikitext?.["*"];
  return typeof text === "string" ? text : "";
}

export function askUrl(name: string) {
  const safe = name.replace(/[\[\]]/g, "");
  const query = `[[Gathered item::${safe}]]|limit=12`;
  return `https://wiki.guildwars2.com/api.php?action=ask&format=json&query=${encodeURIComponent(query)}`;
}

export function parseUrl(title: string) {
  return `https://wiki.guildwars2.com/api.php?action=parse&page=${encodeURIComponent(title)}&prop=text&format=json`;
}

export type PlaceRecord = {
  regions: string[];
  gathered: boolean;
};

export function readPlaceCache(
  row: { regions: string; gathered: number; checked_at: string } | undefined,
  now = Date.now(),
): PlaceRecord | null {
  if (!row) return null;
  const checked = Date.parse(row.checked_at);
  if (!Number.isFinite(checked) || now - checked > PLACE_TTL_MS) return null;
  try {
    const regions = JSON.parse(row.regions) as unknown;
    return {
      regions: Array.isArray(regions)
        ? regions.filter((region): region is string => typeof region === "string")
        : [],
      gathered: Number(row.gathered) === 1,
    };
  } catch {
    return null;
  }
}

export async function placesFromWiki(
  name: string,
  get: (url: string) => Promise<unknown | null>,
): Promise<PlaceRecord | null> {
  const asked = await get(askUrl(name));
  if (asked === null) return null;
  const pages = gatheredPages(asked);
  const titles = [name, ...pages.filter((page) => page !== name)].slice(0, 6);
  const bodies = await Promise.all(titles.map((title) => get(parseUrl(title))));
  const readable = bodies.filter((body) => body !== null);
  if (readable.length === 0) return null;
  const regions = limitedRegions(readable.flatMap((body) => regionsInGuide(wikitextOf(body))));
  return { regions, gathered: pages.length > 0 };
}
