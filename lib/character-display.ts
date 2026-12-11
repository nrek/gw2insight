import type { DatabaseSync } from "node:sqlite";
import { emblemLayerUrl, parseGuildIdentity, type GuildIdentity } from "@/lib/character-sheet";
import { gw2Get } from "@/lib/gw2";
import type { ProfileRecord } from "@/lib/profiles";

export type GuildMark = {
  name: string;
  tag: string;
  backgroundUrl: string | null;
  foregroundUrl: string | null;
};

export type SpecializationInfo = {
  name: string;
  elite: boolean;
};

const GW2_API = "https://api.guildwars2.com";

export async function loadGuildMark(
  db: DatabaseSync,
  profile: ProfileRecord | null,
  guildId: string | null,
): Promise<{ mark: GuildMark | null; reason: string | null }> {
  if (!guildId) return { mark: null, reason: "This character is not representing a guild." };
  const cached = readGuildMark(db, guildId);
  if (cached) return { mark: cached, reason: null };
  if (!profile?.apiKey)
    return { mark: null, reason: "Add an ArenaNet key in Settings before syncing." };
  if (profile.permissions.length > 0 && !profile.permissions.includes("guilds")) {
    return { mark: null, reason: "Missing permission: guilds." };
  }
  const result = await gw2Get(profile.apiKey, `/v2/guild/${guildId}`);
  if (!result.ok) return { mark: null, reason: result.message };
  const identity = parseGuildIdentity(result.data);
  if (!identity) return { mark: null, reason: "ArenaNet returned an unreadable guild." };
  const mark = await decorateGuild(identity);
  writeGuildMark(db, identity.id, mark);
  return { mark, reason: null };
}

export async function loadSpecializations(db: DatabaseSync, ids: number[]) {
  const unique = [...new Set(ids)];
  const found = new Map<number, SpecializationInfo>();
  const lookup = db.prepare("SELECT name, elite FROM specialization_names WHERE id = ?");
  const missing: number[] = [];
  for (const id of unique) {
    const row = lookup.get(id) as { name: string; elite: number } | undefined;
    if (!row) {
      missing.push(id);
      continue;
    }
    found.set(id, { name: row.name, elite: row.elite === 1 });
  }
  if (missing.length === 0) return found;
  const fresh = await publicGet(`/v2/specializations?ids=${missing.join(",")}`);
  if (!Array.isArray(fresh)) return found;
  const insert = db.prepare(
    "INSERT INTO specialization_names (id, name, elite) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, elite = excluded.elite",
  );
  for (const entry of fresh) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as { id?: unknown; name?: unknown; elite?: unknown };
    if (typeof row.id !== "number" || typeof row.name !== "string") continue;
    const info = { name: row.name, elite: row.elite === true };
    found.set(row.id, info);
    insert.run(row.id, info.name, info.elite ? 1 : 0);
  }
  return found;
}

export function className(
  profession: string,
  ids: number[],
  specs: Map<number, SpecializationInfo>,
) {
  const elite = ids.map((id) => specs.get(id)).find((spec) => spec?.elite);
  return elite?.name ?? profession;
}

async function decorateGuild(identity: GuildIdentity): Promise<GuildMark> {
  const [backgroundUrl, foregroundUrl] = await Promise.all([
    layerUrl("backgrounds", identity.backgroundId),
    layerUrl("foregrounds", identity.foregroundId),
  ]);
  return {
    name: identity.name,
    tag: identity.tag,
    backgroundUrl,
    foregroundUrl,
  };
}

async function layerUrl(kind: "backgrounds" | "foregrounds", id: number | null) {
  if (id === null) return null;
  return emblemLayerUrl(await publicGet(`/v2/emblem/${kind}/${id}`));
}

function readGuildMark(db: DatabaseSync, id: string): GuildMark | null {
  const row = db
    .prepare("SELECT name, tag, background_url, foreground_url FROM guild_marks WHERE id = ?")
    .get(id) as
    | { name: string; tag: string; background_url: string | null; foreground_url: string | null }
    | undefined;
  if (!row) return null;
  return {
    name: row.name,
    tag: row.tag,
    backgroundUrl: row.background_url,
    foregroundUrl: row.foreground_url,
  };
}

function writeGuildMark(db: DatabaseSync, id: string, mark: GuildMark) {
  db.prepare(
    `INSERT INTO guild_marks (id, name, tag, background_url, background_rgb, foreground_url, foreground_rgb, fetched_at)
     VALUES (?, ?, ?, ?, NULL, ?, NULL, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       tag = excluded.tag,
       background_url = excluded.background_url,
       foreground_url = excluded.foreground_url,
       fetched_at = excluded.fetched_at`,
  ).run(id, mark.name, mark.tag, mark.backgroundUrl, mark.foregroundUrl, new Date().toISOString());
}

async function publicGet(path: string) {
  try {
    const response = await fetch(`${GW2_API}${path}`, {
      headers: { "Accept-Language": "en" },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}
