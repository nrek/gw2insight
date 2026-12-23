import { ITEM_BALANCES } from "./item-balances";
import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import type { ActivityId, ActivityRequirement } from "@/lib/activities";
import currencySnapshot from "@/lib/generated/currencies.json";
import marketplaceSnapshot from "@/lib/generated/marketplace.json";
import coinSnapshot from "@/lib/generated/marketplace-coin.json";
import tradingSnapshot from "@/lib/generated/marketplace-tp.json";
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
  source?: "vendor" | "trading-post";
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
export const ALL_BALANCES = [...CURRENCIES, ...ITEM_BALANCES.map((row) => row.currency)];
export const BALANCE_CATALOG = ALL_BALANCES.filter((entry) => entry.id !== 1);

const OPEN_WORLD: ActivityRequirement = { verified: true, anyOf: ["open-world"] };

export const EARNING_SOURCES: EarningSource[] = [
  ...ITEM_BALANCES.map((row) => row.source),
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

export const VENDOR_OFFERS = [
  ...(marketplaceSnapshot.offers as VendorOffer[]),
  ...(coinSnapshot.offers as VendorOffer[]),
].map((offer) => normalizeOfferRarity(normalizeOfferActivity(offer)));

type Listing = [number, string, CatalogReward["type"], string | null, string | null, number];
function buildSnapshot(rows: Listing[], refreshedAt: string) {
  const tradingOffers = rows.map(([itemId, name, type, icon, rarity, amount]): VendorOffer => ({
    id: "tp-" + itemId,
    source: "trading-post",
    reward: {
      id: "item:" + itemId,
      itemId,
      name,
      type: /^recipe:/i.test(name) ? "recipe" : type,
      icon: icon ?? undefined,
      rarity: rarity ?? undefined,
    },
    vendor: "Trading Post",
    quantity: 1,
    location: null,
    costs: [{ kind: "coin", amount }],
    requirement: { verified: true, unrestricted: true },
    availability: "verified",
    verifiedAt: refreshedAt,
    sourceUrl: "https://api.guildwars2.com/v2/commerce/prices/" + itemId,
  }));

  const offers = [...VENDOR_OFFERS, ...tradingOffers];
  const rewardCount = new Set(
    offers.filter((o) => o.availability !== "retired").map((o) => o.reward.id),
  ).size;
  return { offers, rewardCount, refreshedAt };
}

let snapshot = buildSnapshot(tradingSnapshot.rows as Listing[], tradingSnapshot.refreshedAt);
let nextCheck = 0;

// The hosted worker atomically replaces the public snapshot in shared storage.
// Local installs and failed refreshes keep the last complete catalog.
export function currentMarketplace() {
  const directory = process.env.GW2INSIGHT_USERDATA_DIR;
  if (!directory || Date.now() < nextCheck) return snapshot;
  nextCheck = Date.now() + 60_000;
  try {
    const file = resolve(directory, "..", "marketplace-tp.json");
    const info = statSync(file, { throwIfNoEntry: false });
    if (!info || info.mtimeMs <= Date.parse(snapshot.refreshedAt) || info.mtimeMs === checkedMtime)
      return snapshot;
    const data = JSON.parse(readFileSync(file, "utf8"));
    if (Date.parse(data.refreshedAt) > Date.parse(snapshot.refreshedAt)) {
      if (
        !Array.isArray(data.rows) ||
        data.rows.length < 1000 ||
        !data.rows.every(
          (row: unknown) =>
            Array.isArray(row) &&
            Number.isSafeInteger(row[0]) &&
            typeof row[1] === "string" &&
            Number.isSafeInteger(row[5]) &&
            row[5] > 0,
        )
      )
        throw Error("Invalid snapshot");
      snapshot = buildSnapshot(data.rows, data.refreshedAt);
    }
    checkedMtime = info.mtimeMs;
  } catch {
    console.warn("Marketplace refresh unavailable. Keeping previous snapshot.");
  }
  return snapshot;
}
let checkedMtime = 0;
const retiredOffers = VENDOR_OFFERS.filter((o) => o.availability === "retired").length;
export const CATALOG_META = {
  refreshedAt: marketplaceSnapshot.refreshedAt,
  sourceRows: marketplaceSnapshot.sourceRows,
  counts: {
    ...marketplaceSnapshot.counts,
    offers: VENDOR_OFFERS.length,
    retiredOffers,
    activeOffers: VENDOR_OFFERS.length - retiredOffers,
    vendors: new Set(VENDOR_OFFERS.map((o) => o.vendor)).size,
    rewards: new Set(VENDOR_OFFERS.map((o) => o.reward.id)).size,
  },
  rejected: marketplaceSnapshot.rejected,
  families: marketplaceSnapshot.families,
  gaps: marketplaceSnapshot.gaps,
};

export function currencyById(id: number) {
  return ALL_BALANCES.find((currency) => currency.id === id) ?? null;
}

export function offerById(id: string) {
  return currentMarketplace().offers.find((offer) => offer.id === id) ?? null;
}

export function offersForReward(rewardId: string) {
  return currentMarketplace().offers.filter((offer) => offer.reward.id === rewardId);
}

export function activityIdsForCatalog(): ActivityId[] {
  return ["open-world", "fractals", "raids", "strikes", "dungeons", "pvp", "wvw", "gem-store"];
}
