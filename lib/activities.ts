import type { DatabaseSync } from "node:sqlite";

export const ACTIVITY_GROUPS = [
  { id: "open-world", label: "Open World", activities: ["open-world"] },
  {
    id: "instanced-pve",
    label: "Instanced PvE",
    activities: ["fractals", "raids", "strikes", "dungeons"],
  },
  { id: "competitive", label: "Competitive", activities: ["pvp", "wvw"] },
  { id: "gem-store", label: "Gem Store", activities: ["gem-store"] },
] as const;

export const ACTIVITY_IDS = [
  "open-world",
  "fractals",
  "raids",
  "strikes",
  "dungeons",
  "pvp",
  "wvw",
  "gem-store",
] as const;

export type ActivityId = (typeof ACTIVITY_IDS)[number];
export type ActivityView = "mine" | "all";
export type ActivityRequirement = {
  verified: boolean;
  unrestricted?: boolean;
  anyOf?: ActivityId[];
  allOf?: ActivityId[];
};

export type ActivityMatch = {
  state: "match" | "excluded" | "unverified" | "unrestricted";
  included: boolean;
  required: ActivityId[];
  reason: string;
};

const LABELS: Record<ActivityId, string> = {
  "open-world": "Open World",
  fractals: "Fractals",
  raids: "Raids",
  strikes: "Strikes",
  dungeons: "Dungeons",
  pvp: "PvP",
  wvw: "WvW",
  "gem-store": "Gem Store",
};

export function activityLabel(id: ActivityId) {
  return LABELS[id];
}

export function allActivities(): ActivityId[] {
  return [...ACTIVITY_IDS];
}

export function normalizeActivities(value: unknown, fallback = allActivities()): ActivityId[] {
  if (!Array.isArray(value)) return [...fallback];
  const selected = new Set(
    value.filter((entry): entry is ActivityId =>
      ACTIVITY_IDS.some((activity) => activity === entry),
    ),
  );
  return ACTIVITY_IDS.filter((activity) => selected.has(activity));
}

const facetActivities: Record<string, ActivityId> = {
  "fractal-note": "fractals",
  "raid-note": "raids",
  "strike-note": "strikes",
  "dungeon-note": "dungeons",
  "pvp-note": "pvp",
  "wvw-note": "wvw",
  "event-note": "open-world",
  "mounts-note": "open-world",
};

export function facetActivity(id: string | null): ActivityRequirement {
  const mode = id?.startsWith("character-level-80-") ? "open-world" : facetActivities[id ?? ""];
  return mode ? { verified: true, anyOf: [mode] } : { verified: true, unrestricted: true };
}

export function vaultActivity(track: string): ActivityRequirement {
  if (track === "WvW") return { verified: true, anyOf: ["wvw"] };
  if (track === "PvP") return { verified: true, anyOf: ["pvp"] };
  if (track === "PvE")
    return { verified: true, anyOf: ["open-world", "fractals", "raids", "strikes", "dungeons"] };
  return { verified: false };
}

export function readActivityPreferences(db: DatabaseSync, profileId: string): ActivityId[] {
  const row = db
    .prepare("SELECT selected FROM activity_preferences WHERE profile_id = ?")
    .get(profileId) as { selected: string } | undefined;
  if (!row) return allActivities();
  try {
    return normalizeActivities(JSON.parse(row.selected), []);
  } catch {
    return [];
  }
}

export function saveActivityPreferences(
  db: DatabaseSync,
  profileId: string,
  selectedRaw: unknown,
): ActivityId[] {
  const selected = normalizeActivities(selectedRaw, []);
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO activity_preferences (profile_id, selected, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(profile_id) DO UPDATE SET
       selected = excluded.selected,
       updated_at = excluded.updated_at`,
  ).run(profileId, JSON.stringify(selected), now);
  return selected;
}

export function evaluateActivityRequirement(
  requirement: ActivityRequirement,
  selectedRaw: Iterable<ActivityId>,
  view: ActivityView = "mine",
): ActivityMatch {
  if (!requirement.verified) {
    return {
      state: "unverified",
      included: view === "all",
      required: [],
      reason: "Activity requirements unverified",
    };
  }
  if (requirement.unrestricted) {
    return {
      state: "unrestricted",
      included: true,
      required: [],
      reason: "Available across activity profiles",
    };
  }

  const selected = new Set(selectedRaw);
  const anyOf = normalizeActivities(requirement.anyOf ?? [], []);
  const allOf = normalizeActivities(requirement.allOf ?? [], []);
  const anyMatch = anyOf.length === 0 || anyOf.some((id) => selected.has(id));
  const allMatch = allOf.every((id) => selected.has(id));
  const match = anyMatch && allMatch;
  const required = [...new Set([...anyOf, ...allOf])];
  return {
    state: match ? "match" : "excluded",
    included: match || view === "all",
    required,
    reason: match
      ? `Matches ${required.map(activityLabel).join(" or ")}`
      : `Requires ${required.map(activityLabel).join(anyOf.length > 1 ? " or " : " and ")}`,
  };
}
