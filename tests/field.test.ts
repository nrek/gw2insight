import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { routeScene, activityScene, manifest, stepPercent } from "../lib/field";
test("Field scenes follow stable destinations and prefer specific activities", () => {
  assert.equal(routeScene("/characters"), "party");
  assert.equal(routeScene("/marketplace"), "market");
  assert.equal(routeScene("/characters/Example"), undefined);
  assert.equal(routeScene("/progression", "#fractal-catalog"), "fractals");
  assert.equal(routeScene("/progression", "#collections"), "treasure");
  assert.equal(routeScene("/progression", "#mounts"), "mount");
  assert.equal(activityScene("achievement-festival"), "festival");
  assert.equal(activityScene("event-svanir"), "totem");
  assert.equal(activityScene("collection-puzzle"), "waterfall");
  assert.equal(activityScene("unknown"), undefined);
});
test("Step progress is bounded and requires a known total", () => {
  assert.equal(stepPercent(0, 8), 0);
  assert.equal(stepPercent(1, 2), 50);
  assert.equal(stepPercent(1, 0), null);
  assert.equal(stepPercent(15, 14), 100);
});
test("Every scene and relative theme resource ships in field-v1", () => {
  const base = new URL("../public/field-v1/", import.meta.url);
  for (const entry of Object.values(manifest)) {
    assert.ok(existsSync(new URL(entry.file, base)), entry.file);
    if ("small" in entry) {
      assert.ok(existsSync(new URL(entry.small, base)));
      assert.ok([768, 1774].includes(entry.size[0]));
    }
  }
  for (const [, url] of readFileSync(new URL("theme.css", base), "utf8").matchAll(
    /url\(["']?([^"')]+)["']?\)/g,
  ))
    assert.ok(existsSync(new URL(url, base)), url);
});
