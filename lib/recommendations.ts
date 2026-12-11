import { Buffer } from "node:buffer";
import type { DatabaseSync } from "node:sqlite";
import type { CharacterContext, Rating } from "@/lib/character-context";
import { readCharacterContext } from "@/lib/character-context";
import { discoverCollections, type AchievementDef } from "@/lib/collections";
import {
  facetById,
  listFacets,
  permissionBlock,
  type ExploreFacet,
  type ExploreStep,
} from "@/lib/explore";
import type { GoalView } from "@/lib/goals";
import { armorsmithChecklist, armorsmithNeeds, nextCraftStep, ownedForProfile } from "@/lib/needs";
import { snapshotMap } from "@/lib/snapshots";
import { VAULT_COMPLETE_AT, completedCount, incompleteObjectives } from "@/lib/vault";
import { profileFreshness } from "@/lib/view";

const CHECKLIST_LIMIT = 8;
const WORTH_STARTING_LIMIT = 3;
const LEVEL_FACET_PREFIX = "character-level-80-";

export type Recommendation = {
  facetId: string;
  name: string;
  scope: "character" | "account" | "guild" | "cosmetic" | "manual";
  progress: "partial" | "zero" | "done" | "unknown";
  checked: boolean;
  blocked: boolean;
  remainingWork: number | null;
  rank: number | null;
  why: string;
  remains: string;
  next: string;
  benefits: string;
  steps: ExploreStep[];
};

export type ExploreBoard = {
  inProgress: Recommendation[];
  worthStarting: Recommendation[];
  browse: Recommendation[];
};

type Owned = { inventory: "known" | "partial" | "missing"; counts: Map<number, number> };

export function exploreRecommendations(input: {
  characterName: string | null;
  armorsmith: Rating;
  recipeIds: number[];
  owned: Owned;
  vaultDaily: unknown | null;
  vaultWeekly: unknown | null;
  permissions: string[];
  collections?: {
    progress: unknown;
    definitions: AchievementDef[];
    itemNames: Map<number, string>;
  };
}): ExploreBoard {
  const checks = [
    ...listFacets().map((facet) => checkFacet(facet.id, input)),
    ...discoverCollections({
      progress: input.collections?.progress ?? null,
      definitions: input.collections?.definitions ?? [],
      itemNames: input.collections?.itemNames ?? new Map(),
      owned: input.owned.counts,
      inventory: input.owned.inventory,
    }),
  ];
  const inProgress = orderPartial(checks.filter((item) => item.progress === "partial"));
  const worthStarting = checks
    .filter((item) => item.progress === "zero" && !item.blocked)
    .sort((a, b) => (a.remainingWork ?? 0) - (b.remainingWork ?? 0) || a.name.localeCompare(b.name))
    .slice(0, WORTH_STARTING_LIMIT);
  const surfaced = new Set([...inProgress, ...worthStarting].map((item) => item.facetId));
  const browse = checks
    .filter((item) => !surfaced.has(item.facetId))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { inProgress, worthStarting, browse };
}

export function orderPartial(items: Recommendation[]) {
  return [...items]
    .sort(
      (a, b) =>
        Number(a.blocked) - Number(b.blocked) ||
        (a.remainingWork ?? Number.MAX_SAFE_INTEGER) -
          (b.remainingWork ?? Number.MAX_SAFE_INTEGER) ||
        a.name.localeCompare(b.name),
    )
    .map((item, index) => ({ ...item, rank: index + 1 }));
}

export function evaluateExploreForProfile(db: DatabaseSync, profileId: string): ExploreBoard {
  const context = readCharacterContext(db, profileId);
  const profile = db.prepare("SELECT permissions FROM profiles WHERE id = ?").get(profileId) as
    { permissions: string } | undefined;
  const snapshots = snapshotMap(profileFreshness(db, profileId).rows);
  const definitions = readAchievementDefs(db);
  return exploreRecommendations({
    characterName: context.characterName,
    armorsmith: context.discipline("Armorsmith"),
    recipeIds: context.recipeIds,
    owned: ownedForProfile(db, profileId),
    vaultDaily: snapshots.get("vault_daily")?.payload ?? null,
    vaultWeekly: snapshots.get("vault_weekly")?.payload ?? null,
    permissions: parsePermissions(profile?.permissions),
    collections: {
      progress: snapshots.get("achievements")?.payload ?? null,
      definitions,
      itemNames: itemNamesFor(db, definitions),
    },
  });
}

