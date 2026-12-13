import { evaluateActivityRequirement, type ActivityId, type ActivityView } from "@/lib/activities";
import type { CostComponent, VendorOffer } from "@/lib/marketplace-catalog";
import type { SnapshotResource, SnapshotRow } from "@/lib/snapshots";

export type StableId<Kind extends string, Value extends string | number = string> = Value & {
  readonly __kind: Kind;
};

export type MapId = StableId<"map", number>;
export type RegionId = StableId<"region">;
export type UnlockId = StableId<"unlock">;
export type AchievementId = StableId<"achievement", number>;
export type RewardId = StableId<"reward">;
export type RecipeId = StableId<"recipe", number>;
export type VendorId = StableId<"vendor">;
export type OfferId = StableId<"offer">;

export type CatalogProvenance = {
  source: "arenanet" | "gw2-wiki" | "trading-post" | "verified-vendor";
  sourceUrl: string;
  verifiedAt: string;
};

export type AccountDomainSupport = {
  resource: SnapshotResource;
  endpoint: string;
  permissions: readonly string[];
  coverage: "full" | "partial";
  supportsConfirmedZero: boolean;
  knownGaps: readonly string[];
};

export type CharacterDomainSupport = {
  domain: "equipment" | "builds" | "disciplines" | "inventory" | "recipes";
  endpoint: string;
  permissions: readonly string[];
  implemented: boolean;
  coverage: "full" | "partial";
  knownGaps: readonly string[];
};

export type PublicCatalogSupport = {
  domain:
    | "currencies"
    | "items"
    | "market-prices"
    | "acquisition-relationships"
    | "mount-types"
    | "collections"
    | "fractal-progression";
  source: CatalogProvenance["source"];
  endpoint: string;
  implemented: boolean;
  coverage: "full" | "partial";
  knownGaps: readonly string[];
};

export const ACCOUNT_DOMAIN_SUPPORT: readonly AccountDomainSupport[] = [
  domain("account", "/v2/account", ["account"], "full", false),
  domain("characters", "/v2/characters?ids=all", ["characters"], "partial", false, [
    "Last login is not exposed by ArenaNet.",
    "Detailed equipment, builds, disciplines, and bags require character endpoints.",
  ]),
  domain("vault_daily", "/v2/account/wizardsvault/daily", ["account", "progression"], "full", true),
  domain(
    "vault_weekly",
    "/v2/account/wizardsvault/weekly",
    ["account", "progression"],
    "full",
    true,
  ),
  domain("bank", "/v2/account/bank", ["inventories"], "full", true),
  domain("materials", "/v2/account/materials", ["inventories"], "full", true),
  domain("shared", "/v2/account/inventory", ["inventories"], "full", true),
  domain("achievements", "/v2/account/achievements", ["progression"], "partial", true, [
    "Unsupported achievement evidence does not establish completion.",
  ]),
  domain("worldbosses", "/v2/account/worldbosses", ["account", "progression"], "full", true),
  domain("legendaryarmory", "/v2/account/legendaryarmory", ["inventories"], "full", true),
  domain("minis", "/v2/account/minis", ["unlocks"], "full", true),
  domain("mount_types", "/v2/account/mounts/types", ["account", "unlocks"], "full", true),
  domain(
    "account_masteries",
    "/v2/account/masteries",
    ["account", "progression"],
    "partial",
    true,
    ["Mastery definitions are resolved from the separate public catalog."],
  ),
  domain("mastery_points", "/v2/account/mastery/points", ["account", "progression"], "full", true),
  domain("raid_events", "/v2/account/raids", ["account", "progression"], "partial", true, [
    "An event flag does not prove challenge difficulty or permanent mastery.",
  ]),
  domain("dungeon_paths", "/v2/account/dungeons", ["account", "progression"], "partial", true, [
    "The endpoint represents its documented current period, not lifetime path history.",
  ]),
  domain("pvp_stats", "/v2/pvp/stats", ["pvp"], "partial", false, [
    "Lifetime stats do not prove current-season rating or placement.",
  ]),
  domain("pvp_standings", "/v2/pvp/standings", ["pvp"], "partial", true, [
    "Expired seasons remain separate from current standings.",
  ]),
  domain("wallet", "/v2/account/wallet", ["wallet"], "full", true),
  domain("recipes", "/v2/account/recipes", ["account", "unlocks"], "full", true),
];

