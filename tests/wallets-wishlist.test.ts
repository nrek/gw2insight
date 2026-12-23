import { balanceAmounts, balanceKey, ITEM_BALANCES, marketplaceLink } from "../lib/item-balances";
import { offerMatchesMarketplace } from "../lib/marketplace-view";
import { wishlistCurrencyIds } from "../lib/wishlist";
import { marketplaceColumns } from "../lib/marketplace-layout";
import assert from "node:assert/strict";
import test from "node:test";
import {
  allActivities,
  evaluateActivityRequirement,
  readActivityPreferences,
  saveActivityPreferences,
} from "../lib/activities";
import { currencyLabelForAmount } from "../lib/currency-format";
import { rarityColor, rarityFrame, rarityText } from "../lib/rarity";
import { openDatabase } from "../lib/db";
import {
  CATALOG_META,
  CURRENCIES,
  EARNING_SOURCES,
  NON_COIN_CURRENCIES,
  currentMarketplace,
  VENDOR_OFFERS,
  activityIdsForCatalog,
  type VendorOffer,
} from "../lib/marketplace-catalog";
import {
  buildMarketplaceResults,
  marketplaceHeading,
  marketplacePageForResize,
  offerIsAffordable,
  type MarketplaceFilters,
} from "../lib/marketplace-view";
import { createProfile } from "../lib/profiles";
import { saveSnapshot } from "../lib/snapshots";
import { formatWalletBalance, hideEmptyWalletBalance } from "../lib/wallet-view";
import { normalizeWalletShow, walletOrder, walletRowMatches } from "../lib/wallet-filters";
import { formatAcquisitionSummary, WIKI_CURRENCY_SOURCES, wikiCurrencyFallbackFor } from "../lib/wallet-currency-sources";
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

test("GW2 rarity colors style both item names and frames", () => {
  assert.equal(rarityColor("Basic"), "#ffffff");
  assert.equal(rarityColor("Rare"), "#fcd00b");
  assert.deepEqual(rarityText("Ascended"), { color: "#fb3e8d" });
  assert.deepEqual(rarityFrame("Legendary"), { border: "1px solid #b47af0" });
  assert.equal(rarityColor("Unknown"), null);
});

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

function marketplaceFilters(overrides: Partial<MarketplaceFilters> = {}): MarketplaceFilters {
  return {
    query: "",
    currencyId: null,
    mapSlug: "",
    categories: [],
    activities: "all",
    mode: "all",
    sort: "random",
    seed: "fixture-seed",
    ...overrides,
  };
}

test("inventory rewards combine account storage and bags without touching wallet currencies", () => {
  const db = openDatabase(":memory:");
  const a = createProfile(db, { name: "Alpha" });
  const b = createProfile(db, { name: "Beta" });
  const ore = (count: number) => ({ id: 46682, count });
  const amounts = () => balanceAmounts(readWalletState(db, a.id));
  assert.equal(amounts().get(-46682), undefined);
  saveSnapshot(db, a.id, "materials", { ok: true, payload: [ore(4)] });
  assert.equal(amounts().get(-46682), 4);
  assert.equal(amounts().has(-79280), false);
  saveSnapshot(db, a.id, "bank", { ok: true, payload: [ore(2)] });
  saveSnapshot(db, a.id, "shared", { ok: true, payload: [ore(3)] });
  saveSnapshot(db, a.id, "characters", {
    ok: true, payload: [5, 6].map((count) => ({ bags: [{ inventory: [ore(count)] }] })),
  });
  const wallet = readWalletState(db, a.id);
  wallet.balances.set(46682, 99);
  assert.equal(balanceAmounts(wallet).get(-46682), 20);
  assert.equal(balanceAmounts(wallet).get(46682), 99);
  assert.equal(wallet.balances.has(-46682), false);
  assert.equal(amounts().get(-79280), 0);
  assert.equal(balanceAmounts(readWalletState(db, b.id)).has(-46682), false);
  db.close();
});

