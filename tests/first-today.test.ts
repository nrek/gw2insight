import assert from "node:assert/strict";
import test from "node:test";
import {
  preparationStep,
  firstTodayObservation,
  firstTodaySnapshotState,
} from "../lib/first-today";
import type { SnapshotRow, SnapshotResource } from "../lib/snapshots";

test("first sync gates Today until a character is chosen and the sync finishes", () => {
  assert.equal(preparationStep(false, 0, null, false), "reading");
  assert.equal(preparationStep(true, 0, null, false), "checking");
  assert.equal(preparationStep(true, 0, null, true), "limited");
  assert.equal(preparationStep(true, 1, null, false), "building");
  assert.equal(preparationStep(true, 1, null, true), "ready");
  assert.equal(preparationStep(true, 12, null, true), "pick");
  assert.equal(preparationStep(true, 2, "River", false), "building");
  assert.equal(preparationStep(true, 2, "River", true), "ready");
});

function row(
  resource: SnapshotResource,
  input: Partial<Omit<SnapshotRow, "resource">> = {},
): SnapshotRow {
  return {
    resource,
    payload: input.payload ?? null,
    checkedAt: input.checkedAt ?? "2026-12-12T00:00:00.000Z",
    succeededAt: input.succeededAt ?? null,
    error: input.error ?? null,
  };
}

test("first Today waits for every core domain to settle, not every optional domain", () => {
  const partial = firstTodaySnapshotState(
    [row("account"), row("characters"), row("vault_daily")],
    true,
  );
  assert.equal(partial.needsPreparation, true);

  const settled = firstTodaySnapshotState(
    [
      row("account", { payload: { name: "Example" }, succeededAt: "2026-12-12T00:00:00.000Z" }),
      row("characters", { payload: [], succeededAt: "2026-12-12T00:00:00.000Z" }),
      row("vault_daily", { error: "Missing permission." }),
      row("vault_weekly", { error: "Missing permission." }),
    ],
    true,
  );
  assert.equal(settled.needsPreparation, false);
  assert.equal(settled.coreSettled, true);
  assert.equal(settled.supportedCoreDomains, 2);
  assert.equal(settled.failureCategory, "missing-permission");
});

test("no key never creates an indefinite preparation screen", () => {
  const state = firstTodaySnapshotState([], false);
  assert.equal(state.needsPreparation, false);
  assert.equal(state.coreSettled, false);
});

test("first-edition observations contain bounded safe rollout facts", () => {
  const state = firstTodaySnapshotState(
    [
      row("account", { payload: {}, succeededAt: "2026-12-12T00:00:00.000Z" }),
      row("characters", { payload: [], succeededAt: "2026-12-12T00:00:00.000Z" }),
      row("vault_daily", { error: "ArenaNet rate limit." }),
      row("vault_weekly", { error: "ArenaNet rate limit." }),
    ],
    true,
  );
  const observation = firstTodayObservation(
    state,
    2,
    "2026-12-12T00:00:00.000Z",
    Date.parse("2026-12-12T00:00:03.500Z"),
  );
  assert.deepEqual(observation, {
    durationMs: 3500,
    failureCategory: "rate-limited",
    supportedCoreDomains: 2,
    totalCoreDomains: 4,
    qualifiedCards: 2,
  });
  assert.equal(
    firstTodayObservation(
      state,
      2,
      "2026-12-11T00:00:00.000Z",
      Date.parse("2026-12-12T00:00:03.500Z"),
    ),
    null,
  );
});
