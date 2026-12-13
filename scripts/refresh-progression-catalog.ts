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
    firstStep: "Finish the Path of Fire story, then complete the six Open Skies collections.",
    branches: ["Open Skies regional collections"],
    collectionIds: [3634, 3686, 3834, 3856, 3662, 3758],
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

const MOUNT_API_IDS: Record<string, string> = {
  turtle: "siege_turtle",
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

async function arenaNetRecordsByIds(endpoint: string, ids: number[], label: string) {
  const found = new Map<number, JsonRecord>();
  const batches = Array.from({ length: Math.ceil(ids.length / 150) }, (_, index) =>
    ids.slice(index * 150, index * 150 + 150),
  );
  for (let offset = 0; offset < batches.length; offset += 6) {
    const window = batches.slice(offset, offset + 6);
    const results = await Promise.all(
      window.map((batch) => getJson(`${API}${endpoint}?ids=${batch.join(",")}`).then(records)),
    );
    for (const row of results.flat()) if (typeof row.id === "number") found.set(row.id, row);
    console.log(`${label} ${Math.min((offset + window.length) * 150, ids.length)}/${ids.length}`);
  }
  return found;
}

async function arenaNetMounts(): Promise<Entry[]> {
  const [rows, skins] = await Promise.all([
    getJson(`${API}/v2/mounts/types?ids=all`).then(records),
    getJson(`${API}/v2/mounts/skins?ids=all`).then(records),
  ]);
  const skinById = new Map(
    skins.flatMap((skin) => (typeof skin.id === "number" ? ([[skin.id, skin]] as const) : [])),
  );
  const found = new Map<string, Entry>();
  for (const row of rows) {
    if (typeof row.id !== "string" || typeof row.name !== "string") continue;
    const id = MOUNT_API_IDS[row.id] ?? row.id;
    const guidance = MOUNT_GUIDANCE[id];
    if (!guidance) continue;
    const fallbackSkinId = Array.isArray(row.skins)
      ? row.skins.find((id): id is number => typeof id === "number")
      : undefined;
    const defaultSkin = skinById.get(
      typeof row.default_skin === "number" ? row.default_skin : (fallbackSkinId ?? -1),
    );
    const firstSkin = skins.find((skin) => skin.mount === row.id);
    found.set(id, {
      id,
      name: row.name,
      payload: {
        ...row,
        ...guidance,
        id,
        name: row.name,
        icon:
          typeof defaultSkin?.icon === "string"
            ? defaultSkin.icon
            : typeof firstSkin?.icon === "string"
              ? firstSkin.icon
              : undefined,
      },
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
  const achievementBatches = Array.from({ length: Math.ceil(allIds.length / 150) }, (_, index) =>
    allIds.slice(index * 150, index * 150 + 150),
  );
  for (let offset = 0; offset < achievementBatches.length; offset += 6) {
    const window = achievementBatches.slice(offset, offset + 6);
    const results = await Promise.all(
      window.map((batch) => getJson(`${API}/v2/achievements?ids=${batch.join(",")}`).then(records)),
    );
    definitions.push(...results.flat());
    console.log(
      `ArenaNet achievements ${Math.min((offset + window.length) * 150, allIds.length)}/${allIds.length}`,
    );
  }
  const objectiveIds = {
    Item: new Set<number>(),
    Skin: new Set<number>(),
    Minipet: new Set<number>(),
  };
  for (const definition of definitions) {
    for (const bit of records(definition.bits)) {
      if (typeof bit.id !== "number") continue;
      if (bit.type === "Item") objectiveIds.Item.add(bit.id);
      if (bit.type === "Skin") objectiveIds.Skin.add(bit.id);
      if (bit.type === "Minipet") objectiveIds.Minipet.add(bit.id);
    }
  }
  const [items, skins, minis] = await Promise.all([
    arenaNetRecordsByIds("/v2/items", [...objectiveIds.Item], "ArenaNet collection items"),
    arenaNetRecordsByIds("/v2/skins", [...objectiveIds.Skin], "ArenaNet collection skins"),
    arenaNetRecordsByIds("/v2/minis", [...objectiveIds.Minipet], "ArenaNet collection minis"),
  ]);
  const objectiveRecords = { Item: items, Skin: skins, Minipet: minis };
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
            bits: records(row.bits).map((bit) => {
              const kind = bit.type as keyof typeof objectiveRecords;
              const objective =
                typeof bit.id === "number" && kind in objectiveRecords
                  ? objectiveRecords[kind].get(bit.id)
                  : null;
              return objective
                ? {
                    ...bit,
                    name: typeof objective.name === "string" ? objective.name : undefined,
                    icon: typeof objective.icon === "string" ? objective.icon : undefined,
                    rarity: typeof objective.rarity === "string" ? objective.rarity : undefined,
                  }
                : bit;
            }),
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
  const snapshot = { schemaVersion: 3, refreshedAt, families };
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