export function facetForRecommendation(item: Recommendation): ExploreFacet {
  return {
    id: item.facetId,
    group: item.facetId.startsWith("collection-") ? "Achievements and collections" : item.scope,
    name: item.name,
    summary: item.why,
    benefit: item.benefits,
    next: item.next,
    permission: item.facetId.startsWith("collection-") ? "progression" : null,
    prompt: null,
    steps: item.steps,
  };
}

function readAchievementDefs(db: DatabaseSync): AchievementDef[] {
  const rows = db.prepare("SELECT id, name, bits FROM achievement_defs").all() as {
    id: number;
    name: string;
    bits: string;
  }[];
  return rows.flatMap((row) => {
    try {
      const bits = JSON.parse(row.bits) as AchievementDef["bits"];
      return [{ id: Number(row.id), name: row.name, bits: Array.isArray(bits) ? bits : [] }];
    } catch {
      return [];
    }
  });
}

function itemNamesFor(db: DatabaseSync, definitions: AchievementDef[]) {
  const names = new Map<number, string>();
  const ids = new Set<number>();
  for (const definition of definitions) {
    for (const bit of definition.bits) if (bit.id !== null) ids.add(bit.id);
  }
  if (ids.size === 0) return names;
  const lookup = db.prepare("SELECT name FROM catalog_items WHERE id = ?");
  for (const id of ids) {
    const row = lookup.get(id) as { name: string } | undefined;
    if (row?.name) names.set(id, row.name);
  }
  return names;
}

export function hitListSuggestions(
  db: DatabaseSync,
  profileId: string,
  saved: readonly Pick<GoalView, "facetId" | "discipline" | "targetRating">[],
): Recommendation[] {
  const board = evaluateExploreForProfile(db, profileId);
  const leveling = levelingRecommendation(readCharacterContext(db, profileId));
  const savedFacets = new Set(saved.map((goal) => goal.facetId));
  if (saved.some((goal) => goal.discipline === "Armorsmith" && goal.targetRating === 400)) {
    savedFacets.add("craft-armorsmith-400");
  }
  return [...(leveling ? [leveling] : []), ...board.inProgress, ...board.worthStarting].filter(
    (item) => item.checked && !savedFacets.has(item.facetId),
  );
}

export function recommendationFor(db: DatabaseSync, profileId: string, facetId: string) {
  if (facetId.startsWith(LEVEL_FACET_PREFIX)) {
    const leveling = levelingRecommendation(readCharacterContext(db, profileId));
    return leveling?.facetId === facetId ? leveling : null;
  }
  const board = evaluateExploreForProfile(db, profileId);
  return (
    [...board.inProgress, ...board.worthStarting, ...board.browse].find(
      (item) => item.facetId === facetId,
    ) ?? null
  );
}

function levelingRecommendation({
  characterName,
  level,
}: Pick<CharacterContext, "characterName" | "level">): Recommendation | null {
  if (!characterName || level === null || !Number.isInteger(level) || level < 1 || level >= 80)
    return null;

  const remaining = 80 - level;
  const next = "Complete an event near your current level";
  return {
    facetId: `${LEVEL_FACET_PREFIX}${Buffer.from(characterName).toString("base64url")}`,
    name: `Reach level 80 with ${characterName}`,
    scope: "character",
    progress: "partial",
    checked: true,
    blocked: false,
    remainingWork: remaining,
    rank: null,
    why: `${characterName} is level ${level}. Earn experience through local events and the Personal Story on the way to level 80.`,
    remains: `${remaining} ${remaining === 1 ? "level remains" : "levels remain"} to level 80.`,
    next,
    benefits: `${characterName}. Character levels are earned separately on each character.`,
    steps: [
      {
        group: "Do now",
        title: next,
        detail: "Use the map’s level range to find nearby content that suits this character.",
      },
      {
        group: "Get next",
        title: "Continue the Personal Story",
        detail: "Check the Story Journal for the next available chapter.",
      },
      {
        group: "Goal",
        title: "Reach level 80",
        detail: "Check this off when this character reaches level 80.",
      },
    ],
  };
}

