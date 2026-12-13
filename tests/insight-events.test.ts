import assert from "node:assert/strict";
import test from "node:test";
import {
  bossCompletion,
  catalogGaps,
  EVENT_CATALOG,
  eventMaps,
  formatCountdown,
  nextWindow,
  timelineMarkers,
  upcomingBosses,
} from "../lib/insight/events";
import { FORGE_CATALOG, forgeOutputLabel, matchForge } from "../lib/insight/forge";
import { masteryGameMode, scoreMastery } from "../lib/insight/mastery";
import { openDatabase } from "../lib/db";
import { createProfile } from "../lib/profiles";
import { saveSnapshot } from "../lib/snapshots";

test("map completion does not hide an unfinished Hidden Garden", () => {
  const rows = scoreMastery({
    progress: [{ id: 367, done: false, current: 0, max: 1 }],
    progressKnown: true,
    mapComplete: { 367: true },
    filters: { hideComplete: true },
  });
  const garden = rows.find((row) => row.achievementId === 367);
  assert.ok(garden);
  assert.equal(garden.status, "eligible");
  assert.equal(garden.points, 1);
  assert.equal(garden.masteryPointId, 211);
});

test("a missing achievement record is unknown, not complete", () => {
  const rows = scoreMastery({ progress: null, progressKnown: false });
  assert.equal(
    rows.every((row) => row.status === "unknown"),
    true,
  );
  assert.equal(
    rows.some((row) => row.name === "Hidden Garden"),
    true,
  );
});

test("Tequatl mastery links to the scheduled boss", () => {
  const rows = scoreMastery({ progress: [], progressKnown: true });
  const tequatl = rows.find((row) => row.achievementId === 910);
  assert.equal(tequatl?.linkedBossId, "tequatl_the_sunless");
  assert.equal(tequatl?.region, "Tyria");
});

test("mastery activities expose an honest PvE game mode", () => {
  assert.equal(masteryGameMode("puzzle"), "PvE Open World");
  assert.equal(masteryGameMode("boss"), "PvE Open World");
  assert.equal(masteryGameMode("fractal"), "PvE Instance");
  assert.equal(masteryGameMode("dungeon"), "PvE Instance");
  assert.equal(masteryGameMode("story"), "PvE Story");
  assert.equal(masteryGameMode("other"), "PvE General");
});

test("forge ready, almost, refine, and a misleading substitute", () => {
  const ready = matchForge(
    FORGE_CATALOG,
    new Map([
      [19675, 77],
      [19721, 250],
      [19672, 1],
      [19673, 1],
    ]),
  );
  assert.equal(ready.find((row) => row.recipe.id === "gift-of-fortune")?.state, "ready");

  const almost = matchForge(
    FORGE_CATALOG,
    new Map([
      [19675, 77],
      [19721, 250],
      [19672, 1],
    ]),
  );
  assert.equal(almost.find((row) => row.recipe.id === "gift-of-fortune")?.state, "almost");

  const refine = matchForge(
    FORGE_CATALOG,
    new Map([
      [19675, 77],
      [19721, 250],
      [19672, 1],
      [24295, 250],
      [24283, 250],
      [24300, 250],
      [24277, 250],
    ]),
  );
  const fortune = refine.find((row) => row.recipe.id === "gift-of-fortune");
  assert.equal(fortune?.state, "refine");
  assert.equal(fortune?.chain?.recipe.id, "gift-of-magic");

  const misleading = matchForge(
    FORGE_CATALOG,
    new Map([
      [24295, 250],
      [24283, 250],
      [24299, 250],
      [24277, 250],
    ]),
  );
  assert.notEqual(misleading.find((row) => row.recipe.id === "gift-of-magic")?.state, "ready");
  assert.equal(
    forgeOutputLabel({ ...FORGE_CATALOG[0], random: true, outputName: null }),
    "Random result. A specific output is not promised.",
  );
});

test("short clover count is not a ready forge", () => {
  const rows = matchForge(
    FORGE_CATALOG,
    new Map([
      [19675, 76],
      [19721, 250],
      [19672, 1],
      [19673, 1],
    ]),
  );
  assert.notEqual(rows.find((row) => row.recipe.id === "gift-of-fortune")?.state, "ready");
});

test("event windows roll into the next UTC day and convert timezone", () => {
  const afterLast = nextWindow(
    [0, 180, 420, 690, 960, 1140],
    new Date("2026-12-07T19:30:00.000Z"),
    "America/Los_Angeles",
  );
  assert.equal(afterLast.startsAt, "2026-12-08T00:00:00.000Z");
  assert.match(afterLast.localLabel ?? "", /Dec 7/);
  assert.match(afterLast.localLabel ?? "", /16:00/);
  const quiet = nextWindow(null, new Date("2026-12-07T00:00:00.000Z"), "UTC");
  assert.equal(quiet.phase, "unscheduled");
  assert.equal(quiet.localLabel, null);
  assert.ok(catalogGaps().includes("drakkar"));
  assert.ok(catalogGaps().includes("mists_and_monsters_titans"));
  assert.equal(catalogGaps().includes("the_shatterer"), false);
  assert.equal(catalogGaps().includes("tequatl_the_sunless"), false);
});

