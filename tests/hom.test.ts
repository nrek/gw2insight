import assert from "node:assert/strict";
import test from "node:test";
import { buildHallFocus, hallCategories, ORIGINAL_HALL_IDS } from "../lib/hom";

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
