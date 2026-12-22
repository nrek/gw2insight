// Run with node --import tsx scripts/smoke-veteran.cjs after an OSS production build.
process.env.NODE_ENV = "production";
process.env.GW2_SQLITE_PATH = ":memory:";
// Exercise cached data without contacting ArenaNet or refreshing public catalogs.
const localFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === "string" ? input : (input.url ?? input));
  if (url.hostname !== "127.0.0.1") return Promise.resolve(new Response(null, { status: 404 }));
  return localFetch(input, init);
};
const next = require("next");
const http = require("node:http");
const assert = require("node:assert/strict");
const { getDb } = require("../lib/db.ts");
const { createProfile } = require("../lib/profiles.ts");
const { saveSnapshot, readSnapshots } = require("../lib/snapshots.ts");

async function main() {
  const db = getDb();
  const owner = createProfile(db, { name: "Test" });
  const other = createProfile(db, { name: "Unrelated" });
  saveSnapshot(db, owner.id, "account", { ok: true, payload: { name: "NREK.9126" } });
  saveSnapshot(db, owner.id, "characters", {
    ok: true,
    payload: [{ name: "Hero", profession: "Guardian", level: 14 }],
  });
  const before = readSnapshots(db, owner.id);
  const app = next({
    dev: false,
    conf: { distDir: ".next", serverExternalPackages: ["node:sqlite"] },
  });
  // Load the default production output. Restore the memory-only DB before serving.
  delete process.env.GW2_SQLITE_PATH;
  try {
    await app.prepare();
  } finally {
    process.env.GW2_SQLITE_PATH = ":memory:";
  }
  const server = http.createServer(app.getRequestHandler());
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const base = "http://127.0.0.1:" + server.address().port;
    let cookie = "gw2_profile_ready=1; gw2_profile_id=" + owner.id;
    async function post(path, body) {
      return fetch(base + path, {
        method: "POST",
        headers: { cookie, "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    }
    async function page(path, marker) {
      const response = await fetch(base + path, { headers: { cookie } });
      assert.equal(response.status, 200, path);
      const html = await response.text();
      assert.ok(html.includes(marker), path + " missing " + marker);
      assert.ok(
        !html.includes("NEXT_HTTP_ERROR_FALLBACK") && !html.includes("NEXT_REDIRECT"),
        path,
      );
      console.log("OK", path, marker);
    }
    await page("/", "SIMULATED CHARACTER");
    const enter = await post("/api/character", { name: "SIMULATED CHARACTER" });
    assert.equal(enter.status, 200);
    const simCookie = enter.headers.get("set-cookie").split(";")[0];
    assert.equal(simCookie, "gw2_simulation=" + owner.id);
    cookie += "; " + simCookie;
    await page("/", "Exit simulation");
    await page("/characters", "Guardian");
    await page("/characters/SIMULATED%20CHARACTER", "Sunrise");
    await page("/inventory", "Mystic Coin");
    await page("/disciplines", "Armorsmith");
    await page("/hall", "Monument rewards");
    await page("/workshop", "Useful Now");
    await page("/wallets", "Within budget");
    await page("/progression", "Show unlocked mounts");
    await page("/mastery", "All reported tracks are fully trained");
    assert.equal((await post("/api/sync", {})).status, 409);
    const exit = await post("/api/character", { exitSimulation: true });
    assert.equal(exit.status, 200);
    assert.match(exit.headers.get("set-cookie"), /gw2_simulation=;/);
    cookie = "gw2_profile_ready=1; gw2_profile_id=" + owner.id;
    await page("/", "Hero");
    assert.deepEqual(readSnapshots(db, owner.id), before);
    cookie = "gw2_profile_ready=1; gw2_profile_id=" + other.id + "; " + simCookie;
    assert.equal((await post("/api/character", { name: "SIMULATED CHARACTER" })).status, 403);
    console.log("OK real snapshots unchanged, sync blocked, other profile refused");
  } finally {
    server.closeAllConnections();
    server.close();
    await Promise.race([app.close(), new Promise((resolve) => setTimeout(resolve, 1000))]);
    db.close();
  }
}
main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