test("item balances have distinct earning routes and match exact vendor costs", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Alpha" });
  const wallet = readWalletState(db, profile.id);
  const keys = new Set(ITEM_BALANCES.map(({ currency }) => currency.id));
  assert.equal(keys.size, ITEM_BALANCES.length);
  for (const { currency, source } of ITEM_BALANCES) {
    assert.ok(!CURRENCIES.some((c) => c.name === currency.name), currency.name);
    assert.equal(source.currencyId, currency.id);
    const offer = VENDOR_OFFERS.find((o) => o.availability !== "retired" &&
      o.costs.some((cost) => balanceKey(cost) === currency.id));
    assert.ok(offer, currency.name);
    assert.ok(offerMatchesMarketplace(offer, marketplaceFilters({ currencyId: currency.id }), [], wallet));
    assert.ok(wishlistCurrencyIds([fixtureGoal(offer.id)]).has(currency.id));
  }
  assert.equal(balanceKey({ kind: "item", itemId: 19700, name: "Mithril Ore", amount: 1 }), null);
  assert.equal(marketplaceLink(-46682), "/marketplace?currency=-46682&mode=all&activities=all");
  db.close();
});

test("a tracked Crystalline Ore shortfall points to Dragon's Stand", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Ore" });
  saveCompleteHoldings(db, profile.id);
  const wallet = readWalletState(db, profile.id);
  wallet.items.set(46682, 2);
  const offer: VendorOffer = {
    ...FIXTURE_OFFERS[0],
    costs: [{ kind: "item", itemId: 46682, name: "Crystalline Ore", amount: 5 }],
  };
  const progress = wishlistProgress(fixtureGoal(), wallet, ["open-world"], [offer]);
  const task = wishlistHitTask(progress, ["open-world"]);
  assert.equal(task?.mapSlug, "dragons-stand");
  assert.match(task?.detail ?? "", /13 Crystalline Ore.*Noxious Pods/);
  db.close();
});

test("wallet balances distinguish unknown from zero and only hide known empty rows", () => {
  assert.equal(formatWalletBalance(undefined), "--");
  assert.equal(formatWalletBalance(0), "0");
  assert.equal(formatWalletBalance(1929), "1,929");
  assert.equal(hideEmptyWalletBalance(undefined, true), false);
  assert.equal(hideEmptyWalletBalance(0, true), true);
  assert.equal(hideEmptyWalletBalance(1, true), false);
  assert.equal(hideEmptyWalletBalance(0, false), false);
});