export const CHARACTER_DOMAIN_SUPPORT: readonly CharacterDomainSupport[] = [
  characterDomain(
    "equipment",
    "/v2/characters/:name/equipment",
    ["characters", "builds"],
    false,
    "partial",
    ["The current sync does not persist equipment separately."],
  ),
  characterDomain(
    "builds",
    "/v2/characters/:name/buildtabs",
    ["characters", "builds"],
    false,
    "partial",
    ["The current sync does not persist build tabs."],
  ),
  characterDomain(
    "disciplines",
    "/v2/characters/:name/crafting",
    ["account", "characters"],
    true,
    "full",
  ),
  characterDomain(
    "inventory",
    "/v2/characters/:name/inventory",
    ["account", "characters", "inventories"],
    true,
    "full",
  ),
  characterDomain(
    "recipes",
    "/v2/characters/:name/recipes",
    ["account", "characters", "inventories"],
    true,
    "partial",
    ["Only the bounded active-character and pinned-goal roster is refreshed in detail."],
  ),
];

export const PUBLIC_CATALOG_SUPPORT: readonly PublicCatalogSupport[] = [
  publicCatalog("currencies", "arenanet", "/v2/currencies", true, "full"),
  publicCatalog("items", "arenanet", "/v2/items", true, "partial", [
    "ArenaNet does not provide every Wiki-only reward relationship.",
  ]),
  publicCatalog("market-prices", "trading-post", "/v2/commerce/prices", true, "partial", [
    "Trading Post prices do not establish vendor prices or availability.",
  ]),
  publicCatalog("mount-types", "arenanet", "/v2/mounts/types", true, "full", [
    "Acquisition guidance is enriched from versioned Guild Wars 2 Wiki references.",
  ]),
  publicCatalog("collections", "arenanet", "/v2/achievements", true, "partial", [
    "The public definition catalog is complete for imported ItemSet and collection-category achievements; account completion still depends on the achievements permission.",
  ]),
  publicCatalog(
    "fractal-progression",
    "gw2-wiki",
    "https://wiki.guildwars2.com/wiki/Fractals_of_the_Mists",
    true,
    "partial",
    [
      "Tier and scale progression are cached; rotating instabilities and daily schedules are not inferred from static data.",
    ],
  ),
  publicCatalog(
    "acquisition-relationships",
    "gw2-wiki",
    "Guild Wars 2 Wiki Cargo/SMW exports",
    true,
    "partial",
    [
      "Story position, resets, purchase limits, and completion can remain unknown.",
      "The previous verified catalog remains authoritative when publication validation fails.",
    ],
  ),
];

function domain(
  resource: SnapshotResource,
  endpoint: string,
  permissions: readonly string[],
  coverage: AccountDomainSupport["coverage"],
  supportsConfirmedZero: boolean,
  knownGaps: readonly string[] = [],
): AccountDomainSupport {
  return { resource, endpoint, permissions, coverage, supportsConfirmedZero, knownGaps };
}

function characterDomain(
  domain: CharacterDomainSupport["domain"],
  endpoint: string,
  permissions: readonly string[],
  implemented: boolean,
  coverage: CharacterDomainSupport["coverage"],
  knownGaps: readonly string[] = [],
): CharacterDomainSupport {
  return { domain, endpoint, permissions, implemented, coverage, knownGaps };
}

function publicCatalog(
  domain: PublicCatalogSupport["domain"],
  source: PublicCatalogSupport["source"],
  endpoint: string,
  implemented: boolean,
  coverage: PublicCatalogSupport["coverage"],
  knownGaps: readonly string[] = [],
): PublicCatalogSupport {
  return { domain, source, endpoint, implemented, coverage, knownGaps };
}

export type SnapshotEvidenceState =
  "confirmed" | "partial" | "stale" | "missing-permission" | "unknown";

export type DomainSnapshot = {
  resource: SnapshotResource;
  source: "arenanet";
  payload: unknown | null;
  state: SnapshotEvidenceState;
  checkedAt: string | null;
  succeededAt: string | null;
  ageMs: number | null;
  permission: "granted" | "missing" | "unknown";
  coverage: AccountDomainSupport["coverage"];
  error: string | null;
};

