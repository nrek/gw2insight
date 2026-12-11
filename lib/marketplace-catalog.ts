import type { ActivityId, ActivityRequirement } from "@/lib/activities";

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
  type: "item" | "service" | "unlock";
  itemId?: number;
};

export type VendorOffer = {
  id: string;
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
};

export const CURRENCIES: CurrencyDefinition[] = [
  {
    id: 2,
    name: "Karma",
    description: "Account-wide currency earned across Tyria.",
    icon: null,
  },
  {
    id: 15,
    name: "Badge of Honor",
    description: "Account-wide WvW currency.",
    icon: null,
  },
  {
    id: 35,
    name: "Unbound Magic",
    description: "Account-wide currency associated with Living World Season 3.",
    icon: null,
  },
  {
    id: 45,
    name: "Volatile Magic",
    description: "Account-wide currency associated with Living World Season 4.",
    icon: null,
  },
];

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

export const VENDOR_OFFERS: VendorOffer[] = [
  {
    id: "trophy-shipment-volatile-magic",
    reward: { id: "service:trophy-shipment", name: "Trophy Shipment", type: "service" },
    quantity: 1,
    vendor: "Traveling Elonian Trader",
    location: {
      region: "Crystal Desert",
      map: "Dragonfall",
      mapSlug: "dragonfall",
      area: "Base Camp",
      release: "Living World Season 4",
    },
    costs: [
      { kind: "currency", currencyId: 45, amount: 250 },
      { kind: "coin", amount: 10000 },
    ],
    requirement: OPEN_WORLD,
    unlockRequirement: "Requires access to Living World Season 4 content and the vendor.",
    availability: "verified",
    sourceUrl: "https://wiki.guildwars2.com/wiki/Trophy_Shipment",
    verifiedAt: "2026-12-11",
  },
];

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
  return ["open-world", "fractals", "raids", "strikes", "dungeons", "pvp", "wvw"];
}
