import { cacheTracks } from "@/lib/mastery-needs";
import type { DatabaseSync } from "node:sqlite";
import { ProfileError } from "@/lib/errors";
import { gw2Get, type Gw2Result } from "@/lib/gw2";
import { getProfile, type ProfileRecord } from "@/lib/profiles";
import {
  nearCompleteAchievementIds,
  parseAchievementDef,
  parseAchievementProgress,
} from "@/lib/collections";
import { refreshHallCatalog, saveHallFocus } from "@/lib/hom-store";
import { ACCOUNT_DOMAIN_SUPPORT } from "@/lib/data-contracts";
import {
  catalogIdsMissingValue,
  knownCatalogIds,
  readSnapshots,
  saveCatalogItems,
  saveSnapshot,
  type SnapshotResource,
} from "@/lib/snapshots";

// First-screen resources lead so they can be flushed to the database (and
// painted) before the slower inventory/achievement tail finishes. The shell
// roster needs `characters`; Today needs the vault pair; `account` names the
// profile. FIRST_SCREEN counts how many entries from the head belong to that
// early flush.
const RESOURCES = ACCOUNT_DOMAIN_SUPPORT.map(({ resource, endpoint, permissions }) => ({
  resource,
  path: endpoint,
  permissions,
}));

export type SyncReport = {
  problems: string[];
};

export type CurrentProfileCheck = () => boolean | Promise<boolean>;

const inflight = new Map<string, Promise<SyncReport>>();
export type SyncProgress = {
  done: number;
  total: number;
  shellReady: boolean;
  currentResource: string | null;
  problems: number;
};

const progress = new Map<string, SyncProgress>();
const SYNC_TAIL = 2;
const FIRST_SCREEN = 4;

export function readSyncProgress(profileId: string) {
  const row = progress.get(profileId);
  return {
    running: inflight.has(profileId),
    done: row?.done ?? 0,
    total: row?.total ?? RESOURCES.length + SYNC_TAIL,
    // True once account/characters/vault are committed this run — the shell
    // can repaint its roster and Today screen while the rest keeps syncing.
    shellReady: row?.shellReady ?? false,
    currentResource: row?.currentResource ?? null,
    problems: row?.problems ?? 0,
  };
}

export function syncProfile(
  db: DatabaseSync,
  profile: ProfileRecord,
  fetchGw2: (apiKey: string, path: string) => Promise<Gw2Result> = gw2Get,
  currentProfileCheck?: CurrentProfileCheck,
): Promise<SyncReport> {
  const existing = inflight.get(profile.id);
  if (existing) return existing;
  const job = runSync(db, profile, fetchGw2, currentProfileCheck).finally(() => {
    inflight.delete(profile.id);
    progress.delete(profile.id);
  });
  inflight.set(profile.id, job);
  return job;
}

