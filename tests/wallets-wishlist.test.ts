import assert from "node:assert/strict";
import test from "node:test";
import {
  allActivities,
  evaluateActivityRequirement,
  readActivityPreferences,
  saveActivityPreferences,
} from "../lib/activities";
import { openDatabase } from "../lib/db";
import { EARNING_SOURCES, VENDOR_OFFERS, type VendorOffer } from "../lib/marketplace-catalog";
import { createProfile } from "../lib/profiles";
import { saveSnapshot } from "../lib/snapshots";
import {
  createWishlistGoal,
  listWishlistGoals,
  readWalletState,
  updateWishlistGoal,
  wishlistHitTask,
  wishlistProgress,
  type WishlistGoal,
} from "../lib/wishlist";

const FIXTURE_OFFERS: VendorOffer[] = [
  {
    id: "fixture-open-world-bundle",
    reward: { id: "fixture:reward", name: "Test Reward", type: "item", itemId: 9001 },
    quantity: 5,
    vendor: "Fixture Vendor",
    location: {
      region: "Fixture Region",
      map: "Shared Fixture Map",
      mapSlug: "shared-fixture-map",
      area: "Fixture Area",
    },
    costs: [
      { kind: "currency", currencyId: 2, amount: 100 },
      { kind: "item", itemId: 77302, name: "Legendary Insight", amount: 2 },
    ],
    requirement: { verified: true, allOf: ["open-world"] },
    availability: "verified",
    sourceUrl: "https://example.invalid/test-fixture",
    verifiedAt: "2026-12-11",
  },
  {
    id: "fixture-raid-alternative",
    reward: { id: "fixture:reward", name: "Test Reward", type: "item", itemId: 9001 },
    quantity: 1,
    vendor: "Fixture Raid Vendor",
    location: {
      region: "Fixture Region",
      map: "Shared Fixture Map",
      mapSlug: "shared-fixture-map",
      area: "Fixture Area",
    },
    costs: [{ kind: "currency", currencyId: 2, amount: 50 }],
    requirement: { verified: true, allOf: ["raids"] },
    availability: "verified",
    sourceUrl: "https://example.invalid/test-fixture",
    verifiedAt: "2026-12-11",
  },
  {
    id: "fixture-unverified",
    reward: { id: "fixture:unknown", name: "Unknown Test Reward", type: "service" },
    quantity: 1,
    vendor: "Fixture Vendor",
    location: null,
    costs: [{ kind: "currency", currencyId: 35, amount: 1 }],
    requirement: { verified: false },
    availability: "check-in-game",
    sourceUrl: "https://example.invalid/test-fixture",
    verifiedAt: "2026-12-11",
  },
];

function fixtureGoal(offerId = FIXTURE_OFFERS[0].id): WishlistGoal {
  return {
    id: "fixture-goal",
    profileId: "fixture-profile",
    rewardId: "fixture:reward",
    offerId,
    desiredQuantity: 12,
    tracked: true,
    acquired: false,
    createdAt: "2026-12-11T00:00:00.000Z",
    updatedAt: "2026-12-11T00:00:00.000Z",
  };
}

function saveCompleteHoldings(db: ReturnType<typeof openDatabase>, profileId: string) {
  const at = new Date().toISOString();
  saveSnapshot(db, profileId, "wallet", { ok: true, payload: [{ id: 2, value: 200 }] }, at);
  saveSnapshot(db, profileId, "bank", { ok: true, payload: [{ id: 77302, count: 4 }] }, at);
  saveSnapshot(db, profileId, "materials", { ok: true, payload: [] }, at);
  saveSnapshot(db, profileId, "shared", { ok: true, payload: [] }, at);
  saveSnapshot(db, profileId, "characters", { ok: true, payload: [] }, at);
}

