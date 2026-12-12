import type { ActivityId, ActivityRequirement } from "@/lib/activities";
import currencySnapshot from "@/lib/generated/currencies.json";
import marketplaceSnapshot from "@/lib/generated/marketplace.json";
import marketplaceRaritySnapshot from "@/lib/generated/marketplace-item-rarities.json";

export type CatalogLocation = {
  region: string;
  map: string;
  mapSlug: string;
  area: string;
  waypoint?: string;
  release?: string;
};

export type CurrencyDefinition = {
  id: number;
  name: string;
  description: string;
  icon: string | null;
  order: number;
};

export type EarningSource = {
  id: string;
  currencyId: number;
  name: string;
  location: CatalogLocation | null;
  requirement: ActivityRequirement;
  payout: { min: number; max: number } | null;
  prerequisite?: string;
  repeatability?: string;
  sourceUrl: string;
  verifiedAt: string;
};

export type CostComponent =
  | { kind: "currency"; currencyId: number; amount: number }
  | { kind: "item"; itemId: number; name: string; amount: number }
  | { kind: "coin"; amount: number };

export type CatalogReward = {
  id: string;
  name: string;
  type: "item" | "service" | "unlock" | "container" | "recipe" | "gear" | "skin";
  itemId?: number;
  icon?: string;
  rarity?: string;
};

export type VendorOffer = {
  id: string;
  sourceKey?: string;
  reward: CatalogReward;
  quantity: number;
  vendor: string;
  location: CatalogLocation | null;
  costs: CostComponent[];
  requirement: ActivityRequirement;
  unlockRequirement?: string;
  purchaseLimit?: string;
  availability: "verified" | "check-in-game" | "retired";
  sourceUrl: string;
  verifiedAt: string;
  family?: string;
};

export const CURRENCIES = currencySnapshot.definitions as CurrencyDefinition[];
export const NON_COIN_CURRENCIES = CURRENCIES.filter((currency) => currency.id !== 1);

const OPEN_WORLD: ActivityRequirement = { verified: true, anyOf: ["open-world"] };

export const EARNING_SOURCES: EarningSource[] = [
  {
    id: "volatile-magic-dragonfall-events",
    currencyId: 45,
    name: "Dragonfall events and map rewards",
    location: {
      region: "Crystal Desert",
      map: "Dragonfall",
      mapSlug: "dragonfall",
      area: "Dragonfall",
      release: "Living World Season 4",
    },
    requirement: OPEN_WORLD,
    payout: null,
    repeatability: "Repeatable; exact payout varies by event and reward source.",
    sourceUrl: "https://wiki.guildwars2.com/wiki/Volatile_Magic",
    verifiedAt: "2026-12-11",
  },
  {
    id: "volatile-magic-domain-kourna",
    currencyId: 45,
    name: "Domain of Kourna events and gathering",
    location: {
      region: "Crystal Desert",
      map: "Domain of Kourna",
      mapSlug: "domain-of-kourna",
      area: "Domain of Kourna",
      release: "Living World Season 4",
    },
    requirement: OPEN_WORLD,
    payout: null,
    repeatability: "Repeatable; exact payout varies by source.",
    sourceUrl: "https://wiki.guildwars2.com/wiki/Volatile_Magic",
    verifiedAt: "2026-12-11",
  },
  {
    id: "unbound-magic-bitterfrost",
    currencyId: 35,
    name: "Bitterfrost Frontier gathering and events",
    location: {
      region: "Shiverpeak Mountains",
      map: "Bitterfrost Frontier",
      mapSlug: "bitterfrost-frontier",
      area: "Bitterfrost Frontier",
      release: "Living World Season 3",
    },
    requirement: OPEN_WORLD,
    payout: null,
    repeatability: "Repeatable; exact payout varies by source.",
    sourceUrl: "https://wiki.guildwars2.com/wiki/Unbound_Magic",
    verifiedAt: "2026-12-11",
  },
  {
    id: "badges-wvw-objectives",
    currencyId: 15,
    name: "World vs. World objectives and rewards",
    location: null,
    requirement: { verified: true, anyOf: ["wvw"] },
    payout: null,
    repeatability: "Repeatable; payout varies by objective and reward track.",
    sourceUrl: "https://wiki.guildwars2.com/wiki/Badge_of_Honor",
    verifiedAt: "2026-12-11",
  },
  {
    id: "karma-general-account",
    currencyId: 2,
    name: "General account rewards",
    location: null,
    requirement: { verified: true, unrestricted: true },
    payout: null,
    repeatability: "Many repeatable and one-time sources.",
    sourceUrl: "https://wiki.guildwars2.com/wiki/Karma",
    verifiedAt: "2026-12-11",
  },
];

function normalizeOfferActivity(offer: VendorOffer): VendorOffer {
  if (/^gem store(?:\/|$)/i.test(offer.vendor)) {
    return {
      ...offer,
      requirement: { verified: true, anyOf: ["gem-store"] },
      family: "commerce-gem-store",
    };
  }
  return offer;
}

const MARKETPLACE_ITEM_RARITIES = marketplaceRaritySnapshot.rarities as Record<string, string>;

function normalizeOfferRarity(offer: VendorOffer): VendorOffer {
  const itemId = offer.reward.itemId;
  const rarity =
    offer.reward.rarity ?? (itemId ? MARKETPLACE_ITEM_RARITIES[String(itemId)] : undefined);
  return rarity ? { ...offer, reward: { ...offer.reward, rarity } } : offer;
}

export const VENDOR_OFFERS = (marketplaceSnapshot.offers as VendorOffer[]).map((offer) =>
  normalizeOfferRarity(normalizeOfferActivity(offer)),
);
export const CATALOG_META = {
  refreshedAt: marketplaceSnapshot.refreshedAt,
  sourceRows: marketplaceSnapshot.sourceRows,
  counts: marketplaceSnapshot.counts,
  rejected: marketplaceSnapshot.rejected,
  families: marketplaceSnapshot.families,
  gaps: marketplaceSnapshot.gaps,
};

export function currencyById(id: number) {
  return CURRENCIES.find((currency) => currency.id === id) ?? null;
}

export function offerById(id: string) {
  return VENDOR_OFFERS.find((offer) => offer.id === id) ?? null;
}

export function offersForReward(rewardId: string) {
  return VENDOR_OFFERS.filter((offer) => offer.reward.id === rewardId);
}

export function activityIdsForCatalog(): ActivityId[] {
  return ["open-world", "fractals", "raids", "strikes", "dungeons", "pvp", "wvw", "gem-store"];
}
