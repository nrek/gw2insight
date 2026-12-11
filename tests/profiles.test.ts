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
