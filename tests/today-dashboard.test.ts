import { todayStories, pursuitAction } from "../lib/today-stories";
import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase } from "../lib/db";
import { createProfile } from "../lib/profiles";
import { todayCandidates } from "../lib/today-candidates";
import {
  composeTodaySections,
  dismissTodaySuggestion,
  groupTodayMapTasks,
  readTodayDismissals,
} from "../lib/today-dashboard";
import type { TodayItem } from "../lib/today-inference";

function item(actionId: string, kind: TodayItem["kind"], tracked = false): TodayItem {
  return {
    goalId: `goal:${actionId}`,
    actionId,
    kind,
    source: "fixture",
    title: actionId,
    action: "Do the next thing",
    scope: "account",
    destination: { href: "/explore", label: "Open" },
    activity: { verified: true, unrestricted: true },
    eligibility: "eligible",
    remaining: { effort: 1, unit: "step", gates: 0, resourceCostKnown: true },
    evidence: [
      { id: "proof", label: "Proof", state: "verified", detail: "Current account evidence" },
    ],
    confidence: "high",
    intent: {
      active: false,
      tracked,
      pinned: false,
      workStarted: false,
      valuableOwned: false,
      directGoalConnection: tracked,
    },
    nextActionVerified: true,
    rankScore: 100,
    explanation: "Current account evidence.",
    uncertainty: null,
    conflictsWith: [],
  };
}

test("Today sections use the dashboard order and omit empty sections", () => {
  const sections = composeTodaySections([
    item("coming", "timely"),
    item("next", "tracked", true),
    item("trip", "while-there", true),
  ]);
  assert.deepEqual(
    sections.map((section) => section.title),
    ["Your Next Moves", "While You’re There", "Coming Up"],
  );
  assert.deepEqual(
    sections.flatMap((section) => section.items.map((entry) => entry.actionId)),
    ["next", "trip", "coming"],
  );
});

test("dismissals hide suggestions but never remove tracked goals", () => {
  const dismissed = new Set(["explore-action:suggestion", "explore-action:tracked"]);
  const sections = composeTodaySections(
    [
      item("explore-action:suggestion", "within-reach"),
      item("explore-action:tracked", "tracked", true),
    ],
    dismissed,
  );
  assert.deepEqual(
    sections.flatMap((section) => section.items.map((entry) => entry.actionId)),
    ["explore-action:tracked"],
  );
});

test("dismissals stay isolated to their profile", () => {
  const db = openDatabase(":memory:");
  const alpha = createProfile(db, { name: "Alpha" });
  const beta = createProfile(db, { name: "Beta" });
  dismissTodaySuggestion(db, alpha.id, "explore-action:vault:daily");
  assert.deepEqual([...readTodayDismissals(db, alpha.id)], ["explore-action:vault:daily"]);
  assert.deepEqual([...readTodayDismissals(db, beta.id)], []);
  assert.throws(() => dismissTodaySuggestion(db, alpha.id, "goal-step:tracked"));
  db.close();
});

test("map wishlist work carries a stable map-planning destination", () => {
  const [candidate] = todayCandidates({
    goals: [],
    pinned: [],
    recommendations: [],
    now: new Date("2026-12-12T12:00:00.000Z"),
    wishlist: [
      {
        goalId: "wishlist-1",
        title: "Test reward",
        state: "earn",
        detail: "Earn currency in Dragonfall.",
        href: "/wishlist#goal-wishlist-1",
        map: "Dragonfall",
        mapSlug: "dragonfall",
      },
    ],
  });
  assert.equal(candidate?.kind, "while-there");
  assert.equal(candidate?.destination.map, "Dragonfall");
  assert.equal(candidate?.destination.mapSlug, "dragonfall");
});

test("map tasks group into one stable trip while preserving ranked order", () => {
  const first = item("map:first", "while-there", true);
  first.destination = {
    href: "/wishlist#first",
    label: "Open",
    map: "Dragonfall",
    mapSlug: "dragonfall",
  };
  const second = item("map:second", "while-there", true);
  second.destination = {
    href: "/wishlist#second",
    label: "Open",
    map: "Dragonfall",
    mapSlug: "dragonfall",
  };
  const [group] = groupTodayMapTasks([first, second]);
  assert.equal(group?.mapSlug, "dragonfall");
  assert.deepEqual(
    group?.items.map((entry) => entry.actionId),
    ["map:first", "map:second"],
  );
});

test("Today retains pursuit order and deduplicates only within a goal scope", () => {
  const goal = { id: "a", profileId: "one", characterName: null, isActive: true };
  const actor = { ...goal, characterName: "Enwrek" };
  const other = { ...goal, profileId: "two" };
  const stale = { ...goal, id: "b", pauseReason: "Refresh crafting data" };
  assert.deepEqual(
    todayStories([
      stale,
      goal,
      { ...goal },
      actor,
      other,
      { ...goal, id: "c", pauseReason: "Paused" },
      { ...goal, id: "d", isActive: false },
    ]),
    [stale, goal, actor, other],
  );
  assert.deepEqual(todayStories([]), []);
});
test("a stale pursuit returns to its guide after successful verification", () => {
  const state = { connected: true, permission: false, simulated: false, stale: true };
  assert.equal(pursuitAction(state), "refresh");
  assert.equal(pursuitAction({ ...state, stale: false }), "guide");
  assert.equal(pursuitAction({ ...state, connected: false }), "connect");
  assert.equal(pursuitAction({ ...state, permission: true }), "connect");
  assert.equal(pursuitAction({ ...state, simulated: true }), "guide");
});
