import { masteryNeeds, readTracks, type Track } from "./mastery-needs";
import { Buffer } from "node:buffer";
import { weaponCards } from "./legendary-weapons";
import type { DatabaseSync } from "node:sqlite";
import type { CharacterContext, Rating } from "@/lib/character-context";
import { readCharacterContext } from "@/lib/character-context";
import {
  evaluateActivityRequirement,
  facetActivity,
  readActivityPreferences,
  vaultActivity,
  type ActivityId,
} from "@/lib/activities";
import {
  collectionCard,
  parseAchievementDef,
  parseAchievementProgress,
  achievementBitTitle,
  discoverCollections,
  type AchievementDef,
} from "@/lib/collections";
import {
  facetById,
  listFacets,
  permissionBlock,
  type ExploreFacet,
  type ExploreStep,
} from "@/lib/explore";
import type { GoalView } from "@/lib/goals";
import { armorsmithChecklist, armorsmithNeeds, nextCraftStep, ownedForProfile } from "@/lib/needs";
import {
  fractalProgress,
  loadCollectionDefinitions,
  MOUNT_ROUTES,
  unlockedMountIds,
} from "@/lib/progression";
import { snapshotMap } from "@/lib/snapshots";
import { VAULT_COMPLETE_AT, completedCount, incompleteObjectives } from "@/lib/vault";
import { profileFreshness } from "@/lib/view";

const CHECKLIST_LIMIT = 8;
const WORTH_STARTING_LIMIT = 3;
const LEVEL_FACET_PREFIX = "character-level-80-";

export function levelingActor(id: string | null): string | null {
  if (!id?.startsWith(LEVEL_FACET_PREFIX)) return null;
  const encoded = id.slice(LEVEL_FACET_PREFIX.length);
  const name = Buffer.from(encoded, "base64url").toString("utf8");
  return Buffer.from(name).toString("base64url") === encoded ? name : "";
}

export type Recommendation = {
  browseOnly?: boolean;
  achievementId?: number;
  wiki?: string;
  requirement?: string;
  region?: string;
  ownedUncredited?: boolean;
  prerequisite?: string;
  effortUnit?: string;
  vaultObjective?: { period: "daily" | "weekly"; id: number; track: string };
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
  trainedSmith?: boolean;
  tracks?: Track[];
  recipeIds: number[];
  owned: Owned;
  vaultDaily: unknown | null;
  vaultWeekly: unknown | null;
  permissions: string[];
  activities?: ActivityId[];
  snapshots?: ReadonlyMap<string, unknown>;
  collections?: {
    progress: unknown;
    definitions: AchievementDef[];
    itemNames: Map<number, string>;
  };
}): ExploreBoard {
  const checks: Recommendation[] = [
    ...listFacets().map((facet) => checkFacet(facet.id, input)),
    ...weaponCards(input.owned, input.snapshots?.get("legendaryarmory")),
    ...discoverCollections({
      progress: input.collections?.progress ?? null,
      definitions: input.collections?.definitions ?? [],
      itemNames: input.collections?.itemNames ?? new Map(),
      owned: input.owned.counts,
      inventory: input.owned.inventory,
    }),
  ];
  const guide = checks.find((c) => c.facetId === "achievement-note");
  if (guide?.achievementId && checks.some((c) => c.facetId === "collection-" + guide.achievementId))
    guide.browseOnly = true;
  // Browse remains searchable even when evidence is too weak to recommend a goal.
  const eligible = checks.filter(
    (item) =>
      !item.browseOnly &&
      item.facetId !== "legendary-note" &&
      !(
        item.facetId === "craft-armorsmith-400" &&
        (input.trainedSmith || !input.armorsmith.value || input.armorsmith.active === false)
      ),
  );
  const inProgress = orderPartial(eligible.filter((item) => item.progress === "partial"));
  const worthStarting = eligible
    .filter((item) => item.progress === "zero" && !item.blocked)
    .sort(
      (a, b) =>
        Number(Boolean(b.ownedUncredited)) - Number(Boolean(a.ownedUncredited)) ||
        (a.remainingWork ?? Infinity) - (b.remainingWork ?? Infinity) ||
        a.name.localeCompare(b.name),
    )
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
    activities: readActivityPreferences(db, profileId),
    characterName: context.characterName,
    tracks: readTracks(db, profileId),
    trainedSmith: context.bestRating("Armorsmith") >= 400,
    armorsmith: context.rosterUnverified
      ? { value: null, reason: "Refresh character progress." }
      : context.discipline("Armorsmith"),
    recipeIds: context.recipeIds,
    owned: ownedForProfile(db, profileId, true),
    vaultDaily: snapshots.get("vault_daily")?.error
      ? null
      : (snapshots.get("vault_daily")?.payload ?? null),
    vaultWeekly: snapshots.get("vault_weekly")?.error
      ? null
      : (snapshots.get("vault_weekly")?.payload ?? null),
    permissions: parsePermissions(profile?.permissions),
    snapshots: new Map(
      [...snapshots].flatMap(([resource, row]) =>
        row.payload === null || row.error ? [] : ([[resource, row.payload]] as const),
      ),
    ),
    collections: {
      progress: snapshots.get("achievements")?.error
        ? null
        : (snapshots.get("achievements")?.payload ?? null),
      definitions,
      itemNames: itemNamesFor(db, definitions),
    },
  });
}