test("the next 4 hours lists one start per boss and counts down", () => {
  const now = new Date("2026-12-07T21:00:00.000Z");
  const rows = upcomingBosses(EVENT_CATALOG, now);
  const shadow = rows.filter((row) => row.boss.id === "shadow_behemoth");
  assert.equal(shadow.length, 1);
  assert.equal(shadow[0]?.startsAt, "2026-12-07T21:45:00.000Z");
  assert.equal(formatCountdown(shadow[0].startsAt, now), "45m 0s");
  assert.equal(formatCountdown("2026-12-07T22:11:39.000Z", now), "1h 11m 39s");
  const later = upcomingBosses(EVENT_CATALOG, new Date("2026-12-07T19:01:00.000Z"));
  assert.equal(
    later.some((row) => row.boss.id === "tequatl_the_sunless"),
    false,
  );
  const ordered = rows.map((row) => row.startsAt);
  assert.deepEqual(ordered, [...ordered].sort());
});

test("the boss timer rolls forward immediately after the scheduled instant", () => {
  const starts = [0, 180, 420];
  const before = new Date("2026-12-08T02:59:59.600Z");
  assert.equal(formatCountdown(nextWindow(starts, before).startsAt!, before), "1s");
  const exact = new Date("2026-12-08T03:00:00.000Z");
  assert.equal(nextWindow(starts, exact).phase, "at-window");
  const after = new Date("2026-12-08T03:00:00.001Z");
  assert.equal(nextWindow(starts, after).startsAt, "2026-12-08T07:00:00.000Z");
  assert.equal(
    nextWindow([0], new Date("2026-12-08T23:59:59Z")).startsAt,
    "2026-12-09T00:00:00.000Z",
  );
});

test("timeline markers cover exactly the two-hour window and roll past UTC midnight", () => {
  const now = new Date("2026-12-07T21:00:00.000Z");
  const markers = timelineMarkers(EVENT_CATALOG, now);
  assert.ok(markers.every((marker) => marker.msUntil >= 0 && marker.msUntil <= 2 * 60 * 60 * 1000));
  assert.deepEqual(
    markers.map((marker) => marker.msUntil),
    [...markers.map((marker) => marker.msUntil)].sort((a, b) => a - b),
  );
  // Shadow Behemoth runs every two hours at :45; from 21:00 only 21:45 is inside.
  assert.equal(markers.filter((marker) => marker.id === "shadow_behemoth").length, 1);
  // At the exact boundary both ends of a two-hour cadence are included (21:15 and 23:15).
  const boundary = timelineMarkers(EVENT_CATALOG, new Date("2026-12-07T21:15:00.000Z"));
  assert.equal(boundary.filter((marker) => marker.id === "great_jungle_wurm").length, 2);
  // 22:20 is a Gendarran Fields anomaly start, tagged as a world event with its map.
  const anomaly = markers.find((marker) => marker.id === "ley_line_anomaly_gendarran_fields");
  assert.equal(anomaly?.kind, "event");
  assert.equal(anomaly?.map, "Gendarran Fields");
  assert.equal(anomaly?.startsAt, "2026-12-07T22:20:00.000Z");

  // Just before midnight the window must include next-day starts.
  const late = timelineMarkers(EVENT_CATALOG, new Date("2026-12-07T23:30:00.000Z"));
  assert.ok(late.some((marker) => marker.startsAt === "2026-12-08T00:00:00.000Z"));

  // Filtering the catalog by map narrows the markers the same way the page does.
  const sparkfly = timelineMarkers(
    EVENT_CATALOG.filter((entry) => entry.map === "Sparkfly Fen"),
    new Date("2026-12-07T15:30:00.000Z"),
  );
  assert.ok(sparkfly.every((marker) => marker.map === "Sparkfly Fen"));
  assert.ok(eventMaps().includes("Timberline Falls"));
  assert.ok(eventMaps().includes("Sparkfly Fen"));
});

test("world boss completion treats a failed or malformed payload as unavailable", () => {
  assert.equal(
    bossCompletion({
      payload: ["tequatl_the_sunless"],
      error: null,
      bossId: "tequatl_the_sunless",
    }),
    "done",
  );
  assert.equal(bossCompletion({ payload: [], error: null, bossId: "tequatl_the_sunless" }), "open");
  assert.equal(
    bossCompletion({ payload: null, error: "Missing permission.", bossId: "tequatl_the_sunless" }),
    "unavailable",
  );
  assert.equal(
    bossCompletion({ payload: { killed: true }, error: null, bossId: "tequatl_the_sunless" }),
    "unavailable",
  );
});

test("an older snapshot does not replace a newer success", () => {
  const db = openDatabase(":memory:");
  const profile = createProfile(db, { name: "beta" });
  saveSnapshot(
    db,
    profile.id,
    "worldbosses",
    { ok: true, payload: ["shadow_behemoth"] },
    "2026-12-07T02:00:00.000Z",
  );
  saveSnapshot(
    db,
    profile.id,
    "worldbosses",
    { ok: true, payload: [] },
    "2026-12-07T01:00:00.000Z",
  );
  saveSnapshot(
    db,
    profile.id,
    "worldbosses",
    { ok: false, error: "ArenaNet returned 503." },
    "2026-12-07T03:00:00.000Z",
  );
  const row = db
    .prepare(
      "SELECT payload, error, succeeded_at FROM account_snapshots WHERE profile_id = ? AND resource = 'worldbosses'",
    )
    .get(profile.id) as { payload: string; error: string | null; succeeded_at: string };
  assert.equal(row.payload, JSON.stringify(["shadow_behemoth"]));
  assert.equal(row.succeeded_at, "2026-12-07T02:00:00.000Z");
  assert.equal(row.error, "ArenaNet returned 503.");
  db.close();
});
