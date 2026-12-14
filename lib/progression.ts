import type { DatabaseSync } from "node:sqlite";
import { parseAchievementDef, type AchievementDef } from "@/lib/collections";
import { readProgressionFamily } from "@/lib/progression-catalog";

export type FractalProgress = {
  level: number;
  tier: 1 | 2 | 3 | 4;
  tierLabel: string;
  nextLevel: number | null;
  nextTierAt: number | null;
  stepsToNextTier: number;
};

export type FractalTier = {
  tier: 1 | 2 | 3 | 4;
  minLevel: number;
  maxLevel: number;
  nextTierAt: number | null;
};

const FALLBACK_FRACTAL_TIERS: readonly FractalTier[] = [
  { tier: 1, minLevel: 1, maxLevel: 25, nextTierAt: 26 },
  { tier: 2, minLevel: 26, maxLevel: 50, nextTierAt: 51 },
  { tier: 3, minLevel: 51, maxLevel: 75, nextTierAt: 76 },
  { tier: 4, minLevel: 76, maxLevel: 100, nextTierAt: null },
];

export function fractalProgress(
  value: unknown,
  tiers: readonly FractalTier[] = FALLBACK_FRACTAL_TIERS,
): FractalProgress | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const level = Math.min(100, Math.max(1, Math.trunc(value)));
  const definition =
    tiers.find((entry) => level >= entry.minLevel && level <= entry.maxLevel) ??
    FALLBACK_FRACTAL_TIERS.find((entry) => level >= entry.minLevel && level <= entry.maxLevel)!;
  const tier = definition.tier;
  const nextTierAt = definition.nextTierAt;
  return {
    level,
    tier,
    tierLabel: `Tier ${tier}`,
    nextLevel: level < 100 ? level + 1 : null,
    nextTierAt,
    stepsToNextTier: nextTierAt ? Math.max(0, nextTierAt - level) : 0,
  };
}

export type MountRoute = {
  id: string;
  name: string;
  use: string;
  firstStep: string;
  branches: string[];
  sourceUrl: string;
  icon?: string;
  collectionIds?: number[];
};

export const MOUNT_ROUTES: readonly MountRoute[] = [
  {
    id: "raptor",
    name: "Raptor",
    use: "Long horizontal leaps",
    firstStep: "Confirm the permanent Path of Fire or alternate account unlock.",
    branches: ["Path of Fire story", "Expansion alternate access"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Raptor",
  },
  {
    id: "springer",
    name: "Springer",
    use: "Vertical traversal",
    firstStep: "Reach Highjump Ranch and complete the local unlock requirements.",
    branches: ["Highjump Ranch", "Alternate expansion access"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Springer",
  },
  {
    id: "skimmer",
    name: "Skimmer",
    use: "Water and hazard traversal",
    firstStep: "Reach Skimmer Ranch and complete its local unlock route.",
    branches: ["Skimmer Ranch", "Underwater mastery follow-up"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Skimmer",
  },
  {
    id: "jackal",
    name: "Jackal",
    use: "Sand portals and rapid evasion",
    firstStep: "Reach Sand Jackal Run with the required traversal access.",
    branches: ["Sand Jackal Run"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Jackal",
  },
  {
    id: "griffon",
    name: "Griffon",
    use: "Fast aerial traversal",
    firstStep: "Finish the Path of Fire story, then complete the six Open Skies collections.",
    branches: ["Open Skies regional collections"],
    collectionIds: [3634, 3686, 3834, 3856, 3662, 3758],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Griffon",
  },
  {
    id: "roller_beetle",
    name: "Roller Beetle",
    use: "High-speed ground traversal",
    firstStep: "Begin the Beetle Juice collection after its Living World story gate.",
    branches: ["Beetle Juice", "Beetle Saddle", "Beetle Feed"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Roller_Beetle",
  },
  {
    id: "warclaw",
    name: "Warclaw",
    use: "WvW and open-world mobility",
    firstStep: "Choose the current WvW or Janthir acquisition route.",
    branches: ["World vs. World", "Janthir Wilds"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Warclaw",
  },
  {
    id: "skyscale",
    name: "Skyscale",
    use: "Hovering and precision flight",
    firstStep: "Choose the Living World Season 4 or Secrets of the Obscure route.",
    branches: ["Living World Season 4", "Secrets of the Obscure"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Skyscale",
  },
  {
    id: "siege_turtle",
    name: "Siege Turtle",
    use: "Two-player siege mount",
    firstStep: "Obtain a turtle egg through a verified route, then begin Raising a Mount.",
    branches: ["Raising a Mount", "Egg acquisition alternatives"],
    sourceUrl: "https://wiki.guildwars2.com/wiki/Siege_Turtle",
  },
] as const;

export function unlockedMountIds(payload: unknown) {
  return new Set(
    Array.isArray(payload)
      ? payload
          .filter((value): value is string => typeof value === "string")
          .map((id) => (id === "turtle" ? "siege_turtle" : id))
      : [],
  );
}

export function loadMountRoutes(db: DatabaseSync): MountRoute[] {
  const cached = readProgressionFamily<MountRoute>(db, "mounts")
    .map((entry) => entry.payload)
    .filter(isMountRoute);
  return cached.length > 0 ? cached : [...MOUNT_ROUTES];
}

export function loadFractalTiers(db: DatabaseSync): FractalTier[] {
  const cached = readProgressionFamily<FractalTier>(db, "fractal-tiers")
    .map((entry) => entry.payload)
    .filter(isFractalTier)
    .sort((a, b) => a.minLevel - b.minLevel);
  return cached.length === 4 ? cached : [...FALLBACK_FRACTAL_TIERS];
}

export function loadFractalScaleCount(db: DatabaseSync) {
  return readProgressionFamily(db, "fractal-scales").length;
}

export function loadCollectionDefinitions(db: DatabaseSync): AchievementDef[] {
  return readProgressionFamily(db, "collections").flatMap((entry) => {
    const parsed = parseAchievementDef(entry.payload);
    return parsed ? [parsed] : [];
  });
}

function isMountRoute(value: unknown): value is MountRoute {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    typeof row.name === "string" &&
    typeof row.use === "string" &&
    typeof row.firstStep === "string" &&
    Array.isArray(row.branches) &&
    row.branches.every((branch) => typeof branch === "string") &&
    typeof row.sourceUrl === "string" &&
    (row.icon === undefined || typeof row.icon === "string") &&
    (row.collectionIds === undefined ||
      (Array.isArray(row.collectionIds) && row.collectionIds.every((id) => typeof id === "number")))
  );
}

function isFractalTier(value: unknown): value is FractalTier {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  return (
    (row.tier === 1 || row.tier === 2 || row.tier === 3 || row.tier === 4) &&
    typeof row.minLevel === "number" &&
    typeof row.maxLevel === "number" &&
    (row.nextTierAt === null || typeof row.nextTierAt === "number")
  );
}
