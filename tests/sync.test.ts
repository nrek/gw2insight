import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase } from "../lib/db";
import type { Gw2Result } from "../lib/gw2";
import { summarizeHoldings } from "../lib/holdings";
import { createProfile, getProfile, setProfileApiKey } from "../lib/profiles";
import { readSnapshots, saveSnapshot } from "../lib/snapshots";
import { readSyncProgress, syncProfile } from "../lib/sync";

const character = {
  name: "Example",
  profession: "Guardian",
  race: "Human",
  level: 80,
  equipment: [{ id: 999, slot: "Helm" }],
  bags: [{ id: 1, inventory: [{ id: 10, count: 2 }, null] }],
};

test("bag counts ignore equipped gear", () => {
  const rows = summarizeHoldings({
    characters: [character],
    bank: [{ id: 10, count: 4 }],
    materials: null,
    shared: [],
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, 10);
  assert.equal(rows[0].bags, 2);
  assert.equal(rows[0].bank, 4);
  assert.equal(rows[0].materials, null);
  assert.equal(rows[0].shared, 0);
  assert.equal(JSON.stringify(rows).includes("999"), false);
});

test("a failed refresh keeps the last good snapshot", async () => {
  const db = openDatabase(":memory:");
  const created = createProfile(db, {
    name: "beta",
    apiKey: "test-key",
    permissions: ["account", "characters", "inventories"],
  });
  let bankFails = false;
  const fetchGw2 = async (_apiKey: string, path: string): Promise<Gw2Result> => {
    if (path === "/v2/account") return { ok: true, data: { name: "Tester.1234" } };
    if (path.startsWith("/v2/characters")) return { ok: true, data: [character] };
    if (path === "/v2/account/bank") {
      return bankFails
        ? { ok: false, status: 503, message: "ArenaNet returned 503." }
        : { ok: true, data: [{ id: 10, count: 3 }] };
    }
    if (path === "/v2/account/materials") return { ok: true, data: [] };
    if (path === "/v2/account/inventory") return { ok: true, data: [] };
    if (path.startsWith("/v2/items")) {
      return { ok: true, data: [{ id: 10, name: "Copper Ore", icon: null, rarity: "Basic" }] };
    }
    return { ok: false, status: 404, message: "ArenaNet returned 404." };
  };

  const profile = getProfile(db, created.id);
  assert.ok(profile);
  await syncProfile(db, profile, fetchGw2);
  const first = readSnapshots(db, profile.id).find((row) => row.resource === "bank");
  bankFails = true;
  await syncProfile(db, profile, fetchGw2);
  const second = readSnapshots(db, profile.id).find((row) => row.resource === "bank");
  assert.deepEqual(second?.payload, first?.payload);
  assert.equal(second?.succeededAt, first?.succeededAt);
  assert.equal(second?.error, "ArenaNet returned 503.");
  db.close();
});

test("missing inventory permission is not stored as an empty holding", async () => {
  const db = openDatabase(":memory:");
  const created = createProfile(db, {
    name: "Alpha",
    apiKey: "test-key",
    permissions: ["account", "characters"],
  });
  const calls: string[] = [];
  const fetchGw2 = async (_apiKey: string, path: string): Promise<Gw2Result> => {
    calls.push(path);
    if (path === "/v2/account") return { ok: true, data: { name: "Tester.1234" } };
    if (path.startsWith("/v2/characters")) return { ok: true, data: [] };
    if (path.startsWith("/v2/achievements/categories")) {
      return { ok: true, data: [{ id: 11, name: "Hall of Monuments", achievements: [111] }] };
    }
    if (path.startsWith("/v2/achievements?"))
      return { ok: true, data: [{ id: 111, name: "Traveler", bits: [] }] };
    throw new Error(`should not request ${path}`);
  };
  const profile = getProfile(db, created.id);
  assert.ok(profile);
  const report = await syncProfile(db, profile, fetchGw2);
  const bank = readSnapshots(db, profile.id).find((row) => row.resource === "bank");
  assert.equal(bank?.payload, null);
  assert.equal(bank?.error, "Missing permission.");
  assert.equal(
    calls.some((path) => path.includes("bank")),
    false,
  );
  assert.equal(
    report.problems.some((problem) => problem.includes("Missing permission")),
    true,
  );
  db.close();
});

test("sync progress moves forward while a resource is loading", async () => {
  const db = openDatabase(":memory:");
  const created = createProfile(db, {
    name: "Alpha",
    apiKey: "test-key",
    permissions: ["account", "characters", "inventories"],
  });
  let seen = 0;
  const fetchGw2 = async (_apiKey: string, path: string): Promise<Gw2Result> => {
    const current = readSyncProgress(created.id);
    if (current.running) seen = Math.max(seen, current.done);
    if (path === "/v2/account") return { ok: true, data: { name: "Tester.1234" } };
    if (path.startsWith("/v2/characters")) return { ok: true, data: [character] };
    if (
      path === "/v2/account/bank" ||
      path === "/v2/account/materials" ||
      path === "/v2/account/inventory"
    ) {
      return { ok: true, data: [] };
    }
    if (path.startsWith("/v2/achievements/categories")) return { ok: true, data: [] };
    return { ok: false, status: 404, message: "ArenaNet returned 404." };
  };
  const profile = getProfile(db, created.id);
  assert.ok(profile);
  await syncProfile(db, profile, fetchGw2);
  assert.ok(seen > 0);
  assert.equal(readSyncProgress(created.id).running, false);
  db.close();
});

test("two tabs join one profile-scoped sync job", async () => {
  const db = openDatabase(":memory:");
  const created = createProfile(db, {
    name: "Shared job",
    apiKey: "test-key",
    permissions: ["account"],
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;
  const profile = getProfile(db, created.id)!;
  const fetchGw2 = async (): Promise<Gw2Result> => {
    calls += 1;
    if (calls === 1) await gate;
    return { ok: true, data: [] };
  };

  const first = syncProfile(db, profile, fetchGw2);
  const second = syncProfile(db, profile, fetchGw2);
  assert.equal(first, second);
  assert.equal(readSyncProgress(profile.id).running, true);
  release();
  await Promise.all([first, second]);
  assert.equal(calls > 0, true);
  assert.equal(readSyncProgress(profile.id).running, false);
  db.close();
});

test("first-screen snapshots are committed and flagged before the slow tail finishes", async () => {
  const db = openDatabase(":memory:");
  const created = createProfile(db, {
    name: "Early",
    apiKey: "test-key",
    permissions: ["account", "characters", "inventories", "progression"],
  });
  let releaseBank!: () => void;
  const bankGate = new Promise<void>((resolve) => {
    releaseBank = resolve;
  });
  const calls: string[] = [];
  const fetchGw2 = async (_apiKey: string, path: string): Promise<Gw2Result> => {
    calls.push(path);
    if (path === "/v2/account") return { ok: true, data: { name: "Tester.1234" } };
    if (path.startsWith("/v2/characters")) return { ok: true, data: [character] };
    if (path === "/v2/account/wizardsvault/daily") return { ok: true, data: { objectives: [] } };
    if (path === "/v2/account/wizardsvault/weekly") return { ok: true, data: { objectives: [] } };
    if (path === "/v2/account/bank") {
      await bankGate;
      return { ok: true, data: [] };
    }
    if (path === "/v2/account/materials" || path === "/v2/account/inventory")
      return { ok: true, data: [] };
    return { ok: false, status: 404, message: "ArenaNet returned 404." };
  };

  const profile = getProfile(db, created.id);
  assert.ok(profile);
  const job = syncProfile(db, profile, fetchGw2);

  // Wait until the early flush lands (bank is gated, so the sync cannot finish).
  const deadline = Date.now() + 2000;
  while (!readSyncProgress(created.id).shellReady && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }

  const during = readSyncProgress(created.id);
  assert.equal(during.running, true);
  assert.equal(during.shellReady, true);
  const snapshots = readSnapshots(db, created.id);
  assert.ok(snapshots.find((row) => row.resource === "characters")?.payload);
  assert.ok(snapshots.find((row) => row.resource === "account")?.payload);
  assert.equal(
    snapshots.find((row) => row.resource === "bank"),
    undefined,
  );
  assert.equal(calls[0], "/v2/account");

  releaseBank();
  await job;
  assert.equal(readSyncProgress(created.id).running, false);
  assert.ok(readSnapshots(db, created.id).find((row) => row.resource === "bank"));
  db.close();
});

test("replacing an API key drops the previous account snapshot", () => {
  const db = openDatabase(":memory:");
  const created = createProfile(db, { name: "Alpha", apiKey: "old-key", permissions: ["account"] });
  saveSnapshot(db, created.id, "account", { ok: true, payload: { name: "Old.0001" } });
  setProfileApiKey(db, created.id, {
    apiKey: "new-key",
    tokenName: null,
    permissions: ["account"],
  });
  assert.equal(readSnapshots(db, created.id).length, 0);
  db.close();
});

test("a late refresh cannot publish private snapshots after a key switch", async () => {
  const db = openDatabase(":memory:");
  try {
    const created = createProfile(db, {
      name: "Fixture",
      apiKey: "old-fixture",
      permissions: ["account"],
    });
    const profile = getProfile(db, created.id)!;
    const outcome = await syncProfile(db, profile, async (_key, endpoint) => {
      if (endpoint === "/v2/account") {
        setProfileApiKey(db, created.id, {
          apiKey: "new-fixture",
          tokenName: null,
          permissions: ["account"],
        });
        return { ok: true, data: { id: "old-fixture-account" } };
      }
      return { ok: false, status: 404, message: "Not available" };
    });
    assert.match(outcome.problems.join(" "), /discarded/);
    assert.deepEqual(readSnapshots(db, created.id), []);
  } finally {
    db.close();
  }
});

test("crafting, inventory and unlock endpoints commit in the same generation", async () => {
  const db = openDatabase(":memory:");
  try {
    const created = createProfile(db, {
      name: "Fixture",
      apiKey: "fixture",
      permissions: ["account", "characters", "inventories", "unlocks"],
    });
    const name = "Fixture Actor";
    const profile = getProfile(db, created.id)!;
    const calls: string[] = [];
    await syncProfile(db, profile, async (_key, endpoint) => {
      calls.push(endpoint);
      if (endpoint === "/v2/characters?ids=all") return { ok: true, data: [{ name, level: 80 }] };
      if (endpoint.endsWith("/crafting")) {
        // First-screen snapshots (account/characters/vault) may already be
        // early-flushed by now, but the craft batch itself must not be.
        const committed = readSnapshots(db, profile.id).map((s) => s.resource);
        for (const resource of ["bank", "materials", "shared", "recipes", "craft_characters"]) {
          assert.equal(committed.includes(resource as (typeof committed)[number]), false);
        }
        return {
          ok: true,
          data: { crafting: [{ discipline: "Armorsmith", rating: 103, active: true }] },
        };
      }
      if (endpoint.endsWith("/inventory") && endpoint.startsWith("/v2/characters/"))
        return { ok: true, data: { bags: [] } };
      if (endpoint.endsWith("/recipes") && endpoint.startsWith("/v2/characters/"))
        return { ok: true, data: { recipes: [402] } };
      return { ok: true, data: [] };
    });
    const rows = readSnapshots(db, profile.id);
    const relevant = rows.filter((s) =>
      ["characters", "craft_characters", "bank", "materials", "shared", "recipes"].includes(
        s.resource,
      ),
    );
    assert.equal(relevant.length, 6);
    assert.equal(new Set(relevant.map((s) => s.succeededAt)).size, 1);
    for (const field of ["crafting", "inventory", "recipes"])
      assert.ok(calls.includes(`/v2/characters/Fixture%20Actor/${field}`));
  } finally {
    db.close();
  }
});