test("every public Wallet currency has a Wiki fallback without replacing detailed routes", () => {
  assert.equal(WIKI_CURRENCY_SOURCES.length, NON_COIN_CURRENCIES.length);
  for (const currency of NON_COIN_CURRENCIES) {
    const source = WIKI_CURRENCY_SOURCES.find((entry) => entry.currencyId === currency.id);
    assert.ok(source, `missing Wiki source for ${currency.name}`);
    assert.equal(source.currencyName, currency.name || `Currency ${currency.id}`);
    assert.match(source.sourceUrl, /^https:\/\/wiki\.guildwars2\.com\/wiki\//);
    assert.ok(source.summary.length > 0);
  }
  assert.equal(wikiCurrencyFallbackFor(2, EARNING_SOURCES), null);
  assert.equal(wikiCurrencyFallbackFor(25, EARNING_SOURCES)?.currencyName, "Geode");
});

test("wiki acquisition headings separate sellers from rewards", () => {
  assert.match(wikiCurrencyFallbackFor(78, [])?.summary ?? "", /^Sold by N\/A\nRewarded by •/);
  assert.equal(
    formatAcquisitionSummary("Sold by • Merchant Rewarded by • Event"),
    "Sold by • Merchant\nRewarded by • Event",
  );
  assert.equal(formatAcquisitionSummary("Rewarded by • Event"), "Rewarded by • Event");
  assert.equal(formatAcquisitionSummary("Sold by Contained in • Chest"), "Sold by N/A\nContained in • Chest");
  assert.equal(formatAcquisitionSummary("Sold by:"), "Sold by N/A");
  assert.equal(formatAcquisitionSummary("Sold by Merchant"), "Sold by Merchant");
});

test("wiki comparison notes appear below an empty seller heading", () => {
  const note = "For a full table of acquisition and the price comparison see: Faction Provisioner";
  const chest = "Contained in • Terror Toppler's Treasure (10) ( guaranteed , discontinued)";
  assert.equal(formatAcquisitionSummary("Sold by " + note + " " + chest), "Sold by N/A\n" + note + "\n" + chest);
  const comparison = "For a cost comparison, see: Coordinator Genni#Notes";
  assert.equal(formatAcquisitionSummary("Sold by " + comparison), "Sold by N/A\n" + comparison);
});

test("Gem costs use singular only for exactly one Gem", () => {
  assert.equal(currencyLabelForAmount("Gem", 1), "Gem");
  assert.equal(currencyLabelForAmount("Gem", 0), "Gems");
  assert.equal(currencyLabelForAmount("Gem", 2), "Gems");
  assert.equal(currencyLabelForAmount("Unbound Magic", 2), "Unbound Magic");
});

test("activity preferences default to all, preserve explicit empty, and restore per profile", () => {
  const db = openDatabase(":memory:");
  const first = createProfile(db, { name: "First" });
  const second = createProfile(db, { name: "Second" });
  assert.deepEqual(readActivityPreferences(db, first.id), allActivities());
  assert.deepEqual(saveActivityPreferences(db, first.id, []), []);
  assert.deepEqual(readActivityPreferences(db, first.id), []);
  assert.deepEqual(readActivityPreferences(db, second.id), allActivities());
  assert.ok(allActivities().includes("gem-store"));
  assert.ok(activityIdsForCatalog().includes("gem-store"));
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

test("marketplace groups offers by stable reward identity before facets and pagination", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Browse" });
  saveCompleteHoldings(db, profile.id);
  const wallet = readWalletState(db, profile.id);
  const results = buildMarketplaceResults(
    FIXTURE_OFFERS,
    marketplaceFilters(),
    ["open-world", "raids"],
    wallet,
  );
  assert.equal(results.filteredTotal, 2);
  assert.equal(results.rewards.find((reward) => reward.key === "fixture:reward")?.offers.length, 2);
  assert.equal(
    Object.values(results.categoryCounts).reduce((sum, count) => sum + count, 0),
    2,
  );
});

test("Gem Store is independently selectable without including WvW", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Gem Store" });
  const wallet = readWalletState(db, profile.id);
  const gemStoreOffer = VENDOR_OFFERS.find(
    (offer) => offer.availability === "verified" && /^gem store(?:\/|$)/i.test(offer.vendor),
  );
  const wvwOffer = VENDOR_OFFERS.find(
    (offer) => offer.availability === "verified" && offer.requirement.anyOf?.includes("wvw"),
  );
  assert.ok(gemStoreOffer);
  assert.ok(wvwOffer);
  assert.deepEqual(gemStoreOffer.requirement, { verified: true, anyOf: ["gem-store"] });

  const results = buildMarketplaceResults(
    [gemStoreOffer, wvwOffer],
    marketplaceFilters({ activities: "mine" }),
    ["gem-store"],
    wallet,
  );
  assert.equal(results.filteredTotal, 1);
  assert.equal(results.rewards[0]?.offer.vendor, "Gem Store");
});

test("marketplace constraints stay on the same offer and affordability requires fresh evidence", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Eligibility" });
  saveCompleteHoldings(db, profile.id);
  const wallet = readWalletState(db, profile.id);
  const mismatch = buildMarketplaceResults(
    FIXTURE_OFFERS,
    marketplaceFilters({ currencyId: 35, mapSlug: "shared-fixture-map" }),
    ["open-world", "raids"],
    wallet,
  );
  assert.equal(mismatch.filteredTotal, 0);
  assert.equal(offerIsAffordable(FIXTURE_OFFERS[0], wallet), true);
  assert.equal(offerIsAffordable(FIXTURE_OFFERS[0], { ...wallet, state: "stale" }), false);
});