async function runSync(
  db: DatabaseSync,
  profile: ProfileRecord,
  fetchGw2: (apiKey: string, path: string) => Promise<Gw2Result>,
  currentProfileCheck?: CurrentProfileCheck,
): Promise<SyncReport> {
  if (!profile.apiKey) {
    throw new ProfileError("Add an ArenaNet API key before syncing.", 400);
  }

  const problems: string[] = [];
  const freshPayloads = new Map<SnapshotResource, unknown>();
  const outcomes = new Map<SnapshotResource, Parameters<typeof saveSnapshot>[3]>();
  const generation = new Date().toISOString();
  const isCurrent = async () => {
    if (currentProfileCheck) return currentProfileCheck();
    const saved = getProfile(db, profile.id);
    return saved?.apiKey === profile.apiKey && saved?.keyCheckedAt === profile.keyCheckedAt;
  };
  const total = RESOURCES.length + SYNC_TAIL;
  let shellReady = false;

  const commitOutcomes = () => {
    db.exec("BEGIN");
    try {
      for (const [resource, outcome] of outcomes)
        saveSnapshot(db, profile.id, resource, outcome, generation);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };

  for (let index = 0; index < RESOURCES.length; index += 1) {
    const entry = RESOURCES[index];
    progress.set(profile.id, {
      done: index,
      total,
      shellReady,
      currentResource: entry.resource,
      problems: problems.length,
    });
    let rateLimited = false;
    if (
      profile.permissions.length > 0 &&
      entry.permissions.some((permission) => !profile.permissions.includes(permission))
    ) {
      outcomes.set(entry.resource, { ok: false, error: "Missing permission." });
      problems.push(`${label(entry.resource)}: Missing permission.`);
    } else {
      const result = await fetchGw2(profile.apiKey, entry.path);
      if (!result.ok) {
        outcomes.set(entry.resource, { ok: false, error: result.message });
        problems.push(`${label(entry.resource)}: ${result.message}`);
        if (result.status === 429) {
          for (const remaining of RESOURCES.slice(index + 1))
            outcomes.set(remaining.resource, { ok: false, error: result.message });
          rateLimited = true;
        }
      } else {
        outcomes.set(entry.resource, { ok: true, payload: result.data });
        freshPayloads.set(entry.resource, result.data);
      }
    }

    progress.set(profile.id, {
      done: index + 1,
      total,
      shellReady,
      currentResource: entry.resource,
      problems: problems.length,
    });

    // Early flush: commit the first-screen snapshots (account, characters,
    // vault) as soon as they are settled so the UI can paint them while the
    // remaining resources keep syncing.
    if (!shellReady && index >= FIRST_SCREEN - 1) {
      if (!(await isCurrent()))
        return { problems: ["API key changed during sync; discarded the old response."] };
      commitOutcomes();
      shellReady = true;
      progress.set(profile.id, {
        done: index + 1,
        total,
        shellReady,
        currentResource: entry.resource,
        problems: problems.length,
      });
    }
    if (rateLimited) break;
  }

  if (!(await isCurrent()))
    return { problems: ["API key changed during sync; discarded the old response."] };
  const roster = freshPayloads.get("characters");
  if (Array.isArray(roster) && !problems.some((s) => s.includes("rate limit"))) {
    const selected = db
      .prepare("SELECT character_name FROM character_selection WHERE profile_id = ?")
      .get(profile.id) as { character_name: string } | undefined;
    const actors = roster
      .filter((c) => c && typeof c.name === "string")
      .sort(
        (a, b) =>
          Number(b.name === selected?.character_name) -
            Number(a.name === selected?.character_name) || (b.level ?? 0) - (a.level ?? 0),
      );
    const pins = db
      .prepare(
        "SELECT payload FROM insight_goals WHERE profile_id = ? AND kind = 'craft' AND pinned = 1 ORDER BY updated_at DESC LIMIT 10",
      )
      .all(profile.id) as { payload: string }[];
    const names = new Set(actors.slice(0, 1).map((a) => a.name as string));
    for (const pin of pins) {
      try {
        const actor = JSON.parse(pin.payload)?.request?.actor;
        if (actors.some((entry) => entry.name === actor)) names.add(actor);
      } catch {
        /* Older pins may not have a typed actor. */
      }
    }
    const prior = readSnapshots(db, profile.id).find((s) => s.resource === "craft_characters");
    const records =
      prior?.payload && typeof prior.payload === "object"
        ? ({ ...prior.payload } as Record<string, unknown>)
        : {};
    for (const key of Object.keys(records))
      if (!actors.some((a) => a.name === key)) delete records[key];
    await Promise.all(
      [...names].slice(0, 4).map(async (name) => {
        const base = `/v2/characters/${encodeURIComponent(name)}`;
        const specs = [
          ["crafting", ["account", "characters"]],
          ["inventory", ["account", "characters", "inventories"]],
          ["recipes", ["account", "characters", "inventories"]],
        ] as const;
        const old = records[name] as
          Record<string, { data: unknown; at: string | null }> | undefined;
        const values = await Promise.all(
          specs.map(async ([field, scopes]) => {
            const result: Gw2Result =
              profile.permissions.length &&
              scopes.some((scope) => !profile.permissions.includes(scope))
                ? { ok: false, status: 403, message: "Missing permission." }
                : await fetchGw2(profile.apiKey!, `${base}/${field}`);
            const key = field === "inventory" ? "bags" : field;
            const data =
              result.ok && result.data && typeof result.data === "object"
                ? (result.data as Record<string, unknown>)[key]
                : null;
            return [
              field,
              Array.isArray(data)
                ? { data, at: generation, error: null }
                : {
                    data: old?.[field]?.data ?? null,
                    at: old?.[field]?.at ?? null,
                    error: result.ok ? "Incomplete response." : result.message,
                  },
            ];
          }),
        );
        Object.defineProperty(records, name, {
          value: Object.fromEntries(values),
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }),
    );
    outcomes.set("craft_characters", { ok: true, payload: records });
  } else {
    outcomes.set("craft_characters", { ok: false, error: "Character detail refresh unavailable." });
  }
  if (!(await isCurrent()))
    return { problems: ["API key changed during sync; discarded the old response."] };
  commitOutcomes();
  shellReady = true; // everything is committed now, even after an early 429

  progress.set(profile.id, {
    done: RESOURCES.length,
    total,
    shellReady,
    currentResource: "catalog",
    problems: problems.length,
  });
  if (freshPayloads.has("account_masteries")) {
    const tracks = await fetchGw2(profile.apiKey, "/v2/masteries?ids=all");
    if (tracks.ok) cacheTracks(db, tracks.data);
  }
  if (freshPayloads.has("achievements"))
    await cacheAchievementDefs(db, freshPayloads.get("achievements"), profile.apiKey, fetchGw2);
  await cacheItems(db, freshPayloads, profile.apiKey, fetchGw2);
  if (freshPayloads.has("achievements")) await refreshHallCatalog(db, profile.apiKey, fetchGw2);
  progress.set(profile.id, {
    done: total,
    total,
    shellReady,
    currentResource: null,
    problems: problems.length,
  });
  if (await isCurrent()) saveHallFocus(db, profile.id);
  return { problems };
}

async function cacheItems(
  db: DatabaseSync,
  freshPayloads: Map<SnapshotResource, unknown>,
  apiKey: string,
  fetchGw2: (apiKey: string, path: string) => Promise<Gw2Result>,
) {
  const ids = new Set<number>();
  for (const [resource, payload] of freshPayloads) {
    collectIds(payload, resource, ids);
  }
  const known = knownCatalogIds(db, [...ids]);
  const stale = catalogIdsMissingValue(db, [...ids]);
  const missing = [...ids].filter((id) => !known.has(id) || stale.has(id));
  if (missing.length === 0) return;
  const items = await fetchItems(missing, apiKey, fetchGw2);
  if (items.length > 0) saveCatalogItems(db, items);
}

async function cacheAchievementDefs(
  db: DatabaseSync,
  payload: unknown,
  apiKey: string,
  fetchGw2: (apiKey: string, path: string) => Promise<Gw2Result>,
) {
  const started = (parseAchievementProgress(payload) ?? [])
    .filter((row) => !row.done && ((row.current ?? 0) > 0 || row.bits?.length))
    .sort(
      (a, b) => (a.max ?? Infinity) - (a.current ?? 0) - ((b.max ?? Infinity) - (b.current ?? 0)),
    );
  const ids = [
    ...new Set([...nearCompleteAchievementIds(payload), ...started.slice(0, 100).map((r) => r.id)]),
  ];
  if (ids.length === 0) return;
  for (let start = 0; start < ids.length; start += 200) {
    const result = await fetchGw2(
      apiKey,
      `/v2/achievements?ids=${ids.slice(start, start + 200).join(",")}`,
    );
    if (!result.ok || !Array.isArray(result.data)) return;
    const insert = db.prepare(
      `INSERT INTO achievement_defs (id, name, bits, requirement) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, bits = excluded.bits, requirement=excluded.requirement`,
    );
    for (const entry of result.data) {
      const definition = parseAchievementDef(entry);
      if (!definition) continue;
      insert.run(
        definition.id,
        definition.name,
        JSON.stringify(definition.bits),
        definition.requirement || definition.description || null,
      );
    }
  }
}

function collectIds(payload: unknown, resource: SnapshotResource, ids: Set<number>) {
  if (
    resource === "achievements" ||
    resource === "worldbosses" ||
    resource === "minis" ||
    resource === "wallet" ||
    resource === "recipes" ||
    resource === "craft_characters"
  )
    return;
  if (resource === "characters" && Array.isArray(payload)) {
    for (const character of payload) {
      if (!character || typeof character !== "object") continue;
      const bags = (character as { bags?: unknown }).bags;
      if (!Array.isArray(bags)) continue;
      for (const bag of bags) {
        if (!bag || typeof bag !== "object") continue;
        addIds((bag as { inventory?: unknown }).inventory, ids);
      }
    }
    return;
  }
  addIds(payload, ids);
}

function addIds(slots: unknown, ids: Set<number>) {
  if (!Array.isArray(slots)) return;
  for (const slot of slots) {
    if (!slot || typeof slot !== "object") continue;
    const id = (slot as { id?: unknown }).id;
    if (typeof id === "number") ids.add(id);
  }
}

async function fetchItems(
  ids: number[],
  apiKey: string,
  fetchGw2: (apiKey: string, path: string) => Promise<Gw2Result>,
) {
  const found = [];
  for (let index = 0; index < ids.length; index += 200) {
    found.push(...(await fetchItemChunk(ids.slice(index, index + 200), apiKey, fetchGw2)));
  }
  return found;
}

async function fetchItemChunk(
  ids: number[],
  apiKey: string,
  fetchGw2: (apiKey: string, path: string) => Promise<Gw2Result>,
): Promise<
  Array<{
    id: number;
    name: string;
    icon: string | null;
    rarity: string | null;
    description: string | null;
    itemType: string | null;
    vendorValue: number | null;
    flags: string[];
  }>
> {
  if (ids.length === 0) return [];
  const result = await fetchGw2(apiKey, `/v2/items?ids=${ids.join(",")}`);
  if (result.ok && Array.isArray(result.data)) return parseItems(result.data);
  if (ids.length === 1) return [];
  const mid = Math.ceil(ids.length / 2);
  const left = await fetchItemChunk(ids.slice(0, mid), apiKey, fetchGw2);
  const right = await fetchItemChunk(ids.slice(mid), apiKey, fetchGw2);
  return [...left, ...right];
}

function parseItems(data: unknown[]) {
  const items = [];
  for (const entry of data) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as {
      id?: unknown;
      name?: unknown;
      icon?: unknown;
      rarity?: unknown;
      description?: unknown;
      type?: unknown;
      vendor_value?: unknown;
      flags?: unknown;
    };
    if (typeof row.id !== "number" || typeof row.name !== "string") continue;
    items.push({
      id: row.id,
      name: row.name,
      icon: typeof row.icon === "string" ? row.icon : null,
      rarity: typeof row.rarity === "string" ? row.rarity : null,
      description: typeof row.description === "string" ? row.description : null,
      itemType: typeof row.type === "string" ? row.type : null,
      vendorValue: typeof row.vendor_value === "number" ? row.vendor_value : 0,
      flags: Array.isArray(row.flags)
        ? row.flags.filter((flag): flag is string => typeof flag === "string")
        : [],
    });
  }
  return items;
}

function label(resource: SnapshotResource) {
  if (resource === "shared") return "Shared inventory";
  if (resource === "vault_daily") return "Daily Wizard's Vault";
  if (resource === "vault_weekly") return "Weekly Wizard's Vault";
  if (resource === "achievements") return "Achievements";
  if (resource === "worldbosses") return "World bosses";
  if (resource === "legendaryarmory") return "Legendary armory";
  if (resource === "minis") return "Miniatures";
  if (resource === "wallet") return "Wallet";
  if (resource === "recipes") return "Recipe unlocks";
  return resource.charAt(0).toUpperCase() + resource.slice(1);
}

export function freshnessFor(db: DatabaseSync, profileId: string) {
  const rows = readSnapshots(db, profileId);
  const checkedAt = latest(rows.map((row) => row.checkedAt));
  const succeededAt = latest(rows.map((row) => row.succeededAt));
  const problems = rows
    .filter((row) => row.error)
    .map((row) => `${label(row.resource)}: ${row.error}`);
  return { checkedAt, succeededAt, problems, rows };
}

function latest(values: Array<string | null>) {
  return (
    values
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1) ?? null
  );
}