function checkFacet(
  facetId: string,
  input: Parameters<typeof exploreRecommendations>[0],
): Recommendation {
  if (facetId === "craft-armorsmith-400") return checkArmorsmith(input);
  if (facetId === "vault-note") return checkVault(input);
  return unchecked(facetId, input.characterName);
}

function checkArmorsmith(input: Parameters<typeof exploreRecommendations>[0]): Recommendation {
  const facet = facetById("craft-armorsmith-400")!;
  const who = input.characterName ?? "This character";
  const base = {
    facetId: facet.id,
    name: facet.name,
    scope: "character" as const,
    checked: true,
    benefits: `${who}. Armorsmith rating stays on this character.`,
  };
  const missing = permissionBlock(input.permissions, "characters");
  if (missing || input.armorsmith.value === null) {
    const reason = missing ?? input.armorsmith.reason ?? "Armorsmith rating could not be read.";
    return {
      ...base,
      progress: "unknown",
      blocked: true,
      remainingWork: null,
      rank: null,
      why: reason,
      remains: "Unknown",
      next: "Unknown",
      steps: [{ group: "Blocked", title: "Rating unavailable", detail: reason }],
    };
  }
  const rating = input.armorsmith.value;
  const remaining = Math.max(0, 400 - rating);
  if (remaining === 0) {
    return {
      ...base,
      progress: "done",
      blocked: false,
      remainingWork: 0,
      rank: null,
      why: `${who} is already Armorsmith ${rating}.`,
      remains: "Nothing remains on this route.",
      next: "Nothing further is on the supported route.",
      steps: [
        {
          group: "Do now",
          title: "Armorsmith is already 400",
          detail: "The supported route has no further craft.",
        },
      ],
    };
  }
  const list = armorsmithChecklist({ discipline: "Armorsmith", fromRating: rating, toRating: 400 });
  const known = new Set(input.recipeIds);
  const rows = list.rows.filter((row) => !row.discover || !known.has(row.recipeId));
  const next = nextCraftStep(rating, 400, input.recipeIds);
  const materials = materialShortage(input.owned, rating);
  const steps = rows.slice(0, CHECKLIST_LIMIT).map((row, index) => ({
    group: index === 0 ? "Do now" : "Get next",
    title: row.discover ? `Discover ${row.name}` : row.name,
    detail: row.discover
      ? "This discovery is not in the known recipes."
      : "Craft this on the supported route.",
  }));
  return {
    ...base,
    progress: rating === 0 ? "zero" : "partial",
    blocked: materials.blocked,
    remainingWork: remaining,
    rank: null,
    why: `${who} is Armorsmith ${rating}.`,
    remains:
      rows.length === 0
        ? `${remaining} points remain. The supported route has no further craft. ${materials.line}`
        : `${remaining} points remain across ${rows.length} crafts. ${materials.line}`,
    next: next ?? "Unknown",
    steps:
      steps.length > 0
        ? steps
        : [
            {
              group: "Blocked",
              title: "No supported craft",
              detail: "The route does not list a craft for this rating.",
            },
          ],
  };
}

function materialShortage(owned: Owned, rating: number) {
  if (owned.inventory !== "known") return { line: "Materials: Unknown.", blocked: false };
  const list = armorsmithNeeds({
    discipline: "Armorsmith",
    fromRating: rating,
    toRating: 400,
    owned: owned.counts,
    inventory: owned.inventory,
  });
  if (list.rows.length === 0)
    return { line: "Owned materials cover the supported route.", blocked: false };
  return { line: `${list.rows.length} materials are still short.`, blocked: true };
}