test("activity preferences default to all, preserve explicit empty, and restore per profile", () => {
  const db = openDatabase(":memory:");
  const first = createProfile(db, { name: "First" });
  const second = createProfile(db, { name: "Second" });
  assert.deepEqual(readActivityPreferences(db, first.id), allActivities());
  assert.deepEqual(saveActivityPreferences(db, first.id, []), []);
  assert.deepEqual(readActivityPreferences(db, first.id), []);
  assert.deepEqual(readActivityPreferences(db, second.id), allActivities());
});

test("relevance separates any routes, mandatory combinations, unrestricted, and unknown", () => {
  assert.equal(
    evaluateActivityRequirement({ verified: true, anyOf: ["open-world", "fractals"] }, ["fractals"])
      .state,
    "match",
  );
  assert.equal(
    evaluateActivityRequirement({ verified: true, allOf: ["open-world", "raids"] }, ["open-world"])
      .state,
    "excluded",
  );
  assert.equal(
    evaluateActivityRequirement({ verified: true, unrestricted: true }, []).state,
    "unrestricted",
  );
  const unknown = evaluateActivityRequirement({ verified: false }, ["open-world"], "all");
  assert.equal(unknown.state, "unverified");
  assert.equal(unknown.included, true);
});

test("catalog has source-backed split locations and mixed prices; edge cases stay in fixtures", () => {
  const volatileMaps = new Set(
    EARNING_SOURCES.filter((source) => source.currencyId === 45).map(
      (source) => source.location?.map,
    ),
  );
  assert.ok(volatileMaps.size >= 2);
  const trophy = VENDOR_OFFERS.find((offer) => offer.id === "trophy-shipment-volatile-magic")!;
  assert.ok(trophy.costs.some((cost) => cost.kind === "coin"));
  assert.ok(trophy.costs.some((cost) => cost.kind === "currency"));
  assert.notDeepEqual(FIXTURE_OFFERS[0].requirement, FIXTURE_OFFERS[1].requirement);
  assert.equal(FIXTURE_OFFERS[0].location?.map, FIXTURE_OFFERS[1].location?.map);
  assert.ok(FIXTURE_OFFERS.some((offer) => !offer.requirement.verified));
});

test("wishlist rounds bundles, uses stored items, and keeps every component shortfall", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Wish" });
  saveCompleteHoldings(db, profile.id);
  const holdings = readWalletState(db, profile.id);
  const progress = wishlistProgress(fixtureGoal(), holdings, ["open-world"], FIXTURE_OFFERS);
  assert.equal(progress.purchases, 3);
  assert.deepEqual(
    progress.components.map((component) => [
      component.required,
      component.held,
      component.stillNeeded,
    ]),
    [
      [300, 200, 100],
      [6, 4, 2],
    ],
  );
  assert.equal(progress.affordable, false);
  assert.equal(progress.alternatives[0].id, "fixture-raid-alternative");
});

test("wishlist CRUD updates a goal in place", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "CRUD" });
  const goal = createWishlistGoal(db, profile.id, {
    offerId: "trophy-shipment-volatile-magic",
    desiredQuantity: 1,
    tracked: true,
  });
  const updated = updateWishlistGoal(db, profile.id, goal.id, { desiredQuantity: 3 });
  assert.equal(updated.id, goal.id);
  assert.equal(updated.desiredQuantity, 3);
  assert.equal(listWishlistGoals(db, profile.id).length, 1);
});

test("tracked goal pauses for excluded activities and advances when the full bundle is held", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Tasks" });
  saveCompleteHoldings(db, profile.id);
  const holdings = readWalletState(db, profile.id);
  const excluded = wishlistProgress(
    fixtureGoal("fixture-raid-alternative"),
    holdings,
    ["open-world"],
    FIXTURE_OFFERS,
  );
  assert.equal(wishlistHitTask(excluded, ["open-world"])?.state, "paused");

  holdings.balances.set(2, 300);
  holdings.items.set(77302, 6);
  const ready = wishlistProgress(fixtureGoal(), holdings, ["open-world"], FIXTURE_OFFERS);
  assert.equal(wishlistHitTask(ready, ["open-world"])?.state, "vendor");
});
