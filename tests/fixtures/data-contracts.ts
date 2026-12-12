import type { VendorOffer } from "../../lib/marketplace-catalog";

export const PHASE_02_NOW = Date.parse("2026-12-12T00:00:00.000Z");

export const PHASE_02_OFFERS: VendorOffer[] = [
  {
    id: "phase-02-open-world",
    reward: { id: "fixture:phase-02", name: "Phase 02 Reward", type: "item", itemId: 9001 },
    quantity: 5,
    vendor: "Open-world Vendor",
    location: { region: "Maguuma", map: "Verdant Brink", mapSlug: "verdant-brink", area: "Canopy" },
    costs: [
      { kind: "coin", amount: 100 },
      { kind: "currency", currencyId: 2, amount: 50 },
      { kind: "item", itemId: 77302, name: "Legendary Insight", amount: 2 },
    ],
    requirement: { verified: true, anyOf: ["open-world"] },
    availability: "verified",
    sourceUrl: "https://example.invalid/phase-02",
    verifiedAt: "2026-12-12",
  },
  {
    id: "phase-02-raid-alternative",
    reward: { id: "fixture:phase-02", name: "Phase 02 Reward", type: "item", itemId: 9001 },
    quantity: 1,
    vendor: "Raid Vendor",
    location: { region: "Maguuma", map: "Verdant Brink", mapSlug: "verdant-brink", area: "Canopy" },
    costs: [{ kind: "currency", currencyId: 2, amount: 10 }],
    requirement: { verified: true, allOf: ["raids"] },
    availability: "verified",
    sourceUrl: "https://example.invalid/phase-02",
    verifiedAt: "2026-12-12",
  },
  {
    id: "phase-02-unknown-gate",
    reward: { id: "fixture:unknown-gate", name: "Unknown Gate", type: "unlock" },
    quantity: 1,
    vendor: "Unverified Vendor",
    location: null,
    costs: [{ kind: "currency", currencyId: 2, amount: 1 }],
    requirement: { verified: false },
    unlockRequirement: "Story position is not exposed by the supported API.",
    availability: "check-in-game",
    sourceUrl: "https://example.invalid/phase-02",
    verifiedAt: "2026-12-12",
  },
];
