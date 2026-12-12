import assert from "node:assert/strict";
import test from "node:test";
import {
  ACCOUNT_DOMAIN_SUPPORT,
  CHARACTER_DOMAIN_SUPPORT,
  PUBLIC_CATALOG_SUPPORT,
  describeDomainSnapshot,
  evaluateOffer,
  type MapId,
  type RegionId,
} from "../lib/data-contracts";
import { PHASE_02_NOW, PHASE_02_OFFERS } from "./fixtures/data-contracts";

const walletSupport = ACCOUNT_DOMAIN_SUPPORT.find((domain) => domain.resource === "wallet")!;

test("capability matrix reports the supported endpoint, permissions, coverage, and known gaps", () => {
  assert.equal(walletSupport.endpoint, "/v2/account/wallet");
  assert.deepEqual(walletSupport.permissions, ["wallet"]);
  assert.equal(walletSupport.coverage, "full");
  assert.ok(
    ACCOUNT_DOMAIN_SUPPORT.find((domain) => domain.resource === "characters")?.knownGaps.length,
  );
  assert.equal(
    CHARACTER_DOMAIN_SUPPORT.find((domain) => domain.domain === "disciplines")?.implemented,
    true,
  );
  assert.equal(
    CHARACTER_DOMAIN_SUPPORT.find((domain) => domain.domain === "equipment")?.implemented,
    false,
  );
  assert.equal(
    PUBLIC_CATALOG_SUPPORT.find((domain) => domain.domain === "market-prices")?.source,
    "trading-post",
  );
});

test("catalog IDs keep geography separate from expansion or season labels", () => {
  const location: { mapId: MapId; regionId: RegionId; release: string } = {
    mapId: 1052 as MapId,
    regionId: "maguuma" as RegionId,
    release: "Heart of Thorns",
  };
  assert.equal(location.mapId, 1052);
  assert.equal(location.regionId, "maguuma");
  assert.equal(location.release, "Heart of Thorns");
});

test("snapshot evidence distinguishes confirmed, stale, missing scope, partial, and failed unknown", () => {
  const freshRow = {
    resource: "wallet" as const,
    payload: [],
    checkedAt: "2026-12-11T23:55:00.000Z",
    succeededAt: "2026-12-11T23:55:00.000Z",
    error: null,
  };
  assert.equal(
    describeDomainSnapshot(walletSupport, freshRow, ["wallet"], PHASE_02_NOW).state,
    "confirmed",
  );
  assert.equal(
    describeDomainSnapshot(
      walletSupport,
      { ...freshRow, succeededAt: "2026-12-11T22:00:00.000Z" },
      ["wallet"],
      PHASE_02_NOW,
    ).state,
    "stale",
  );
  assert.equal(
    describeDomainSnapshot(walletSupport, undefined, ["account"], PHASE_02_NOW).state,
    "missing-permission",
  );
  assert.equal(
    describeDomainSnapshot(
      walletSupport,
      { ...freshRow, error: "ArenaNet unavailable." },
      ["wallet"],
      PHASE_02_NOW,
    ).state,
    "partial",
  );
  assert.equal(describeDomainSnapshot(walletSupport, undefined, [], PHASE_02_NOW).state, "unknown");
});

test("shared evaluator keeps holdings, affordability, activity, unlock, and availability distinct", () => {
  const evidence = evaluateOffer(
    PHASE_02_OFFERS[0],
    {
      balances: new Map([
        [1, 100],
        [2, 50],
      ]),
      items: new Map([[77302, 2]]),
      itemsComplete: true,
      state: "fresh",
    },
    ["open-world"],
  );
  assert.equal(evidence.holdings, "sufficient");
  assert.equal(evidence.affordability, "affordable");
  assert.equal(evidence.activity.state, "match");
  assert.equal(evidence.unlockEligibility, "eligible");
  assert.equal(evidence.availability, "available");
  assert.equal(evidence.eligible, true);
});

test("stale evidence and unknown prerequisites never establish eligibility", () => {
  const stale = evaluateOffer(
    PHASE_02_OFFERS[0],
    {
      balances: new Map([
        [1, 100],
        [2, 50],
      ]),
      items: new Map([[77302, 2]]),
      itemsComplete: true,
      state: "stale",
    },
    ["open-world"],
  );
  assert.equal(stale.holdings, "stale");
  assert.equal(stale.affordability, "unknown");
  assert.equal(stale.eligible, false);

  const gated = evaluateOffer(
    PHASE_02_OFFERS[2],
    { balances: new Map([[2, 99]]), items: new Map(), itemsComplete: true, state: "fresh" },
    ["open-world"],
  );
  assert.equal(gated.unlockEligibility, "unknown");
  assert.equal(gated.availability, "unknown");
  assert.equal(gated.eligible, false);
});

test("alternate routes stay independent even when spending locations overlap", () => {
  const openWorld = evaluateOffer(
    PHASE_02_OFFERS[0],
    { balances: new Map(), items: new Map(), itemsComplete: true, state: "fresh" },
    ["open-world"],
  );
  const raid = evaluateOffer(
    PHASE_02_OFFERS[1],
    { balances: new Map(), items: new Map(), itemsComplete: true, state: "fresh" },
    ["open-world"],
  );
  assert.equal(PHASE_02_OFFERS[0].location?.map, PHASE_02_OFFERS[1].location?.map);
  assert.equal(openWorld.activity.state, "match");
  assert.equal(raid.activity.state, "excluded");
});
