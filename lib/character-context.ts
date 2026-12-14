import type { DatabaseSync } from "node:sqlite";
import { nextCraftStep } from "@/lib/needs";
import { ProfileError } from "@/lib/errors";

export type RosterEntry = {
  name: string;
  profession: string;
  level: number | null;
  crafting?: { discipline: string; rating: number }[];
};

export type Rating = {
  value: number | null;
  reason: string | null;
  active?: boolean | null;
};

type CraftEntry = { discipline?: unknown; rating?: unknown; active?: unknown };

export type CharacterContext = {
  roster: RosterEntry[];
  selectionNotice: string | null;
  rosterUnverified: boolean;
  characterName: string | null;
  profession: string | null;
  level: number | null;
  recipeIds: number[];
  equipmentTab: number | null;
  character: Record<string, unknown> | null;
  unavailableReason: string | null;
  discipline: (name: string) => Rating;
  bestRating: (name: string) => number;
};

export function readCharacterContext(db: DatabaseSync, profileId: string): CharacterContext {
  const profile = db
    .prepare("SELECT api_key, permissions FROM profiles WHERE id = ?")
    .get(profileId) as { api_key: string | null; permissions: string } | undefined;
  const permissions = parsePermissions(profile?.permissions);
  const snapshot = db
    .prepare(
      "SELECT payload, error FROM account_snapshots WHERE profile_id = ? AND resource = 'characters'",
    )
    .get(profileId) as { payload: string | null; error: string | null } | undefined;
  const saved = db
    .prepare("SELECT character_name, equipment_tab FROM character_selection WHERE profile_id = ?")
    .get(profileId) as { character_name: string; equipment_tab: number | null } | undefined;
  const characters = parseCharacters(snapshot?.payload ?? null);
  const reason = rosterReason({
    profile: Boolean(profile),
    hasApiKey: Boolean(profile?.api_key),
    permissions,
    error: snapshot?.error ?? null,
    hasPayload: Boolean(snapshot?.payload),
    count: characters.length,
  });
  const chosen =
    characters.find((character) => character.name === saved?.character_name) ??
    characters.slice().sort(byLevel)[0] ??
    null;

  return {
    rosterUnverified:
      Boolean(snapshot?.error) || (permissions.length > 0 && !permissions.includes("characters")),
    selectionNotice:
      saved && saved.character_name !== chosen?.name
        ? chosen
          ? `Saved character unavailable. Showing ${chosen.name}, your highest-level available character.`
          : "Saved character unavailable. Refresh your roster."
        : null,
    roster: characters
      .map((character) => ({
        name: character.name,
        profession: character.profession,
        level: character.level,
        crafting: (character.crafting ?? [])
          .flatMap((entry) => {
            if (
              !entry ||
              typeof entry.discipline !== "string" ||
              !entry.discipline.trim() ||
              typeof entry.rating !== "number" ||
              !Number.isInteger(entry.rating) ||
              entry.active === false ||
              entry.rating < 0 ||
              (entry.rating === 0 && entry.active !== true)
            )
              return [];
            return [{ discipline: entry.discipline.trim(), rating: entry.rating }];
          })
          .sort((a, b) => b.rating - a.rating),
      }))
      .sort(byLevel),
    characterName: chosen?.name ?? null,
    profession: chosen?.profession ?? null,
    level: chosen?.level ?? null,
    recipeIds: chosen?.recipes ?? [],
    equipmentTab:
      saved?.character_name === chosen?.name && typeof saved?.equipment_tab === "number"
        ? saved.equipment_tab
        : null,
    character: chosen?.raw ?? null,
    unavailableReason: chosen ? null : reason,
    bestRating: (name: string) =>
      Math.max(0, ...characters.map((c) => disciplineRating(c, name, reason).value ?? 0)),
    discipline: (name: string) => disciplineRating(chosen, name, reason),
  };
}

