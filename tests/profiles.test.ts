import { seedVeteran } from "../lib/veteran";
import { effectiveProfile, pickerRoster } from "../lib/simulation";
import { readCharacterContext } from "../lib/character-context";
import { readSnapshots, saveSnapshot } from "../lib/snapshots";
import { readWalletState } from "../lib/wishlist";
import { evaluateExploreForProfile } from "../lib/recommendations";
import { characterSheets } from "../lib/character-sheet";
import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase } from "../lib/db";
import { ProfileError } from "../lib/errors";
import {
  assertOwnsProfile,
  concealForeignProfile,
  createProfile,
  deleteProfile,
  getProfile,
  listProfiles,
  setProfileApiKey,
} from "../lib/profiles";

function memoryDb() {
  return openDatabase(":memory:");
}

test("a fresh database starts with no profiles", () => {
  const db = memoryDb();
  assert.deepEqual(listProfiles(db), []);
  db.close();
});

test("created profiles list without exposing keys", () => {
  const db = memoryDb();
  createProfile(db, { name: "Alpha" });
  createProfile(db, { name: "Beta" });
  const profiles = listProfiles(db);
  assert.deepEqual(
    profiles.map((profile) => profile.name),
    ["Alpha", "Beta"],
  );
  assert.equal(
    profiles.every((profile) => profile.hasApiKey === false),
    true,
  );
  assert.equal(JSON.stringify(profiles).includes("apiKey"), false);
  db.close();
});

test("keys stay on the profile they were saved to", () => {
  const db = memoryDb();
  const alpha = createProfile(db, { name: "Alpha" });
  const beta = createProfile(db, { name: "Beta" });
  setProfileApiKey(db, alpha.id, {
    apiKey: "ALPHA-KEY-9999",
    tokenName: "alpha-token",
    permissions: ["account", "characters"],
  });
  setProfileApiKey(db, beta.id, {
    apiKey: "BETA-KEY-1111",
    tokenName: "beta-token",
    permissions: ["inventories"],
  });

  const alphaRow = getProfile(db, alpha.id);
  const betaRow = getProfile(db, beta.id);
  assert.equal(alphaRow?.apiKey, "ALPHA-KEY-9999");
  assert.equal(betaRow?.apiKey, "BETA-KEY-1111");
  assert.deepEqual(alphaRow?.permissions, ["account", "characters"]);
  assert.equal(listProfiles(db).find((profile) => profile.id === beta.id)?.keyLast4, "1111");
  assert.equal(listProfiles(db).find((profile) => profile.id === alpha.id)?.keyLast4, "9999");
  db.close();
});

test("duplicate names are rejected and a blank key is stored as empty", () => {
  const db = memoryDb();
  const created = createProfile(db, { name: " Alpha ", apiKey: "   " });
  assert.equal(created.name, "Alpha");
  assert.equal(created.apiKey, null);
  assert.throws(
    () => createProfile(db, { name: "alpha" }),
    (error: unknown) => {
      return error instanceof ProfileError && error.status === 409;
    },
  );
  db.close();
});

test("a profile can change only its own key record", () => {
  const db = memoryDb();
  const alpha = createProfile(db, { name: "Alpha" });
  const beta = createProfile(db, { name: "Beta" });
  assert.doesNotThrow(() => assertOwnsProfile(beta.id, beta.id));
  assert.throws(
    () => assertOwnsProfile(beta.id, alpha.id),
    (error: unknown) => {
      return error instanceof ProfileError && error.status === 403;
    },
  );
  assert.throws(
    () => assertOwnsProfile(undefined, beta.id),
    (error: unknown) => {
      return error instanceof ProfileError && error.status === 403;
    },
  );
  const hidden = concealForeignProfile(alpha);
  assert.equal(hidden.hasApiKey, false);
  assert.equal(hidden.keyLast4, null);
  assert.equal(hidden.name, "Alpha");
  db.close();
});

test("delete removes one profile and keeps the other key", () => {
  const db = memoryDb();
  const alpha = createProfile(db, { name: "Alpha" });
  const beta = createProfile(db, { name: "Beta" });
  setProfileApiKey(db, beta.id, { apiKey: "stay-with-beta", tokenName: null, permissions: [] });
  deleteProfile(db, alpha.id);
  assert.equal(
    listProfiles(db)
      .map((profile) => profile.name)
      .join(),
    "Beta",
  );
  assert.equal(getProfile(db, beta.id)?.apiKey, "stay-with-beta");
  assert.throws(
    () => deleteProfile(db, beta.id),
    (error: unknown) => {
      return error instanceof ProfileError && error.status === 400;
    },
  );
  db.close();
});

test("simulated veteran is gated on synced identity and never replaces real holdings", () => {
  const db = memoryDb();
  const p = createProfile(db, { name: "Player" });
  const other = createProfile(db, { name: "Other" });
  saveSnapshot(db, other.id, "account", { ok: true, payload: { name: "Other.9126" } });
  assert.throws(() => seedVeteran(db, other.id), /unavailable/);
  assert.deepEqual(pickerRoster(db, other.id, []), []);
  saveSnapshot(db, p.id, "account", { ok: true, payload: { name: "NREK.9126" } });
  saveSnapshot(db, p.id, "characters", {
    ok: true,
    payload: [{ name: "Real Hero", level: 23, profession: "Ranger" }],
  });
  saveSnapshot(db, p.id, "wallet", { ok: true, payload: [{ id: 1, value: 10 }] });
  const before = readSnapshots(db, p.id);
  const real = readCharacterContext(db, p.id);
  const id = seedVeteran(db, p.id);
  assert.equal(seedVeteran(db, p.id), id);
  assert.equal(listProfiles(db).length, 2);
  assert.equal(getProfile(db, id)?.apiKey, null);
  assert.equal(effectiveProfile(db, p, p.id)?.id, id);
  assert.equal(effectiveProfile(db, other, p.id)?.id, other.id);
  assert.equal(effectiveProfile(db, p)?.id, p.id);
  const sim = readCharacterContext(db, id);
  assert.equal(sim.characterName, "SIMULATED CHARACTER");
  assert.equal(sim.roster[0].crafting?.length, 9);
  assert.equal(sim.discipline("Armorsmith").value, 498);
  assert.deepEqual(pickerRoster(db, id, sim.roster), pickerRoster(db, p.id, real.roster));
  assert.equal(pickerRoster(db, id, sim.roster).length, 2);
  const wallet = readWalletState(db, id);
  assert.ok(wallet.itemsComplete && wallet.items.size > 100);
  assert.ok(wallet.balances.size > 40);
  assert.equal(wallet.balances.get(1), 82457316);
  const snapshots = readSnapshots(db, id);
  const sheet = characterSheets(snapshots.find((s) => s.resource === "characters")?.payload)[0];
  assert.ok(sheet.equipment.length >= 16);
  const board = evaluateExploreForProfile(db, id);
  for (const facet of ["mounts-note", "mastery-note"])
    assert.equal(board.browse.find((r) => r.facetId === facet)?.progress, "done");
  assert.ok(board.inProgress.some((r) => r.achievementId));
  assert.deepEqual(readSnapshots(db, p.id), before);
  assert.equal(readCharacterContext(db, p.id).characterName, "Real Hero");
  deleteProfile(db, p.id);
  assert.equal(getProfile(db, id), null);
  db.close();
});