export function facetForRecommendation(item: Recommendation): ExploreFacet {
  return {
    id: item.facetId,
    group: item.facetId.startsWith("weapon-")
      ? "Legendary weapons"
      : item.facetId.startsWith("collection-")
        ? "Achievements and collections"
        : item.scope,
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
  const rows = db.prepare("SELECT id, name, bits, requirement FROM achievement_defs").all() as {
    id: number;
    name: string;
    bits: string;
    requirement: string | null;
  }[];
  const legacy = rows.flatMap((row) => {
    try {
      // Older Hall syncs saved raw API bits, including text steps with no ID.
      const parsed = parseAchievementDef({ ...row, bits: JSON.parse(row.bits) });
      return parsed ? [parsed] : [];
    } catch {
      return [];
    }
  });
  const definitions = new Map(
    loadCollectionDefinitions(db).map((definition) => [definition.id, definition]),
  );
  for (const definition of legacy)
    if (!definitions.has(definition.id)) definitions.set(definition.id, definition);
  return [...definitions.values()];
}

function itemNamesFor(db: DatabaseSync, definitions: AchievementDef[]) {
  const names = new Map<number, string>();
  const ids = new Set<number>();
  for (const definition of definitions) {
    for (const bit of definition.bits) {
      if (bit.type !== "Item" || bit.id === null || !Number.isSafeInteger(bit.id)) continue;
      ids.add(bit.id);
      if (bit.name) names.set(bit.id, bit.name);
    }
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
  const activities = readActivityPreferences(db, profileId);
  return [...(leveling ? [leveling] : []), ...board.inProgress, ...board.worthStarting].filter(
    (item) =>
      item.checked &&
      evaluateActivityRequirement(facetActivity(item.facetId), activities).included &&
      item.facetId !== "craft-armorsmith-400" &&
      !(item.achievementId && savedFacets.has("collection-" + item.achievementId)) &&
      !savedFacets.has(item.facetId),
  );
}

export function recommendationFor(
  db: DatabaseSync,
  profileId: string,
  facetId: string,
): Recommendation | null {
  if (facetId.startsWith(LEVEL_FACET_PREFIX)) {
    const leveling = levelingRecommendation(readCharacterContext(db, profileId));
    return leveling?.facetId === facetId ? leveling : null;
  }
  if (!facetId.startsWith("collection-")) {
    const board = evaluateExploreForProfile(db, profileId);
    return (
      [...board.inProgress, ...board.worthStarting, ...board.browse].find(
        (item) => item.facetId === facetId,
      ) ?? null
    );
  }
  return collectionLookup(db, profileId)(facetId);
}

// One snapshot and catalog per request, including saved goals outside the shortlist.
export function collectionLookup(db: DatabaseSync, profileId: string) {
  const definitions = new Map(readAchievementDefs(db).map((def) => [def.id, def]));
  const snapshot = snapshotMap(profileFreshness(db, profileId).rows).get("achievements");
  const creditById = new Map(
    (parseAchievementProgress(snapshot?.error ? null : snapshot?.payload) ?? []).map((row) => [
      row.id,
      row,
    ]),
  );
  const owned = ownedForProfile(db, profileId);
  return (facetId: string): Recommendation | null => {
    const id = Number(facetId.slice("collection-".length));
    if (!Number.isSafeInteger(id)) return null;
    const definition = definitions.get(id);
    if (!definition) return null;
    const names = itemNamesFor(db, [definition]);
    const credit = creditById.get(id);
    if (credit && !credit.done) {
      const detail = collectionCard(
        credit,
        definition,
        { itemNames: names, owned: owned.counts, inventory: owned.inventory },
        Infinity,
      );
      if (detail) return detail;
    }
    const done = Boolean(credit && credit.done);
    const steps = definition.bits.map((bit, index) => ({
      title: achievementBitTitle(bit, names),
      detail:
        bit.type === "Item"
          ? bit.text && bit.text !== achievementBitTitle(bit, names)
            ? bit.text
            : "Acquire this item and complete the collection action in game."
          : bit.text && bit.text !== achievementBitTitle(bit, names)
            ? bit.text
            : "Complete this objective in game; sync again to verify credit.",
      group: `Objective ${index + 1} of ${definition.bits.length}`,
    }));
    return {
      facetId,
      name: definition.name,
      scope: "account",
      progress: done ? "done" : "unknown",
      checked: true,
      blocked: !done,
      remainingWork: done ? 0 : null,
      rank: null,
      why: done
        ? "Account completion verified."
        : "Catalog objectives are available. Account credit is unknown.",
      remains: done ? "Complete" : "Sync achievements to verify remaining objectives.",
      next: done ? "Nothing remains." : "Check collection credit in game",
      benefits: "The whole account. Collection credit is shared by every character.",
      steps: done
        ? []
        : steps.length > 0
          ? steps
          : [
              {
                group: "Do now",
                title: "Open the collection in game",
                detail: "Use the verified Wiki source for the current acquisition route.",
              },
            ],
    } satisfies Recommendation;
  };
}

function levelingRecommendation({
  characterName,
  level,
  rosterUnverified,
}: Pick<CharacterContext, "characterName" | "level" | "rosterUnverified">): Recommendation | null {
  if (
    rosterUnverified ||
    !characterName ||
    level === null ||
    !Number.isInteger(level) ||
    level < 1 ||
    level >= 80
  )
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
    effortUnit: "levels",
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
  const account = checkAccountFacet(facetId, input);
  if (account) return account;
  return unchecked(facetId, input.characterName);
}

function checkAccountFacet(
  facetId: string,
  input: Parameters<typeof exploreRecommendations>[0],
): Recommendation | null {
  const snapshots = input.snapshots;
  if (!snapshots) return null;
  const facet = facetById(facetId);
  if (!facet) return null;
  const base = {
    facetId,
    name: facet.name,
    scope: "account" as const,
    checked: true,
    blocked: false,
    rank: null,
    benefits: "The account. This progress is shared by every character.",
  };
  const unavailable = (resource: string, label: string): Recommendation => ({
    ...base,
    progress: "unknown",
    blocked: true,
    remainingWork: null,
    why: `${label} is not available in the latest account snapshot.`,
    remains: "Unknown until the required API scope is synchronized.",
    next: "Refresh the connected account or review its API-key permissions.",
    steps: [
      {
        group: "Blocked",
        title: `Sync ${label.toLowerCase()}`,
        detail: `${resource} has no last-usable payload for this profile.`,
      },
    ],
  });

  if (facetId === "mastery-note") {
    if (!snapshots.has("account_masteries") && !snapshots.has("mastery_points"))
      return unavailable("account_masteries", "Mastery progress");
    const trained = recordRows(snapshots.get("account_masteries"));
    const totals = recordRows(asRecord(snapshots.get("mastery_points"))?.totals);
    const needs = masteryNeeds(input.tracks ?? [], trained, totals);
    if (needs?.complete)
      return {
        ...base,
        name: "Mastery training",
        progress: "done",
        remainingWork: 0,
        why: "All reported mastery tracks are fully trained.",
        remains: "No further points needed for these tracks.",
        next: "Nothing remains.",
        steps: [],
      };
    if (needs && !needs.deficits.size)
      return {
        ...base,
        name: "Train a mastery tier",
        progress: "partial",
        remainingWork: null,
        why: "You have enough points for the remaining reported tiers.",
        remains: "Live experience is only visible in game.",
        next: "Select an unfinished tier in the Masteries panel and earn experience in its region.",
        steps: [],
      };
    const region = needs?.deficits.keys().next().value;
    const available = totals.reduce(
      (sum, row) => sum + Math.max(0, numberValue(row.earned) - numberValue(row.spent)),
      0,
    );
    return {
      ...base,
      region,
      browseOnly: !needs,
      name: region ? "Choose the next mastery point" : "Check mastery training",
      progress: trained.length > 0 ? "partial" : "zero",
      remainingWork: null,
      why:
        totals.length &&
        totals.every((row) => finiteNumber(row.earned) !== null && finiteNumber(row.spent) !== null)
          ? `${trained.length} mastery tracks have trained tiers and ${available} earned mastery ${available === 1 ? "point is" : "points are"} currently unspent.`
          : `${trained.length} mastery tracks have trained tiers. Unspent points are unknown.`,
      remains:
        "The API reports trained tiers and point totals, but not the live experience bar for the mastery currently selected in game.",
      next: region
        ? `Earn a point in ${region}. You need ${needs?.deficits.get(region)} more for all reported tiers there.`
        : "Sync mastery tracks and check the current tier in game.",
      steps: !region
        ? []
        : [
            {
              group: "Do now",
              title: "Find the next mastery point",
              detail: "Use the account's completed achievements to avoid points already earned.",
            },
            {
              group: "Get next",
              title: "Train an unfinished mastery tier",
              detail: "Confirm the active experience bar in game before spending the point.",
            },
          ],
    };
  }

  if (facetId === "mounts-note") {
    if (!Array.isArray(snapshots.get("mount_types")))
      return unavailable("mount_types", "Mount unlocks");
    const unlocked = unlockedMountIds(snapshots.get("mount_types"));
    const locked = MOUNT_ROUTES.filter((mount) => !unlocked.has(mount.id));
    const next = locked[0];
    return {
      ...base,
      name: next ? `Unlock ${next.name}` : "Review mount training",
      progress: locked.length === 0 ? "done" : unlocked.size > 0 ? "partial" : "zero",
      effortUnit: "mounts",
      remainingWork: locked.length,
      why: `${MOUNT_ROUTES.length - locked.length} of ${MOUNT_ROUTES.length} verified mount families are unlocked on this account.`,
      remains: next
        ? `${locked.length} verified ${locked.length === 1 ? "family remains" : "families remain"}; mastery training may still be unfinished on unlocked mounts.`
        : "All verified mount families are unlocked; individual mastery tiers may still remain.",
      next: next?.firstStep ?? "Open the Mastery panel and review unfinished mount tiers.",
      steps: locked.slice(0, CHECKLIST_LIMIT).map((mount, index) => ({
        group: index === 0 ? "Do now" : "Later",
        title: next ? `Unlock ${mount.name}` : `Review ${mount.name} training`,
        detail: next ? mount.firstStep : "The permanent type is unlocked on this account.",
      })),
    };
  }

  if (facetId === "achievement-note") {
    if (!snapshots.has("achievements")) return unavailable("achievements", "Achievement progress");
    const rows = recordRows(snapshots.get("achievements"));
    const done = rows.filter((row) => row.done === true).length;
    const started = rows.filter(
      (row) =>
        row.done !== true && (numberValue(row.current) > 0 || arrayValue(row.bits).length > 0),
    ).length;
    const defs = new Map(input.collections?.definitions.map((d) => [d.id, d]));
    const choices = (parseAchievementProgress(snapshots.get("achievements")) ?? [])
      .flatMap((row) => {
        const def = defs.get(row.id);
        if (row.done || !def || (!(row.current ?? 0) && !row.bits?.length)) return [];
        const candidate = collectionCard(
          row,
          def,
          {
            itemNames: input.collections?.itemNames ?? new Map(),
            owned: input.owned.counts,
            inventory: input.owned.inventory,
          },
          Infinity,
        );
        return candidate && candidate.next !== "Unknown" ? [candidate] : [];
      })
      .sort((a, b) => a.remainingWork - b.remainingWork || a.name.localeCompare(b.name));
    const closest = choices[0];
    if (closest)
      return { ...base, ...closest, facetId, effortUnit: "objectives", benefits: base.benefits };
    return {
      ...base,
      browseOnly: true,
      name: started > 0 ? "Continue an account achievement" : "Start an account achievement",
      progress: started > 0 ? "partial" : "zero",
      effortUnit: "achievements",
      remainingWork: started || null,
      why: `${done} recorded achievements are complete and ${started} have verified partial progress.`,
      remains:
        started > 0
          ? `${started} achievements have account progress without a completion flag.`
          : "No partially completed achievement is present in the latest snapshot.",
      next: started
        ? "Sync achievements to refresh missing requirements."
        : "Start a collection from Progression.",
      steps: [],
    };
  }

  if (facetId === "fractal-note") {
    const account = asRecord(snapshots.get("account"));
    if (!account) return unavailable("account", "Fractal level");
    const fractal = fractalProgress(account.fractal_level);
    if (!fractal) return unavailable("account.fractal_level", "Fractal level");
    return {
      ...base,
      name: fractal.nextLevel
        ? `Advance to fractal level ${fractal.nextLevel}`
        : "Fractal level 100",
      progress: fractal.level >= 100 ? "done" : "partial",
      effortUnit: "scales",
      remainingWork: fractal.nextLevel ? 1 : 0,
      why: `The account's personal fractal level is ${fractal.level} (${fractal.tierLabel}).`,
      remains: fractal.nextTierAt
        ? `${fractal.stepsToNextTier} ${fractal.stepsToNextTier === 1 ? "level remains" : "levels remain"} before Tier ${fractal.tier + 1}.`
        : fractal.level < 100
          ? `${100 - fractal.level} levels remain before the personal cap.`
          : "The personal fractal level is capped; daily and challenge progress are separate.",
      next: fractal.nextLevel
        ? `Complete a qualifying scale at or above personal level ${fractal.level}.`
        : "Choose a daily, recommended, or challenge-mode objective separately.",
      steps: [
        {
          group: "Do now",
          title: fractal.nextLevel
            ? `Reach fractal level ${fractal.nextLevel}`
            : "Choose a fractal objective",
          detail:
            "Personal-level advancement is separate from Agony Resistance and daily completion.",
        },
      ],
    };
  }

  if (facetId === "raid-note" || facetId === "strike-note") {
    if (!snapshots.has("raid_events")) return unavailable("raid_events", "Raid event progress");
    const events = stringRows(snapshots.get("raid_events"));
    return {
      ...base,
      name:
        facetId === "strike-note"
          ? "Choose a remaining raid encounter (strike)"
          : "Choose a remaining raid encounter",
      progress: events.length > 0 ? "partial" : "zero",
      remainingWork: null,
      why: `${events.length} supported raid ${events.length === 1 ? "event is" : "events are"} recorded complete for the current API period.`,
      remains:
        "The API does not prove challenge difficulty, reward claims, or a complete lifetime history.",
      next: "Compare the completed event IDs with the current raid wing and encounter catalog.",
      steps: [
        {
          group: "Do now",
          title: "Choose a raid wing or encounter",
          detail:
            "Completed events from the current period stay excluded; difficulty is tracked separately.",
        },
        {
          group: "Reference",
          title: facetId === "strike-note" ? "Raid Encounters (Strikes)" : "Raid",
          detail: "Use the current Wiki encounter grouping when an API event name needs context.",
        },
      ],
    };
  }

  if (facetId === "dungeon-note") {
    if (!snapshots.has("dungeon_paths"))
      return unavailable("dungeon_paths", "Dungeon path progress");
    const paths = stringRows(snapshots.get("dungeon_paths"));
    return {
      ...base,
      name: "Choose an unfinished dungeon path",
      progress: paths.length > 0 ? "partial" : "zero",
      remainingWork: null,
      why: `${paths.length} dungeon ${paths.length === 1 ? "path is" : "paths are"} recorded by the current-period API snapshot.`,
      remains:
        "Story and explorable paths must remain distinct; this endpoint is not lifetime clear history.",
      next: "Choose a path not present in the current snapshot and confirm its entrance requirement.",
      steps: [
        {
          group: "Do now",
          title: "Choose a dungeon",
          detail: "Check story access before selecting an explorable path.",
        },
        {
          group: "Get next",
          title: "Enter the unfinished path",
          detail: "Refresh after completion to update current-period evidence.",
        },
      ],
    };
  }

  if (facetId === "pvp-note") {
    const stats = asRecord(snapshots.get("pvp_stats"));
    if (!stats) return unavailable("pvp_stats", "PvP statistics");
    const rank = finiteNumber(stats.pvp_rank);
    const points = finiteNumber(stats.pvp_rank_points);
    return {
      ...base,
      name: rank === null ? "Choose a PvP objective" : `Advance beyond PvP rank ${rank}`,
      progress: rank && rank > 0 ? "partial" : "zero",
      remainingWork: null,
      why:
        rank === null
          ? "PvP statistics are synchronized, but no lifetime rank was returned."
          : `The account's lifetime PvP rank is ${rank}${points === null ? "" : ` with ${points.toLocaleString("en-US")} rank points`}.`,
      remains:
        "Lifetime rank does not prove current-season placement, rating, or reward-track position.",
      next: "Choose a lifetime-rank or current-season objective without mixing their evidence.",
      steps: [
        {
          group: "Do now",
          title: "Review Structured PvP rank",
          detail: "Use lifetime rank only for the next lifetime milestone.",
        },
        {
          group: "Get next",
          title: "Review the current PvP season",
          detail: "Season standings are tracked separately when the API returns them.",
        },
      ],
    };
  }

  if (facetId === "wvw-note") {
    const account = asRecord(snapshots.get("account"));
    if (!account) return unavailable("account", "WvW rank");
    const rank = finiteNumber(account.wvw_rank);
    return {
      ...base,
      name: rank === null ? "Choose a WvW objective" : `Advance beyond WvW rank ${rank}`,
      progress: rank && rank > 0 ? "partial" : "zero",
      remainingWork: null,
      why:
        rank === null
          ? "The account snapshot does not contain a WvW rank."
          : `The account's WvW rank is ${rank}.`,
      remains:
        "Pips, skirmish progress, reward tracks, and character ability choices are not proven by this rank.",
      next: "Choose a rank milestone or record a separate player-confirmed reward-track checkpoint.",
      steps: [
        {
          group: "Do now",
          title: "Choose the next WvW rank milestone",
          detail: "Keep rank separate from pips and reward-track progress.",
        },
      ],
    };
  }

  if (facetId === "event-note") {
    if (!snapshots.has("worldbosses")) return unavailable("worldbosses", "World-boss completion");
    const bosses = stringRows(snapshots.get("worldbosses"));
    return {
      ...base,
      name: "Choose an unfinished world boss",
      progress: bosses.length > 0 ? "partial" : "zero",
      remainingWork: null,
      why: `${bosses.length} world-boss ${bosses.length === 1 ? "event is" : "events are"} recorded complete for the current daily period.`,
      remains:
        "The account endpoint lists completed boss IDs; the rotating event schedule comes from public reference data.",
      next: "Pick a world boss not present in today's completed list and check its next spawn window.",
      steps: [
        {
          group: "Do now",
          title: "Open the world boss schedule",
          detail: "Choose a boss that is not already complete for this account today.",
        },
      ],
    };
  }

  if (facetId === "legendary-note") {
    if (!snapshots.has("legendaryarmory"))
      return unavailable("legendaryarmory", "Legendary Armory");
    const rows = recordRows(snapshots.get("legendaryarmory"));
    const copies = rows.reduce((sum, row) => sum + Math.max(1, numberValue(row.count)), 0);
    return {
      ...base,
      name: "Choose the next legendary project",
      progress: "zero",
      remainingWork: null,
      why: `${copies} legendary ${copies === 1 ? "copy is" : "copies are"} recorded in the account armory.`,
      remains: "The API does not identify which unowned legendary route is currently intended.",
      next: "Choose a legendary, then track its verified collection or gift chain.",
      steps: [
        {
          group: "Do now",
          title: "Choose a legendary item",
          detail: "Start from an unowned slot or a collection already in progress.",
        },
        {
          group: "Get next",
          title: "Open its legendary collection",
          detail: "Cross-reference the current Wiki recipe and collection chain.",
        },
      ],
    };
  }

  if (facetId === "economy-note") {
    if (!snapshots.has("wallet")) return unavailable("wallet", "Wallet balances");
    const positive = recordRows(snapshots.get("wallet")).filter(
      (row) => numberValue(row.value) > 0,
    );
    return {
      ...base,
      name: "Choose an account purchase goal",
      progress: positive.length > 0 ? "partial" : "zero",
      remainingWork: null,
      why: `${positive.length} synchronized wallet currencies currently have a positive balance.`,
      remains:
        "A balance does not identify what the player intends to buy or sell, and the app never places Trading Post orders.",
      next: "Choose a Marketplace or Wishlist target and compare its verified costs with current holdings.",
      steps: [
        {
          group: "Do now",
          title: "Open Marketplace",
          detail: "Filter to an activity and compare verified costs with the account wallet.",
        },
        {
          group: "Get next",
          title: "Add a reward to the Wishlist",
          detail: "Wishlist shortfalls remain account-specific and do not place orders.",
        },
      ],
    };
  }

  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function recordRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter(
        (row): row is Record<string, unknown> =>
          Boolean(row) && typeof row === "object" && !Array.isArray(row),
      )
    : [];
}

function stringRows(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((row): row is string => typeof row === "string") : [];
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function numberValue(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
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
      ? "Use the Discovery tab at the crafting station."
      : `Craft × ${row.crafts}`,
  }));
  return {
    ...base,
    progress: rating === 0 ? "zero" : "partial",
    prerequisite: materials.blocked
      ? `Review missing materials before crafting. ${materials.line}`
      : undefined,
    blocked: materials.blocked,
    effortUnit: "rating points",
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
  const objectives = [
    ...(daily ?? []).map((row) => ({ ...row, period: "daily" as const })),
    ...(weekly ?? []).map((row) => ({ ...row, period: "weekly" as const })),
  ];
  const open = objectives
    .filter(
      (row) =>
        !input.activities ||
        evaluateActivityRequirement(vaultActivity(row.track), input.activities).included,
    )
    .sort((a, b) => Number(b.ready) - Number(a.ready));
  if (!open.length && (daily === null || weekly === null || objectives.length)) {
    return {
      ...base,
      progress: "unknown",
      blocked: true,
      remainingWork: null,
      rank: null,
      why: objectives.length
        ? "No verified open objective matches your activities."
        : "One Vault period is unavailable.",
      next: "Unknown",
      remains: "Unknown",
      steps: [],
    };
  }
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
    vaultObjective: { period: open[0].period, id: open[0].id, track: open[0].track },
    effortUnit: "objectives",
    remainingWork: open.length,
    rank: null,
    why: chestsComplete
      ? `The daily and weekly chests are complete. ${open.length} optional objectives are still open.${unknownTrack}`
      : `The account has ${open.length} open Wizard's Vault objectives.${unknownTrack}`,
    remains: chestsComplete
      ? `${open.length} optional objectives remain.${unknownTrack}`
      : `${open.length} objectives remain.${unknownTrack}`,
    next: open[0].ready ? `Claim ${open[0].title}` : open[0].title,
    steps: open.slice(0, CHECKLIST_LIMIT).map((row, index) => ({
      group: index === 0 ? "Do now" : "Get next",
      title: row.ready ? `Claim ${row.title}` : row.title,
      detail: `${row.period} ${row.track} objective`,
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