export function saveCharacterSelection(db: DatabaseSync, profileId: string, name: string) {
  const context = readCharacterContext(db, profileId);
  if (!context.roster.some((character) => character.name === name)) {
    throw new ProfileError("That character is not on this profile.", 404);
  }
  db.prepare(
    `INSERT INTO character_selection (profile_id, character_name, equipment_tab)
     VALUES (?, ?, NULL)
     ON CONFLICT(profile_id) DO UPDATE SET character_name = excluded.character_name, equipment_tab = NULL`,
  ).run(profileId, name);
}

export function goalProgress(
  context: CharacterContext,
  discipline: string | null,
  targetRating: number | null,
) {
  if (!discipline) {
    return {
      currentRating: null as number | null,
      ratingReason: null as string | null,
      remaining: null as number | null,
      nextStep: null as string | null,
    };
  }
  const rating = context.discipline(discipline);
  const remaining =
    rating.value !== null && targetRating !== null
      ? Math.max(0, targetRating - rating.value)
      : null;
  const nextStep =
    discipline === "Armorsmith" && rating.value !== null && targetRating !== null
      ? nextCraftStep(rating.value, targetRating, context.recipeIds)
      : null;
  return { currentRating: rating.value, ratingReason: rating.reason, remaining, nextStep };
}

function disciplineRating(
  character: ParsedCharacter | null,
  discipline: string,
  rosterReasonText: string | null,
): Rating {
  if (!character) return { value: null, reason: rosterReasonText, active: null };
  if (!Array.isArray(character.crafting))
    return { value: null, reason: "Crafting was not in this character snapshot.", active: null };
  const entry = character.crafting.find(
    (row) =>
      typeof row?.discipline === "string" &&
      row.discipline.toLowerCase() === discipline.toLowerCase(),
  );
  if (!entry || typeof entry.rating !== "number") return { value: 0, reason: null, active: null };
  const active = typeof entry.active === "boolean" ? entry.active : null;
  if (active === false) {
    return {
      value: entry.rating,
      reason: "This character has learned this discipline, but it is currently inactive.",
      active: false,
    };
  }
  return { value: entry.rating, reason: null, active };
}

function rosterReason(input: {
  profile: boolean;
  hasApiKey: boolean;
  permissions: string[];
  error: string | null;
  hasPayload: boolean;
  count: number;
}) {
  if (!input.profile) return "Choose a profile first.";
  if (!input.hasPayload && !input.hasApiKey)
    return "Add an ArenaNet key in Settings before syncing.";
  if (
    !input.hasPayload &&
    input.permissions.length > 0 &&
    !input.permissions.includes("characters")
  ) {
    return "Missing permission: characters.";
  }
  if (!input.hasPayload && input.error) return input.error;
  if (!input.hasPayload) return "No character snapshot yet.";
  if (input.count === 0) return "This account has no characters.";
  return null;
}

type ParsedCharacter = {
  name: string;
  profession: string;
  level: number | null;
  crafting: CraftEntry[] | null;
  recipes: number[];
  raw: Record<string, unknown>;
};

function parseCharacters(payload: string | null): ParsedCharacter[] {
  if (!payload) return [];
  let data: unknown;
  try {
    data = JSON.parse(payload);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const characters: ParsedCharacter[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.name !== "string" || !row.name.trim()) continue;
    characters.push({
      name: row.name,
      profession: typeof row.profession === "string" ? row.profession : "Unknown",
      level: typeof row.level === "number" ? row.level : null,
      crafting: Array.isArray(row.crafting) ? (row.crafting as CraftEntry[]) : null,
      recipes: Array.isArray(row.recipes)
        ? row.recipes.filter((id): id is number => typeof id === "number")
        : [],
      raw: row,
    });
  }
  return characters;
}

function byLevel(
  a: { level: number | null; name: string },
  b: { level: number | null; name: string },
) {
  return (b.level ?? -1) - (a.level ?? -1) || a.name.localeCompare(b.name);
}

function parsePermissions(value: string | undefined) {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is string => typeof entry === "string")
      : [];
  } catch {
    return [];
  }
}
