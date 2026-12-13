import { createHash } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { openDatabase, databasePath } from "../lib/db";
import {
  replaceProgressionFamily,
  type ProgressionCatalogFamily,
} from "../lib/progression-catalog";

const API = "https://api.guildwars2.com";
const WIKI_API = "https://wiki.guildwars2.com/api.php";
const OUTPUT_PATH = path.resolve(process.cwd(), "lib/generated/progression-catalog.json");
const headers = {
  "User-Agent": "GW2Insight progression catalog refresh (+https://gw2insight.com)",
};

type JsonRecord = Record<string, unknown>;
type Entry = { id: string; name: string; payload: JsonRecord };
type Family = {
  source: string;
  sourceUrl: string;
  revision: string;
  entries: Entry[];
};

const MOUNT_GUIDANCE: Record<string, Omit<JsonRecord, "id" | "name">> = {
  raptor: {
    use: "Long horizontal leaps",
    firstStep: "Confirm the permanent Path of Fire or alternate account unlock.",
    branches: ["Path of Fire story", "Expansion alternate access"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Raptor",
  },
  springer: {
    use: "Vertical traversal",
    firstStep: "Reach Highjump Ranch and complete the local unlock requirements.",
    branches: ["Highjump Ranch", "Alternate expansion access"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Springer",
  },
  skimmer: {
    use: "Water and hazard traversal",
    firstStep: "Reach Skimmer Ranch and complete its local unlock route.",
    branches: ["Skimmer Ranch", "Underwater mastery follow-up"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Skimmer",
  },
  jackal: {
    use: "Sand portals and rapid evasion",
    firstStep: "Reach Sand Jackal Run with the required traversal access.",
    branches: ["Sand Jackal Run"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Jackal",
  },
  griffon: {
    use: "Fast aerial traversal",
    firstStep: "Finish the Path of Fire story, then begin the Open Skies collections.",
    branches: ["Open Skies regional collections"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Griffon",
  },
  roller_beetle: {
    use: "High-speed ground traversal",
    firstStep: "Begin the Beetle Juice collection after its Living World story gate.",
    branches: ["Beetle Juice", "Beetle Saddle", "Beetle Feed"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Roller_Beetle",
  },
  warclaw: {
    use: "WvW and open-world mobility",
    firstStep: "Choose the current WvW or Janthir acquisition route.",
    branches: ["World vs. World", "Janthir Wilds"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Warclaw",
  },
  skyscale: {
    use: "Hovering and precision flight",
    firstStep: "Choose the Living World Season 4 or Secrets of the Obscure route.",
    branches: ["Living World Season 4", "Secrets of the Obscure"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Skyscale",
  },
  siege_turtle: {
    use: "Two-player siege mount",
    firstStep: "Obtain a turtle egg through a verified route, then begin Raising a Mount.",
    branches: ["Raising a Mount", "Egg acquisition alternatives"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Siege_Turtle",
  },
};

async function getJson(url: string | URL): Promise<unknown> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(45_000) });
    if (response.ok) return response.json();
    if (![403, 429, 502, 503, 504].includes(response.status) || attempt === 4) {
      throw new Error(`${response.status} ${response.statusText}: ${url}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000 * 2 ** attempt));
  }
  throw new Error(`Unreachable retry state: ${url}`);
}

function records(value: unknown): JsonRecord[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is JsonRecord => Boolean(entry) && typeof entry === "object")
    : [];
}

async function arenaNetMounts(): Promise<Entry[]> {
  const rows = records(await getJson(`${API}/v2/mounts/types?ids=all`));
  const found = new Map<string, Entry>();
  for (const row of rows) {
    if (typeof row.id !== "string" || typeof row.name !== "string") continue;
    const guidance = MOUNT_GUIDANCE[row.id];
    if (!guidance) continue;
    found.set(row.id, {
      id: row.id,
      name: row.name,
      payload: { ...row, ...guidance, id: row.id, name: row.name },
    });
  }
  for (const [id, guidance] of Object.entries(MOUNT_GUIDANCE)) {
    if (found.has(id)) continue;
    const name = id
      .split("_")
      .map((part) => `${part[0]?.toUpperCase() ?? ""}${part.slice(1)}`)
      .join(" ");
    found.set(id, { id, name, payload: { ...guidance, id, name, apiMissing: true } });
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function arenaNetCollections(): Promise<Entry[]> {
  const categories = records(await getJson(`${API}/v2/achievements/categories?ids=all`));
  const categoryByAchievement = new Map<number, Array<{ id: number; name: string }>>();
  const ids = new Set<number>();
  for (const category of categories) {
    if (typeof category.id !== "number" || typeof category.name !== "string") continue;
    const achievements = Array.isArray(category.achievements)
      ? category.achievements.filter((id): id is number => typeof id === "number")
      : [];
    for (const id of achievements) {
      ids.add(id);
      const list = categoryByAchievement.get(id) ?? [];
      list.push({ id: category.id, name: category.name });
      categoryByAchievement.set(id, list);
    }
  }
  const allIds = [...ids];
  const definitions: JsonRecord[] = [];
  for (let offset = 0; offset < allIds.length; offset += 150) {
    const batch = allIds.slice(offset, offset + 150);
    definitions.push(...records(await getJson(`${API}/v2/achievements?ids=${batch.join(",")}`)));
    console.log(
      `ArenaNet achievements ${Math.min(offset + batch.length, allIds.length)}/${allIds.length}`,
    );
  }
  return definitions
    .filter((row) => {
      if (row.type === "ItemSet") return true;
      if (typeof row.id !== "number") return false;
      return (categoryByAchievement.get(row.id) ?? []).some((category) =>
        /collection/i.test(category.name),
      );
    })
    .flatMap((row) => {
      if (typeof row.id !== "number" || typeof row.name !== "string") return [];
      return [
        {
          id: String(row.id),
          name: row.name,
          payload: {
            ...row,
            categoryIds: (categoryByAchievement.get(row.id) ?? []).map((entry) => entry.id),
            categories: (categoryByAchievement.get(row.id) ?? []).map((entry) => entry.name),
            sourceUrl: `https://wiki.guildwars2.com/wiki/${encodeURIComponent(row.name.replaceAll(" ", "_"))}`,
          },
        },
      ];
    })
    .sort((a, b) => a.name.localeCompare(b.name) || Number(a.id) - Number(b.id));
}

function fractalFamilies(revision: string) {
  const tiers: Entry[] = [
    { id: "1", name: "Tier 1", payload: { tier: 1, minLevel: 1, maxLevel: 25, nextTierAt: 26 } },
    { id: "2", name: "Tier 2", payload: { tier: 2, minLevel: 26, maxLevel: 50, nextTierAt: 51 } },
    { id: "3", name: "Tier 3", payload: { tier: 3, minLevel: 51, maxLevel: 75, nextTierAt: 76 } },
    {
      id: "4",
      name: "Tier 4",
      payload: { tier: 4, minLevel: 76, maxLevel: 100, nextTierAt: null },
    },
  ];
  const scales: Entry[] = Array.from({ length: 100 }, (_, index) => {
    const level = index + 1;
    const tier = level <= 25 ? 1 : level <= 50 ? 2 : level <= 75 ? 3 : 4;
    return {
      id: String(level),
      name: `Scale ${level}`,
      payload: { level, tier, nextLevel: level < 100 ? level + 1 : null },
    };
  });
  const base = {
    source: "Guild Wars 2 Wiki",
    sourceUrl: "https://wiki.guildwars2.com/wiki/Fractals_of_the_Mists",
    revision,
  };
  return {
    "fractal-tiers": { ...base, entries: tiers },
    "fractal-scales": { ...base, entries: scales },
  } satisfies Record<"fractal-tiers" | "fractal-scales", Family>;
}

async function wikiRevision(title: string) {
  const url = new URL(WIKI_API);
  url.search = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    prop: "revisions",
    rvprop: "ids|timestamp",
    redirects: "1",
    titles: title,
  }).toString();
  const response = (await getJson(url)) as JsonRecord;
  const pages = records((response.query as JsonRecord | undefined)?.pages);
  const revision = records(pages[0]?.revisions)[0];
  return `${revision?.revid ?? "unknown"}@${revision?.timestamp ?? "unknown"}`;
}

function revision(entries: Entry[]) {
  return createHash("sha256").update(JSON.stringify(entries)).digest("hex").slice(0, 16);
}

async function main() {
  const refreshedAt = new Date().toISOString();
  const [mounts, collections, fractalRevision] = await Promise.all([
    arenaNetMounts(),
    arenaNetCollections(),
    wikiRevision("Fractals of the Mists"),
  ]);
  if (mounts.length < 9) throw new Error(`Expected at least 9 mount types, got ${mounts.length}`);
  if (collections.length < 100)
    throw new Error(`Collection catalog unexpectedly small: ${collections.length}`);
  const fractals = fractalFamilies(fractalRevision);
  const families: Record<ProgressionCatalogFamily, Family> = {
    mounts: {
      source: "ArenaNet API + Guild Wars 2 Wiki",
      sourceUrl: `${API}/v2/mounts/types`,
      revision: revision(mounts),
      entries: mounts,
    },
    collections: {
      source: "ArenaNet API",
      sourceUrl: `${API}/v2/achievements`,
      revision: revision(collections),
      entries: collections,
    },
    ...fractals,
  };
  const snapshot = { schemaVersion: 1, refreshedAt, families };
  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  const temporary = `${OUTPUT_PATH}.tmp`;
  await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
  await rename(temporary, OUTPUT_PATH);

  const db = openDatabase(databasePath());
  for (const [family, definition] of Object.entries(families) as Array<
    [ProgressionCatalogFamily, Family]
  >) {
    replaceProgressionFamily(db, {
      family,
      ...definition,
      checkedAt: refreshedAt,
      refreshedAt,
    });
  }
  db.close();
  console.log(
    `wrote ${mounts.length} mounts, ${collections.length} collections, ${fractals["fractal-scales"].entries.length} fractal scales to the bundle and ${databasePath()}`,
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