test("coin and source filters apply to individual routes before grouping", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Coin" });
  saveCompleteHoldings(db, profile.id);
  const wallet = readWalletState(db, profile.id);
  wallet.balances.set(1, 100);
  const coin: VendorOffer = {
    ...FIXTURE_OFFERS[0],
    id: "coin-vendor",
    costs: [{ kind: "coin", amount: 100 }],
  };
  const mixed: VendorOffer = {
    ...coin,
    id: "mixed",
    costs: [...coin.costs, { kind: "currency", currencyId: 2, amount: 1 }],
  };
  const tp: VendorOffer = {
    ...coin,
    id: "tp-9001",
    source: "trading-post",
    location: null,
    quantity: 1,
    vendor: "Trading Post",
    costs: [{ kind: "coin", amount: 101 }],
  };
  const routes = (filters: Partial<MarketplaceFilters>) =>
    buildMarketplaceResults(
      [tp, mixed, coin],
      marketplaceFilters(filters),
      ["open-world"],
      wallet,
    ).rewards.flatMap((r) => r.offers.map((o) => o.id));
  assert.deepEqual(routes({ source: "vendor", coinOnly: true }), [coin.id]);
  assert.deepEqual(routes({ currencyId: 1 }), [coin.id, mixed.id, tp.id]);
  assert.deepEqual(routes({ source: "trading-post" }), [tp.id]);
  assert.deepEqual(routes({ source: "trading-post", mapSlug: "shared-fixture-map" }), []);
  assert.deepEqual(routes({ coinOnly: true, mode: "buy" }), [coin.id]);
  assert.equal(wishlistProgress(fixtureGoal(tp.id), wallet, [], [tp]).components[0].required, 1212);
  db.close();
});

test("published catalog contains coin vendors and searchable Trading Post sell quotes", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Listings" });
  const wallet = readWalletState(db, profile.id);
  assert.ok(
    VENDOR_OFFERS.some(
      (o) =>
        o.availability === "verified" && o.costs.length && o.costs.every((c) => c.kind === "coin"),
    ),
  );
  const MARKETPLACE_OFFERS = currentMarketplace().offers;
  const listing = MARKETPLACE_OFFERS.find(
    (o) => o.source === "trading-post" && o.reward.type === "recipe",
  )!;
  assert.ok(listing);
  const results = buildMarketplaceResults(
    MARKETPLACE_OFFERS,
    marketplaceFilters({
      query: listing.reward.name.toLowerCase(),
      source: "trading-post",
      categories: ["Recipes"],
      coinOnly: true,
    }),
    [],
    wallet,
  );
  assert.ok(results.rewards.some((r) => r.offer.id === listing.id));
  const goal = createWishlistGoal(db, profile.id, { offerId: listing.id });
  assert.equal(wishlistProgress(goal, wallet, []).offer?.id, listing.id);
  db.close();
});

test("marketplace columns respect the card width, actual gutter and route limits", () => {
  assert.equal(marketplaceColumns(190, 9), 1);
  assert.equal(marketplaceColumns(444, 12), 2);
  assert.equal(marketplaceColumns(444, 17), 1);
  assert.equal(marketplaceColumns(4200, 17), 12);
});

test("marketplace resize keeps the prior first reward in view", () => {
  assert.equal(marketplacePageForResize(2, 15, 20, 49), 1);
  assert.equal(marketplacePageForResize(3, 20, 10, 49), 5);
});

test("marketplace detail heading does not repeat identical category and type", () => {
  assert.equal(marketplaceHeading("Recipes", "recipe"), "Recipes");
  assert.equal(marketplaceHeading("Gear", "gear"), "Gear");
  assert.equal(marketplaceHeading("Crafting", "recipe"), "Crafting · recipe");
});

