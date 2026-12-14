// Local browser rehearsal only. Run from oss with node --import tsx scripts/preview-first-run.cjs
process.env.NODE_ENV = "development";
process.env.GW2_FIRST_USER_DEMO = "1";
process.env.GW2_SQLITE_PATH = ":memory:";
const { createServer } = require("node:http");
const { setTimeout: delay } = require("node:timers/promises");
const { getDb } = require("../lib/db.ts");
const { createProfile, deleteProfile } = require("../lib/profiles.ts");
const { syncProfile, readSyncProgress } = require("../lib/sync.ts");
const { ACCOUNT_DOMAIN_SUPPORT } = require("../lib/data-contracts.ts");
const { PROFILE_COOKIE, PROFILE_READY_COOKIE } = require("../lib/constants.ts");
const port = 3047;
const app = require("next")({
  dev: true,
  hostname: "127.0.0.1",
  port,
});
const db = getDb();
let current;
function start() {
  const prior = current;
  current = createProfile(db, {
    name: prior?.name === "New adventurer" ? "New explorer" : "New adventurer",
    apiKey: "offline-fixture",
    permissions: ["account", "characters", "inventories", "progression", "unlocks", "wallet"],
  });
  if (prior) deleteProfile(db, prior.id);
}

const characters = [
  ["Rowan Vale", "Ranger", 80, "Huntsman", 441],
  ["Fenn", "Mesmer", 64, "Tailor", 315],
  ["Lumi Ash", "Elementalist", 36],
  ["Sable Reed", "Guardian", 18, "Jeweler", 49],
].map(([name, profession, level, discipline, rating]) => ({
  name,
  profession,
  level,
  race: "Human",
  gender: "Female",
  bags: [],
  equipment: [],
  recipes: [],
  crafting: discipline ? [{ discipline, rating, active: true }] : [],
}));

async function fixture(_, path) {
  const domain = ACCOUNT_DOMAIN_SUPPORT.find((d) => d.endpoint === path);
  if (domain) await delay(560);
  let data = [];
  switch (domain?.resource) {
    case "account":
      data = { name: "Adventurer.1234", access: ["GuildWars2", "PathOfFire"], world: 1001 };
      break;
    case "characters":
      data = characters;
      break;
    case "vault_daily":
    case "vault_weekly":
      data = {
        meta_progress_current: 1,
        meta_progress_complete: domain.resource === "vault_daily" ? 4 : 6,
        meta_reward_claimed: false,
        objectives: [
          {
            id: 1,
            title: "Log in",
            progress_current: 1,
            progress_complete: 1,
            claimed: true,
            acclaim: 5,
          },
          {
            id: 2,
            title: domain.resource === "vault_daily" ? "Complete 3 events" : "Complete 10 events",
            progress_current: 2,
            progress_complete: domain.resource === "vault_daily" ? 3 : 10,
            claimed: false,
            acclaim: 10,
          },
        ],
      };
      break;
    case "wallet":
      data = [{ id: 1, value: 142053 }];
      break;
    case "mount_types":
      data = ["raptor", "springer"];
      break;
    case "mastery_points":
      data = { totals: [], unlocked: [] };
      break;
    default:
      if (path.endsWith("/crafting"))
        data =
          characters.find((c) => c.name === decodeURIComponent(path.split("/")[3]))?.crafting ?? [];
      if (path.endsWith("/inventory")) data = { bags: [] };
  }
  return { ok: true, data };
}

app.prepare().then(() => {
  const handle = app.getRequestHandler();
  start();
  createServer(async (req, res) => {
    try {
      if (!["localhost:" + port, "127.0.0.1:" + port].includes(req.headers.host))
        return res.writeHead(403).end();
      const path = new URL(req.url, "http://localhost").pathname;
      if (path === "/start") {
        if (req.headers["sec-fetch-site"] === "cross-site") return res.writeHead(403).end();
        start();
        return res.writeHead(303, { Location: "/", "Cache-Control": "no-store" }).end();
      }
      const profile = current;
      req.headers.cookie = PROFILE_READY_COOKIE + "=1; " + PROFILE_COOKIE + "=" + profile.id;
      if (path === "/api/sync") {
        if (req.method === "POST" && req.headers["x-expected-profile"] !== profile.id)
          return res.writeHead(409).end();
        const body =
          req.method === "POST"
            ? await syncProfile(db, profile, fixture)
            : readSyncProgress(profile.id);
        return res
          .writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" })
          .end(JSON.stringify(body));
      }
      if (path.startsWith("/api/") && path !== "/api/character") return res.writeHead(403).end();
      await handle(req, res);
    } catch (err) {
      console.error(err.message);
      res.writeHead(500).end();
    }
  }).listen(port, "127.0.0.1", () => console.log("Preview http://localhost:3047/start"));
});
