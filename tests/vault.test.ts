import { vaultSteps, reconcileMarks, syncGrace } from "../lib/guide";
import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase } from "../lib/db";
import type { Gw2Result } from "../lib/gw2";
import { createProfile, getProfile } from "../lib/profiles";
import { readSnapshots, saveSnapshot } from "../lib/snapshots";
import { syncProfile } from "../lib/sync";
import {
  completedCount,
  currentPeriodStart,
  formatResetIn,
  incompleteObjectives,
  nextVaultReset,
  vaultSnapshotCurrent,
} from "../lib/vault";

const daily = {
  objectives: [
    {
      id: 1,
      title: "Log In",
      track: "PvE",
      acclaim: 5,
      progress_current: 1,
      progress_complete: 1,
      claimed: true,
    },
    {
      id: 2,
      title: "Catch 5 Fish",
      track: "PvE",
      acclaim: 10,
      progress_current: 2,
      progress_complete: 5,
      claimed: false,
    },
    {
      id: 3,
      title: "Win a PvP match",
      track: "PvP",
      acclaim: 10,
      progress_current: 1,
      progress_complete: 1,
      claimed: false,
    },
  ],
};

test("guide keeps stale reports, drops credited IDs and reopens fresh contradictions", () => {
  const marks = { a: 100, b: 200 };
  assert.deepEqual(reconcileMarks(["b"], marks, 150), { b: 200 });
  assert.deepEqual(reconcileMarks(["a", "b"], marks, 100 + syncGrace), { b: 200 });
  assert.deepEqual(reconcileMarks(["a", "b"], marks, 0), marks);
});

test("vault guide stops at the chest, separates claims and resets objective IDs", () => {
  const rows = incompleteObjectives(daily)!;
  const objectives = [...rows, { ...rows[0], id: 4, progressCurrent: 4 }];
  const today = vaultSteps("daily", new Date("2026-12-06"), 3, objectives);
  assert.equal(today.length, 2);
  assert.match(today[0].title, /Claim/);
  assert.match(today[1].detail, /1 remaining/);
  assert.notEqual(today[1].id, vaultSteps("daily", new Date("2026-12-07"), 3, objectives)[1].id);
});

test("claimed vault objectives are left off and a finished one is ready to claim", () => {
  const rows = incompleteObjectives(daily);
  assert.ok(rows);
  assert.deepEqual(
    rows.map((row) => row.title),
    ["Catch 5 Fish", "Win a PvP match"],
  );
  assert.equal(rows[0].ready, false);
  assert.equal(rows[1].ready, true);
  assert.equal(incompleteObjectives({}), null);
  assert.deepEqual(incompleteObjectives({ objectives: [] }), []);
});

test("daily completes at 4 and weekly at 6, with the wiki reset clock", () => {
  assert.equal(completedCount({ ...daily, meta_progress_current: 4 }), 4);
  assert.equal(completedCount({ objectives: daily.objectives }), 2);
  const sunday = new Date("2026-12-06T08:08:00.000Z");
  assert.equal(nextVaultReset("daily", sunday).toISOString(), "2026-12-07T00:00:00.000Z");
  assert.equal(nextVaultReset("weekly", sunday).toISOString(), "2026-12-07T07:30:00.000Z");
  const mondayAfter = new Date("2026-12-07T08:00:00.000Z");
  assert.equal(nextVaultReset("weekly", mondayAfter).toISOString(), "2026-12-14T07:30:00.000Z");
  assert.equal(formatResetIn("daily", new Date("2026-12-06T18:00:00.000Z")), "6 hours, 0 minutes");
});

test("vault reset labels count down the last seconds and roll to the next period", () => {
  assert.equal(formatResetIn("daily", new Date("2026-12-07T23:59:58.900Z")), "2 seconds");
  assert.equal(formatResetIn("daily", new Date("2026-12-07T23:59:59.900Z")), "1 second");
  assert.equal(
    formatResetIn("daily", new Date("2026-12-08T00:00:00Z")),
    "1 day, 0 hours, 0 minutes",
  );
  assert.equal(formatResetIn("weekly", new Date("2026-12-07T07:29:59.900Z")), "1 second");
  assert.equal(
    formatResetIn("weekly", new Date("2026-12-07T07:30:00Z")),
    "7 days, 0 hours, 0 minutes",
  );
});