test("wallet Show, location, and empty filters compose without hiding unknown balances", () => {
  const rows = [
    {
      id: 1,
      balance: 4,
      personalized: true,
      wishlist: false,
      tracked: false,
      earnLocations: ["map:x"],
      spendLocations: [],
    },
    {
      id: 2,
      balance: 0,
      personalized: true,
      wishlist: true,
      tracked: true,
      earnLocations: ["map:x"],
      spendLocations: [],
    },
    {
      id: 3,
      balance: 2,
      personalized: true,
      wishlist: false,
      tracked: false,
      earnLocations: ["map:y"],
      spendLocations: ["map:x"],
    },
    {
      id: 4,
      balance: null,
      personalized: true,
      wishlist: false,
      tracked: false,
      earnLocations: ["map:x"],
      spendLocations: [],
    },
  ];
  const select = (show: string[], locationMode: "earn" | "spend" | "either", hideEmpty: boolean) =>
    rows
      .filter((row) =>
        walletRowMatches(row, {
          show: normalizeWalletShow(show, "personalized"),
          locations: ["map:x"],
          locationMode,
          hideEmpty,
        }),
      )
      .map((row) => row.id);

  assert.deepEqual(select(["held", "wishlist"], "earn", false), [1, 2]);
  assert.deepEqual(select(["held", "wishlist"], "earn", true), [1]);
  assert.deepEqual(select(["held", "wishlist"], "either", false), [1, 2, 3]);
  assert.deepEqual(select(["full"], "earn", true), [1, 4]);
  assert.deepEqual(normalizeWalletShow(["full", "held"], "personalized"), ["full"]);
});

test("published catalog contains the complete public currencies and production-scale offers", () => {
  assert.ok(CURRENCIES.length >= 50);
  assert.equal(NON_COIN_CURRENCIES.length, CURRENCIES.length - 1);
  assert.ok(CURRENCIES.some((currency) => currency.id === 1 && currency.name === "Coin"));
  assert.ok(CURRENCIES.some((currency) => currency.id === 32 && currency.name === "Unbound Magic"));
  assert.ok(
    CURRENCIES.some((currency) => currency.id === 45 && currency.name === "Volatile Magic"),
  );
  assert.ok(VENDOR_OFFERS.length >= 1_000);
  assert.equal(new Set(VENDOR_OFFERS.map((offer) => offer.id)).size, VENDOR_OFFERS.length);
  assert.equal(CATALOG_META.counts.offers, VENDOR_OFFERS.length);
  assert.ok(CATALOG_META.counts.activeOffers >= 1_000);
  assert.ok(CATALOG_META.counts.vendors >= 100);
  assert.ok(CATALOG_META.counts.rewards >= 100);
  assert.ok(CATALOG_META.counts.resolvedCostItems > 0);
  assert.ok(VENDOR_OFFERS.some((offer) => offer.costs.some((cost) => cost.kind === "item")));
  for (const currencyId of [2, 32, 45]) {
    assert.ok(
      VENDOR_OFFERS.some((offer) =>
        offer.costs.some((cost) => cost.kind === "currency" && cost.currencyId === currencyId),
      ),
    );
  }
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

test("wishlist creation is idempotent for an existing active reward", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "Idempotent" });
  const first = createWishlistGoal(db, profile.id, {
    offerId: "trophy-shipment-volatile-magic",
    tracked: true,
  });
  const second = createWishlistGoal(db, profile.id, {
    offerId: "trophy-shipment-volatile-magic",
    tracked: true,
  });
  assert.equal(second.id, first.id);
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

test("all wallet sorts keep held currencies ahead of zero and unknown balances", () => {
  const balances = new Map([
    [2, 50],
    [3, 10],
    [4, 0],
  ]);
  const rows = ["Amber", "Karma", "Gem", "Ancient token", "Spirit Shard"].map((name, id) => ({
    name,
    id,
  }));
  balances.set(1, 100);
  const order = (sort: Parameters<typeof walletOrder>[1]) =>
    [...rows].sort(walletOrder(balances, sort)).map((x) => x.id);
  assert.deepEqual(order("amount"), [1, 2, 3, 0, 4]);
  assert.deepEqual(order("name"), [3, 2, 1, 0, 4]);
  assert.deepEqual(order("relevance"), [2, 1, 3, 4, 0]);
});
