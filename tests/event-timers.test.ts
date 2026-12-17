import assert from "node:assert/strict";
import test from "node:test";
import {
  currentWorldEvents,
  TIMER_DEFAULT_REGION,
  timerRegions,
  timerRows,
} from "../lib/insight/event-timers";

// A fixed UTC midnight anchor keeps expectations exact (2026-12-09T00:00:00Z).
const MIDNIGHT = Date.UTC(2026, 11, 9);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

test("regions come from the dataset with Core Tyria renamed and the template dropped", () => {
  const regions = timerRegions();
  assert.equal(regions[0], TIMER_DEFAULT_REGION);
  assert.ok(regions.includes("Heart of Thorns"));
  assert.ok(regions.includes("Secrets of the Obscure"));
  assert.ok(!regions.includes("Core Tyria"));
  assert.ok(!regions.includes(""));
});

test("Central Tyria day starts half past even UTC hours after the partial night", () => {
  const rows = timerRows(TIMER_DEFAULT_REGION, MIDNIGHT, MIDNIGHT + 2 * HOUR);
  const dayNight = rows.find((row) => row.id === "core-dn");
  assert.ok(dayNight);
  const [night, dawn, day] = dayNight.slices;
  assert.deepEqual(
    [night.name, night.start, night.end],
    ["Night", MIDNIGHT, MIDNIGHT + 25 * MINUTE],
  );
  assert.deepEqual([dawn.name, dawn.end], ["Dawn", MIDNIGHT + 30 * MINUTE]);
  assert.deepEqual(
    [day.name, day.start, day.end],
    ["Day", MIDNIGHT + 30 * MINUTE, MIDNIGHT + 100 * MINUTE],
  );
});

test("Dry Top alternates Crash Site and Sandstorm on the hour with no gaps", () => {
  const rows = timerRows("Living World Season 2", MIDNIGHT, MIDNIGHT + 2 * HOUR);
  const dryTop = rows.find((row) => row.id === "lws2-dt");
  assert.ok(dryTop);
  assert.deepEqual(
    dryTop.slices.map((slice) => [
      slice.name,
      (slice.start - MIDNIGHT) / MINUTE,
      (slice.end - MIDNIGHT) / MINUTE,
    ]),
    [
      ["Crash Site", 0, 40],
      ["Sandstorm", 40, 60],
      ["Crash Site", 60, 100],
      ["Sandstorm", 100, 120],
    ],
  );
});

test("every row tiles its UTC day contiguously inside the window", () => {
  for (const region of timerRegions()) {
    for (const row of timerRows(region, MIDNIGHT, MIDNIGHT + 24 * HOUR)) {
      let cursor = MIDNIGHT;
      for (const slice of row.slices) {
        assert.ok(slice.start >= cursor, `${row.id}: ${slice.name} overlaps the slice before it`);
        assert.ok(slice.end > slice.start, `${row.id}: ${slice.name} has no duration`);
        cursor = slice.end;
      }
      assert.ok(cursor <= MIDNIGHT + 24 * HOUR, `${row.id} runs past the requested window`);
    }
  }
});

test("a window crossing midnight stitches both days and merges a seam of the same phase", () => {
  const start = MIDNIGHT + 23 * HOUR;
  const rows = timerRows(TIMER_DEFAULT_REGION, start, start + 2 * HOUR);
  const dayNight = rows.find((row) => row.id === "core-dn");
  assert.ok(dayNight);
  // Night runs 23:45–00:25 across the midnight seam: one merged slice, not two.
  const night = dayNight.slices.find(
    (slice) => slice.name === "Night" && slice.start === MIDNIGHT + 23 * HOUR + 45 * MINUTE,
  );
  assert.ok(night);
  assert.equal(night.end, MIDNIGHT + 24 * HOUR + 25 * MINUTE);
  // Slices outside the window never appear.
  for (const row of rows) {
    for (const slice of row.slices) {
      assert.ok(
        slice.end > start && slice.start < start + 2 * HOUR,
        `${row.id}: ${slice.name} is outside the window`,
      );
    }
  }
});

test("bosses keep their wiki links and unnamed gap segments are omitted", () => {
  const rows = timerRows(TIMER_DEFAULT_REGION, MIDNIGHT, MIDNIGHT + 2 * HOUR);
  const bosses = rows.find((row) => row.id === "core-wb");
  assert.ok(bosses);
  assert.ok(bosses.slices.length > 0);
  for (const slice of bosses.slices) {
    assert.notEqual(slice.name, "");
    assert.ok(slice.link, `${slice.name} should carry a wiki link`);
  }
  // Hard world bosses spawn on an irregular daily clock with unnamed gaps between windows.
  const hard = rows.find((row) => row.id === "core-hwb");
  assert.ok(hard);
  const total = hard.slices.reduce((sum, slice) => sum + slice.end - slice.start, 0);
  assert.ok(total < 2 * HOUR, "hard boss row should have gaps between spawn windows");
  for (const slice of hard.slices) assert.notEqual(slice.name, "");
});

test("World shows concurrent bosses and current phases, excluding seasonal and passive timers", () => {
  const active = currentWorldEvents(MIDNIGHT);
  assert.deepEqual(
    active
      .filter((e) => e.boss)
      .map((e) => e.title)
      .sort(),
    ["Admiral Taidha Covington", "Tequatl the Sunless"],
  );
  assert.ok(active[0]?.boss);
  assert.ok(active.some((e) => !e.boss && e.region === "Heart of Thorns"));
  assert.ok(
    active.every(
      (e) =>
        e.start <= MIDNIGHT &&
        e.end > MIDNIGHT &&
        !e.id.startsWith("festival-") &&
        !e.id.endsWith("-dn") &&
        e.title !== "Reset",
    ),
  );
  const next = currentWorldEvents(MIDNIGHT + 15 * MINUTE);
  assert.ok(!next.some((e) => e.title === "Admiral Taidha Covington"));
  assert.ok(next.some((e) => e.title === "Svanir Shaman Chief" && e.chatLink));
  assert.ok(next.some((e) => e.title === "Tequatl the Sunless"));
  assert.ok(
    currentWorldEvents(MIDNIGHT + 20 * MINUTE).some(
      (e) => e.title === "Ley-Line Anomaly" && e.location === "Timberline Falls",
    ),
  );
});