export function describeDomainSnapshot(
  support: AccountDomainSupport,
  row: SnapshotRow | undefined,
  grantedPermissions: readonly string[],
  now = Date.now(),
  staleAfterMs = 30 * 60_000,
): DomainSnapshot {
  const permissionsKnown = grantedPermissions.length > 0;
  const missingPermission =
    permissionsKnown &&
    support.permissions.some((permission) => !grantedPermissions.includes(permission));
  const permission = missingPermission ? "missing" : permissionsKnown ? "granted" : "unknown";
  const ageMs = row?.succeededAt ? Math.max(0, now - new Date(row.succeededAt).getTime()) : null;
  let state: SnapshotEvidenceState;
  if (missingPermission || (!row?.payload && row?.error?.toLowerCase().includes("permission"))) {
    state = "missing-permission";
  } else if (!row?.payload) {
    state = "unknown";
  } else if (row.error || support.coverage === "partial") {
    state = "partial";
  } else if (ageMs === null || ageMs > staleAfterMs) {
    state = "stale";
  } else {
    state = "confirmed";
  }
  return {
    resource: support.resource,
    source: "arenanet",
    payload: row?.payload ?? null,
    state,
    checkedAt: row?.checkedAt ?? null,
    succeededAt: row?.succeededAt ?? null,
    ageMs,
    permission,
    coverage: support.coverage,
    error: row?.error ?? null,
  };
}

export type HoldingsEvidence = {
  balances: ReadonlyMap<number, number>;
  items: ReadonlyMap<number, number>;
  itemsComplete: boolean;
  state: "fresh" | "stale" | "missing" | "missing-permission" | "error";
};

export type CostEvidence = CostComponent & {
  required: number;
  held: number | null;
  state: "sufficient" | "insufficient" | "stale" | "unknown";
};

export type OfferEvaluation = {
  components: CostEvidence[];
  holdings: "sufficient" | "insufficient" | "stale" | "unknown";
  affordability: "affordable" | "unaffordable" | "unknown";
  activity: ReturnType<typeof evaluateActivityRequirement>;
  unlockEligibility: "eligible" | "blocked" | "unknown";
  availability: "available" | "retired" | "unknown";
  eligible: boolean;
};

export function evaluateOffer(
  offer: VendorOffer,
  holdings: HoldingsEvidence,
  selectedActivities: ActivityId[],
  activityView: ActivityView = "mine",
  purchases = 1,
): OfferEvaluation {
  const safePurchases = Number.isSafeInteger(purchases) && purchases > 0 ? purchases : 1;
  const components = offer.costs.map((component): CostEvidence => {
    const required = component.amount * safePurchases;
    const held = heldFor(component, holdings);
    const state =
      holdings.state === "stale"
        ? "stale"
        : held === null || holdings.state !== "fresh"
          ? "unknown"
          : held >= required
            ? "sufficient"
            : "insufficient";
    return { ...component, required, held, state };
  });
  const componentStates = new Set(components.map((component) => component.state));
  const holdingState = componentStates.has("unknown")
    ? "unknown"
    : componentStates.has("stale")
      ? "stale"
      : componentStates.has("insufficient")
        ? "insufficient"
        : "sufficient";
  const activity = evaluateActivityRequirement(offer.requirement, selectedActivities, activityView);
  const unlockEligibility = offer.unlockRequirement ? "unknown" : "eligible";
  const availability =
    offer.availability === "verified"
      ? "available"
      : offer.availability === "retired"
        ? "retired"
        : "unknown";
  const affordability =
    holdingState === "sufficient"
      ? "affordable"
      : holdingState === "insufficient"
        ? "unaffordable"
        : "unknown";
  return {
    components,
    holdings: holdingState,
    affordability,
    activity,
    unlockEligibility,
    availability,
    eligible:
      affordability === "affordable" &&
      availability === "available" &&
      unlockEligibility === "eligible" &&
      activity.state !== "excluded" &&
      activity.state !== "unverified",
  };
}

function heldFor(component: CostComponent, holdings: HoldingsEvidence) {
  if (component.kind === "item") {
    return holdings.itemsComplete ? (holdings.items.get(component.itemId) ?? 0) : null;
  }
  return holdings.balances.get(component.kind === "coin" ? 1 : component.currencyId) ?? 0;
}
