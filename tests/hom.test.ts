import assert from "node:assert/strict";
import test from "node:test";
import { buildHallFocus, hallCategories, ORIGINAL_HALL_IDS } from "../lib/hom";

import { buildGuide, hallSnapshot } from "../lib/hall-guide";
import { refreshHallCatalog } from "../lib/hom-store";
import { openDatabase } from "../lib/db";

const categories = hallCategories([
  { id: 11, name: "Hall of Monuments", achievements: ORIGINAL_HALL_IDS },
  { id: 99, name: "General", achievements: [1] },
]);

test("a near level 80 character outranks a large miniature gap", () => {
  const focus = buildHallFocus({
    characterName: "Enwrek",
    level: 79,
    categories,
    progress: ORIGINAL_HALL_IDS.map((id) => ({
      id,
      done: id === 111,
      current: null,
      max: null,
      bits: null,
    })),
    armory: [{ id: 1, count: 1 }],
    itemTypes: new Map([[1, "Weapon"]]),
    miniCount: 10,
    names: new Map(),
  });
  assert.equal(focus.originalDone, 1);
  assert.equal(focus.originalTotal, 11);
  assert.equal(focus.shortWins.find((row) => row.id === "level-80")?.remaining, 1);
  assert.equal(
    focus.shortWins.find((row) => row.id === "legendary-weapon"),
    undefined,
  );
  assert.equal(focus.shortWins.find((row) => row.id === "legendary-armor")?.remaining, 1);
  assert.equal(focus.shortWins.find((row) => row.id === "legendary-weapons-3")?.remaining, 2);
  assert.ok((focus.shortWins.find((row) => row.id === "miniatures")?.remaining ?? 0) > 2);
  assert.ok(focus.unknown.some((row) => row.id === "vistas"));
  assert.match(focus.note, /original eleven/);
});

test("a published Hall achievement replaces the preview row", () => {
  const focus = buildHallFocus({
    characterName: "Enwrek",
    level: 80,
    categories: hallCategories([
      {
        id: 400,
        name: "Hall of Monuments",
        achievements: [...ORIGINAL_HALL_IDS, 9001],
      },
    ]),
    progress: [{ id: 9001, done: false, current: 2, max: 3, bits: null }],
    armory: [],
    itemTypes: new Map(),
    miniCount: 0,
    names: new Map([[9001, "Legendary Weapon Triple Threat"]]),
  });
  assert.equal(focus.newerTotal, 1);
  assert.equal(
    focus.shortWins.find((row) => row.title === "Legendary Weapon Triple Threat")?.remaining,
    1,
  );
  assert.equal(
    focus.shortWins.filter((row) => row.title === "Legendary Weapon Triple Threat").length,
    1,
  );
});

test("an unclassified armory item does not count as zero armor", () => {
  const focus = buildHallFocus({
    characterName: "Enwrek",
    level: 80,
    categories,
    progress: [],
    armory: [{ id: 5, count: 1 }],
    itemTypes: new Map(),
    miniCount: 400,
    names: new Map(),
  });
  assert.equal(focus.unknown.find((row) => row.id === "legendary-armor")?.status, "unknown");
  assert.equal(
    focus.shortWins.find((row) => row.id === "miniatures"),
    undefined,
  );
});

test("the live Hall group includes generic category names, excluding unrelated achievements", () => {
  assert.deepEqual(
    hallCategories([...hallSnapshot, { id: 1, name: "General", achievements: [1] }]),
    hallSnapshot,
  );
  assert.deepEqual(
    hallCategories([{ id: 499, name: "Fundamentals", achievements: [{ id: 9923 }] }])[0]
      .achievements,
    [9923],
  );
  const guide = buildGuide([], new Map(), new Map());
  assert.deepEqual(
    guide.tracks.map((t) => t.rows.length),
    [53, 24, 25],
  );
  assert.equal(guide.mastery, null);
  assert.equal(guide.tracks[0].current, null);
  assert.equal(guide.legacy.length, 11);
});

test("underlying progress stays distinct from claim records and mastery", () => {
  const row = (id: number, done: boolean, current: number, max: number) => ({
    id,
    done,
    current,
    max,
    bits: null,
  });
  const records = [
    row(9961, true, 1, 1),
    row(10076, false, 14, 35),
    row(9588, true, 2, 2),
    row(9646, true, 2, 2),
  ];
  const guide = buildGuide(hallSnapshot, new Map(records.map((r) => [r.id, r])), new Map());
  const track = guide.tracks[0];
  assert.equal(track.current, 14);
  assert.equal(track.rows[0].key, 9923);
  assert.equal(track.rows[0].status, "Check reward");
  assert.match(track.rows[0].href, /#achievement9961$/);
  assert.equal(track.rows.find((r) => r.key === 9646)?.status, "Complete");
});

test("Hall sync refreshes membership without waiting for category IDs to change", async () => {
  const db = openDatabase(":memory:");
  let calls = 0;
  const groups = structuredClone(hallSnapshot);
  const fetchCatalog = async (_key: string, path: string) => {
    calls++;
    return {
      ok: true as const,
      data: path.includes("/groups/")
        ? { categories: groups.map((g) => g.id) }
        : path.includes("/categories?")
          ? groups
          : [],
    };
  };
  try {
    await refreshHallCatalog(db, "", fetchCatalog, 0);
    const initial = calls;
    await refreshHallCatalog(db, "", fetchCatalog, 100);
    assert.equal(calls, initial);
    groups[0].achievements.push(123456);
    await refreshHallCatalog(db, "", fetchCatalog, 86400001);
    assert.match(
      String(db.prepare("SELECT categories FROM hom_catalog WHERE id=1").get()?.categories),
      /123456/,
    );
  } finally {
    db.close();
  }
});
