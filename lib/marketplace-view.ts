import { evaluateActivityRequirement, type ActivityId, type ActivityView } from "@/lib/activities";
import { currencyById, type VendorOffer } from "@/lib/marketplace-catalog";
import { evaluateOffer } from "@/lib/data-contracts";
import type { WalletState, WishlistGoal } from "@/lib/wishlist";

export const MARKETPLACE_CATEGORIES = [
  "Items",
  "Gear",
  "Skins",
  "Containers",
  "Recipes",
  "Services",
  "Other",
] as const;

export type MarketplaceCategory = (typeof MARKETPLACE_CATEGORIES)[number];
export type MarketplaceSort = "random" | "az" | "za";

export type MarketplaceFilters = {
  query: string;
  currencyId: number | null;
  mapSlug: string;
  categories: MarketplaceCategory[];
  activities: ActivityView;
  mode: "buy" | "all";
  sort: MarketplaceSort;
  seed: string;
};

export type MarketplaceReward = {
  key: string;
  name: string;
  type: VendorOffer["reward"]["type"];
  icon: string | null;
  rarity: string | null;
  category: MarketplaceCategory;
  offer: VendorOffer;
  offers: VendorOffer[];
  savedGoalId: string | null;
  affordable: boolean;
};

export type MarketplaceResults = {
  rewards: MarketplaceReward[];
  totalBeforeCategory: number;
  filteredTotal: number;
  categoryCounts: Record<MarketplaceCategory, number>;
};

export function marketplaceHeading(category: string, type: string) {
  return category.trim().toLocaleLowerCase() === type.trim().toLocaleLowerCase()
    ? category
    : `${category} · ${type}`;
}

export function marketplaceCategory(offer: VendorOffer): MarketplaceCategory {
  switch (offer.reward.type) {
    case "gear":
      return "Gear";
    case "skin":
      return "Skins";
    case "container":
      return "Containers";
    case "recipe":
      return "Recipes";
    case "service":
    case "unlock":
      return "Services";
    case "item":
      return "Items";
    default:
      return "Other";
  }
}

export function offerIsAffordable(offer: VendorOffer, wallet: WalletState) {
  const evaluation = evaluateOffer(offer, wallet, [], "all");
  return (
    evaluation.affordability === "affordable" &&
    evaluation.availability === "available" &&
    evaluation.unlockEligibility === "eligible"
  );
}

function offerMatchesText(offer: VendorOffer, query: string) {
  if (!query) return true;
  return [
    offer.reward.name,
    offer.vendor,
    offer.location?.map ?? "",
    offer.location?.region ?? "",
    offer.location?.release ?? "",
    offer.family ?? "",
    ...offer.costs.map((cost) =>
      cost.kind === "currency"
        ? (currencyById(cost.currencyId)?.name ?? "")
        : cost.kind === "item"
          ? cost.name
          : "Coin",
    ),
  ].some((value) => value.toLowerCase().includes(query));
}

export function offerMatchesMarketplace(
  offer: VendorOffer,
  filters: MarketplaceFilters,
  selectedActivities: ActivityId[],
  wallet: WalletState,
) {
  if (offer.availability === "retired" || !offer.costs.some((cost) => cost.kind !== "coin")) {
    return false;
  }
  if (
    !evaluateActivityRequirement(offer.requirement, selectedActivities, filters.activities).included
  ) {
    return false;
  }
  if (!offerMatchesText(offer, filters.query)) return false;
  if (
    filters.currencyId &&
    !offer.costs.some((cost) => cost.kind === "currency" && cost.currencyId === filters.currencyId)
  ) {
    return false;
  }
  if (filters.mapSlug && offer.location?.mapSlug !== filters.mapSlug) return false;
  return filters.mode !== "buy" || offerIsAffordable(offer, wallet);
}

function seededScore(seed: string, key: string) {
  let value = 2166136261;
  for (const character of `${seed}:${key}`) {
    value ^= character.charCodeAt(0);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

export function buildMarketplaceResults(
  offers: VendorOffer[],
  filters: MarketplaceFilters,
  selectedActivities: ActivityId[],
  wallet: WalletState,
  goals: WishlistGoal[] = [],
): MarketplaceResults {
  const grouped = new Map<string, VendorOffer[]>();
  for (const offer of offers) {
    if (!offerMatchesMarketplace(offer, filters, selectedActivities, wallet)) continue;
    const current = grouped.get(offer.reward.id);
    if (current) current.push(offer);
    else grouped.set(offer.reward.id, [offer]);
  }

  const savedByReward = new Map(goals.map((goal) => [goal.rewardId, goal.id]));
  const categoryCounts = Object.fromEntries(
    MARKETPLACE_CATEGORIES.map((category) => [category, 0]),
  ) as Record<MarketplaceCategory, number>;
  const allRewards = [...grouped.entries()].map(([key, matches]) => {
    const ordered = matches.toSorted((left, right) => left.id.localeCompare(right.id));
    const preferred = ordered.find((offer) => offerIsAffordable(offer, wallet)) ?? ordered[0];
    const category = marketplaceCategory(preferred);
    categoryCounts[category] += 1;
    return {
      key,
      name: preferred.reward.name,
      type: preferred.reward.type,
      icon: preferred.reward.icon ?? null,
      rarity: preferred.reward.rarity ?? null,
      category,
      offer: preferred,
      offers: ordered,
      savedGoalId: savedByReward.get(key) ?? null,
      affordable: offerIsAffordable(preferred, wallet),
    } satisfies MarketplaceReward;
  });

  const selected = new Set(filters.categories);
  const rewards = allRewards.filter(
    (reward) => selected.size === 0 || selected.has(reward.category),
  );
  rewards.sort((left, right) => {
    if (filters.sort === "az")
      return left.name.localeCompare(right.name) || left.key.localeCompare(right.key);
    if (filters.sort === "za")
      return right.name.localeCompare(left.name) || left.key.localeCompare(right.key);
    return (
      seededScore(filters.seed, left.key) - seededScore(filters.seed, right.key) ||
      left.key.localeCompare(right.key)
    );
  });

  return {
    rewards,
    totalBeforeCategory: allRewards.length,
    filteredTotal: rewards.length,
    categoryCounts,
  };
}

export function marketplacePageForResize(
  previousPage: number,
  previousPageSize: number,
  nextPageSize: number,
  total: number,
) {
  const firstIndex = Math.max(0, previousPage - 1) * Math.max(1, previousPageSize);
  const pageCount = Math.max(1, Math.ceil(total / Math.max(1, nextPageSize)));
  return Math.min(pageCount, Math.floor(firstIndex / Math.max(1, nextPageSize)) + 1);
}