test("a vault snapshot from the previous period is cleared on read", () => {
  const sunday = new Date("2026-12-06T18:00:00.000Z");
  const monday = new Date("2026-12-07T08:00:00.000Z");
  assert.equal(currentPeriodStart("daily", sunday).toISOString(), "2026-12-06T00:00:00.000Z");
  assert.equal(currentPeriodStart("daily", monday).toISOString(), "2026-12-07T00:00:00.000Z");
  assert.equal(currentPeriodStart("weekly", sunday).toISOString(), "2026-11-30T07:30:00.000Z");
  assert.equal(
    currentPeriodStart("weekly", new Date("2026-12-07T07:00:00.000Z")).toISOString(),
    "2026-11-30T07:30:00.000Z",
  );
  assert.equal(currentPeriodStart("weekly", monday).toISOString(), "2026-12-07T07:30:00.000Z");
  assert.equal(vaultSnapshotCurrent("daily", "2026-12-06T18:00:00.000Z", sunday), true);
  assert.equal(vaultSnapshotCurrent("daily", "2026-12-06T18:00:00.000Z", monday), false);
  assert.equal(vaultSnapshotCurrent("weekly", "2026-12-06T18:00:00.000Z", monday), false);
  assert.equal(vaultSnapshotCurrent("weekly", "2026-12-07T08:03:00.000Z", monday), true);

  const db = openDatabase(":memory:");
  const beta = createProfile(db, {
    name: "beta",
    apiKey: "test-key",
    permissions: ["account", "progression"],
  });
  saveSnapshot(
    db,
    beta.id,
    "vault_daily",
    { ok: true, payload: daily },
    "2026-12-06T18:00:00.000Z",
  );
  saveSnapshot(
    db,
    beta.id,
    "vault_weekly",
    { ok: true, payload: { objectives: [] } },
    "2026-12-06T18:00:00.000Z",
  );
  const rolled = readSnapshots(db, beta.id, monday);
  assert.equal(rolled.find((row) => row.resource === "vault_daily")?.payload, null);
  assert.equal(rolled.find((row) => row.resource === "vault_weekly")?.payload, null);
  const sameDay = openDatabase(":memory:");
  const still = createProfile(sameDay, {
    name: "beta",
    apiKey: "test-key",
    permissions: ["account", "progression"],
  });
  saveSnapshot(
    sameDay,
    still.id,
    "vault_daily",
    { ok: true, payload: daily },
    "2026-12-06T18:00:00.000Z",
  );
  assert.equal(
    incompleteObjectives(
      readSnapshots(sameDay, still.id, sunday).find((row) => row.resource === "vault_daily")
        ?.payload,
    )?.length,
    2,
  );
  db.close();
  sameDay.close();
});

test("vault sync stores dailies and weeklies and skips a key without progression", async () => {
  const db = openDatabase(":memory:");
  const beta = createProfile(db, {
    name: "beta",
    apiKey: "test-key",
    permissions: ["account", "characters", "inventories", "progression"],
  });
  const alpha = createProfile(db, {
    name: "Alpha",
    apiKey: "test-key",
    permissions: ["account", "characters", "inventories"],
  });
  const calls: string[] = [];
  const fetchGw2 = async (_apiKey: string, path: string): Promise<Gw2Result> => {
    calls.push(path);
    if (path === "/v2/account") return { ok: true, data: { name: "Tester.1234" } };
    if (path.startsWith("/v2/characters")) return { ok: true, data: [] };
    if (
      path === "/v2/account/bank" ||
      path === "/v2/account/materials" ||
      path === "/v2/account/inventory"
    ) {
      return { ok: true, data: [] };
    }
    if (path === "/v2/account/wizardsvault/daily") return { ok: true, data: daily };
    if (path === "/v2/account/wizardsvault/weekly") return { ok: true, data: { objectives: [] } };
    return { ok: false, status: 404, message: "ArenaNet returned 404." };
  };

  const betaProfile = getProfile(db, beta.id);
  assert.ok(betaProfile);
  await syncProfile(db, betaProfile, fetchGw2);
  const stored = readSnapshots(db, beta.id).find((row) => row.resource === "vault_daily");
  assert.equal(stored?.error, null);
  assert.equal(incompleteObjectives(stored?.payload)?.length, 2);
  const weekly = readSnapshots(db, beta.id).find((row) => row.resource === "vault_weekly");
  assert.deepEqual(incompleteObjectives(weekly?.payload), []);

  calls.length = 0;
  const alphaProfile = getProfile(db, alpha.id);
  assert.ok(alphaProfile);
  await syncProfile(db, alphaProfile, fetchGw2);
  const blocked = readSnapshots(db, alpha.id).find((row) => row.resource === "vault_daily");
  assert.equal(blocked?.payload, null);
  assert.equal(blocked?.error, "Missing permission.");
  assert.equal(
    calls.some((path) => path.includes("wizardsvault")),
    false,
  );
  db.close();
});
