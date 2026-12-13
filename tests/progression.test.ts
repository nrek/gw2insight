import assert from "node:assert/strict";
import test from "node:test";
import { MOUNT_ROUTES, fractalProgress, unlockedMountIds } from "../lib/progression";

test("fractal tier boundaries never invent level 101", () => {
  assert.deepEqual(fractalProgress(25), {
    level: 25,
    tier: 1,
    tierLabel: "Tier 1",
    nextLevel: 26,
    nextTierAt: 26,
    stepsToNextTier: 1,
  });
  assert.equal(fractalProgress(26)?.tier, 2);
  assert.equal(fractalProgress(50)?.nextTierAt, 51);
  assert.equal(fractalProgress(51)?.tier, 3);
  assert.equal(fractalProgress(75)?.nextTierAt, 76);
  assert.equal(fractalProgress(76)?.tier, 4);
  assert.equal(fractalProgress(99)?.nextLevel, 100);
  assert.equal(fractalProgress(100)?.nextLevel, null);
  assert.equal(fractalProgress(101)?.level, 100);
  assert.equal(fractalProgress(null), null);
});

test("mount coverage includes every required permanent mount family", () => {
  assert.deepEqual(
    MOUNT_ROUTES.map((mount) => mount.id),
    [
      "raptor",
      "springer",
      "skimmer",
      "jackal",
      "griffon",
      "roller_beetle",
      "warclaw",
      "skyscale",
      "siege_turtle",
    ],
  );
  assert.deepEqual([...unlockedMountIds(["raptor", 7, "skyscale"])], ["raptor", "skyscale"]);
});
