import assert from "node:assert/strict";
import test from "node:test";
import { inferToday, type TodayCandidate } from "../lib/today-inference";

const NOW = new Date("2026-12-12T12:00:00.000Z");

function candidate(id: string, overrides: Partial<TodayCandidate> = {}): TodayCandidate {
  return {
    goalId: `goal:${id}`,
    actionId: `action:${id}`,
    kind: "within-reach",
    source: "fixture",
    title: `Goal ${id}`,
    action: `Do ${id}`,
    scope: "account",
    destination: { href: `/goals/${id}`, label: "Open" },
    activity: { verified: true, unrestricted: true },
    eligibility: "eligible",
    progress: { completed: 1, total: 2 },
    remaining: { effort: 1, unit: "step", gates: 0, resourceCostKnown: true },
    evidence: [
      { id: "progress", label: "Progress", state: "verified", detail: "Progress is current" },
    ],
    confidence: "high",
    intent: {
      active: false,
      tracked: false,
      pinned: false,
      workStarted: true,
      valuableOwned: false,
      directGoalConnection: false,
    },
    nextActionVerified: true,
    ...overrides,
  };
}

test("View all preserves the ranking and eligibility of suggestions below the edition limit", () => {
  const items = Array.from({ length: 9 }, (_, i) => candidate(String(i)));
  items.push(candidate("completed", { eligibility: "completed" }));
  const options = { now: NOW, selectedActivities: [] };
  const all = inferToday(items, { ...options, includeAllWithinReach: true });
  assert.equal(all.length, 9);
  assert.deepEqual(all.slice(0, 6), inferToday(items, options));
});
test("a generic one-step achievement is excluded without material relevance", () => {
  const generic = candidate("generic", {
    progress: { completed: 0, total: 1 },
    intent: {
      active: false,
      tracked: false,
      pinned: false,
      workStarted: false,
      valuableOwned: false,
      directGoalConnection: false,
    },
  });
  assert.deepEqual(inferToday([generic], { selectedActivities: ["open-world"], now: NOW }), []);
});

test("zero achievement progress qualifies when it directly advances a mastery goal", () => {
  const mastery = candidate("mastery", {
    progress: { completed: 0, total: 8 },
    intent: {
      active: false,
      tracked: true,
      pinned: false,
      workStarted: false,
      valuableOwned: false,
      directGoalConnection: true,
    },
  });
  const [item] = inferToday([mastery], { selectedActivities: ["open-world"], now: NOW });
  assert.equal(item?.goalId, "goal:mastery");
  assert.equal(item?.explanation, "Progress is current.");
});

test("pin status and repeated instructions do not appear as reasons", () => {
  const pin = candidate("pin", {
    evidence: [
      {
        id: "pin-state",
        label: "Pin",
        state: "verified",
        detail: "This action is pinned by the player",
      },
      { id: "step", label: "Next", state: "verified", detail: "Do pin" },
    ],
  });
  const [item] = inferToday([pin], { selectedActivities: [], now: NOW });
  assert.equal(item?.explanation, "");
});

test("a nearly resolved long collection outranks a short gated goal", () => {
  const collection = candidate("collection", {
    progress: { completed: 18, total: 20 },
    remaining: { effort: 2, unit: "materials", gates: 0, resourceCostKnown: true },
    intent: {
      active: false,
      tracked: true,
      pinned: false,
      workStarted: true,
      valuableOwned: true,
      directGoalConnection: true,
    },
  });
  const gated = candidate("gated", {
    eligibility: "blocked",
    blocker: { verified: true, resolution: "Wait for the weekly gate" },
    progress: { completed: 0, total: 2 },
    remaining: { effort: 2, unit: "steps", gates: 1, resourceCostKnown: true },
  });
  assert.deepEqual(
    inferToday([gated, collection], { selectedActivities: ["open-world"], now: NOW }).map(
      (item) => item.goalId,
    ),
    ["goal:collection", "goal:gated"],
  );
});

test("activity preferences remove excluded mode tasks", () => {
  const openWorld = candidate("open", {
    activity: { verified: true, anyOf: ["open-world"] },
  });
  const fractal = candidate("fractal", {
    activity: { verified: true, anyOf: ["fractals"] },
  });
  const wvw = candidate("wvw", { activity: { verified: true, anyOf: ["wvw"] } });
  const pvp = candidate("pvp", { activity: { verified: true, anyOf: ["pvp"] } });
  assert.deepEqual(
    inferToday([wvw, openWorld, pvp, fractal], {
      selectedActivities: ["open-world", "fractals"],
      now: NOW,
    }).map((item) => item.goalId),
    ["goal:fractal", "goal:open"],
  );
});

test("the edition publishes exactly four, fewer when only three qualify, and deduplicates actions", () => {
  const four = ["a", "b", "c", "d"].map((id) => candidate(id));
  assert.equal(inferToday(four, { selectedActivities: ["open-world"], now: NOW }).length, 4);
  assert.equal(
    inferToday(four.slice(0, 3), { selectedActivities: ["open-world"], now: NOW }).length,
    3,
  );
  const duplicate = candidate("duplicate", {
    actionId: four[0]!.actionId,
    intent: { ...four[0]!.intent, active: true },
  });
  const edition = inferToday([...four, duplicate], {
    selectedActivities: ["open-world"],
    now: NOW,
  });
  assert.equal(edition.length, 4);
  assert.equal(edition.filter((item) => item.actionId === four[0]!.actionId).length, 1);
  assert.equal(edition[0]?.goalId, "goal:duplicate");
});

test("explanations are deterministic and include known uncertainty", () => {
  const uncertain = candidate("uncertain", {
    evidence: [
      { id: "z", label: "Run count", state: "unknown", detail: "Repeatable payout is unknown" },
      { id: "a", label: "Progress", state: "verified", detail: "Nine materials are owned" },
      { id: "m", label: "Price", state: "stale", detail: "Last quote is stale" },
    ],
    confidence: "medium",
  });
  const first = inferToday([uncertain], { selectedActivities: ["open-world"], now: NOW })[0];
  const second = inferToday([uncertain], { selectedActivities: ["open-world"], now: NOW })[0];
  assert.equal(first?.explanation, second?.explanation);
  assert.equal(first?.uncertainty, second?.uncertainty);
  assert.match(first?.explanation ?? "", /Nine materials are owned/);
  assert.match(first?.uncertainty ?? "", /Last quote is stale/);
  assert.match(first?.uncertainty ?? "", /Repeatable payout is unknown/);
});