function checkVault(input: Parameters<typeof exploreRecommendations>[0]): Recommendation {
  const facet = facetById("vault-note")!;
  const base = {
    facetId: facet.id,
    name: facet.name,
    scope: "account" as const,
    checked: true,
    benefits: "The whole account. The chests are shared by every character.",
  };
  const missing =
    permissionBlock(input.permissions, "account") ??
    permissionBlock(input.permissions, "progression");
  const daily = incompleteObjectives(input.vaultDaily);
  const weekly = incompleteObjectives(input.vaultWeekly);
  if (missing || (daily === null && weekly === null)) {
    const reason = missing ?? "Wizard's Vault progress is not in this snapshot.";
    return {
      ...base,
      progress: "unknown",
      blocked: true,
      remainingWork: null,
      rank: null,
      why: reason,
      remains: "Unknown",
      next: "Unknown",
      steps: facet.steps,
    };
  }
  const open = [...(daily ?? []), ...(weekly ?? [])];
  const dailyDone = completedCount(input.vaultDaily) ?? 0;
  const weeklyDone = completedCount(input.vaultWeekly) ?? 0;
  const started = dailyDone > 0 || weeklyDone > 0 || open.some((row) => row.progressCurrent > 0);
  if (open.length === 0) {
    return {
      ...base,
      progress: "done",
      blocked: false,
      remainingWork: 0,
      rank: null,
      why: "The account's Wizard's Vault objectives are complete.",
      remains: "Nothing remains before the next reset.",
      next: "Nothing further is open.",
      steps: [
        {
          group: "Do now",
          title: "Vault chests are complete",
          detail: "Open objectives return after the reset.",
        },
      ],
    };
  }
  const unknownTrack = daily === null || weekly === null ? " The other track is Unknown." : "";
  const dailyCount = completedCount(input.vaultDaily);
  const weeklyCount = completedCount(input.vaultWeekly);
  const chestsComplete =
    daily !== null &&
    weekly !== null &&
    dailyCount !== null &&
    weeklyCount !== null &&
    dailyCount >= VAULT_COMPLETE_AT.daily &&
    weeklyCount >= VAULT_COMPLETE_AT.weekly;
  return {
    ...base,
    name: chestsComplete ? "Remaining Wizard's Vault chests" : facet.name,
    progress: started ? "partial" : "zero",
    blocked: false,
    remainingWork: open.length,
    rank: null,
    why: chestsComplete
      ? `The daily and weekly chests are complete. ${open.length} optional objectives are still open.${unknownTrack}`
      : `The account has ${open.length} open Wizard's Vault objectives.${unknownTrack}`,
    remains: chestsComplete
      ? `${open.length} optional objectives remain.${unknownTrack}`
      : `${open.length} objectives remain.${unknownTrack}`,
    next: open[0]?.title ?? "Unknown",
    steps: open.slice(0, CHECKLIST_LIMIT).map((row, index) => ({
      group: index === 0 ? "Do now" : "Get next",
      title: row.title,
      detail: row.track ? `${row.track} objective` : "Wizard's Vault objective",
    })),
  };
}

function unchecked(facetId: string, characterName: string | null): Recommendation {
  const facet = facetById(facetId)!;
  const who = characterName ?? "This character";
  const scope =
    facet.group === "Guild progression"
      ? "guild"
      : facet.id === "wardrobe-note"
        ? "cosmetic"
        : "manual";
  const benefits =
    scope === "guild"
      ? "The guild. Members share the upgrade once it is finished."
      : scope === "cosmetic"
        ? `${who}. A skin is collected on the account wardrobe, and this one is not checked yet.`
        : facet.id === "builds-note"
          ? `${who}. This is a note, not a gear comparison.`
          : `${who}. This goal is not checked against a snapshot.`;
  return {
    facetId,
    name: facet.name,
    scope,
    progress: "unknown",
    checked: false,
    blocked: false,
    remainingWork: null,
    rank: null,
    why:
      scope === "guild"
        ? "Guild progress is not in the account snapshot."
        : "This goal is not checked against a snapshot.",
    remains: "Unknown",
    next: "Unknown",
    benefits,
    steps: facet.steps,
  };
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
