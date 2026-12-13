// npm exec --package=playwright -- node scripts/companion-check.cjs [firefox|chromium]
const path = require("node:path");
const { createRequire } = require("node:module");
const bin = process.env.PATH.split(path.delimiter).find(
  (dir) => dir.includes("_npx") && dir.endsWith(".bin"),
);
const { firefox, chromium } = (bin ? createRequire(path.join(bin, "runner.js")) : require)(
  "playwright",
);
const engine = process.argv[2] === "chromium" ? chromium : firefox;
const baseline = process.argv.includes("--baseline");

async function width(locator) {
  return (await locator.isVisible()) ? Math.round((await locator.boundingBox()).width) : 0;
}

async function run(browser) {
  const page = await browser.newPage({ deviceScaleFactor: 0.65 });
  page.setDefaultTimeout(7000);
  const failures = [];
  const errors = new Set();
  page.on("pageerror", (error) => errors.add(error.message.slice(0, 180)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.add(message.text().slice(0, 180));
  });
  const base = "http://127.0.0.1:3143";
  const { profiles } = await (await page.request.get(base + "/api/profiles")).json();
  const name = "Companion Test";
  if (profiles.some((profile) => profile.name !== name))
    throw Error("Use an isolated test database");
  const profile =
    profiles[0] ??
    (await (await page.request.post(base + "/api/profiles", { data: { name } })).json()).profile;
  const setup = await page.request.post(base + "/api/profiles/" + profile.id + "/activate");
  if (!setup.ok()) throw Error("Test profile unavailable");
  for (const route of [
    "/",
    "/explore",
    "/inventory",
    "/events",
    "/workshop",
    "/progression",
    "/marketplace",
  ]) {
    if (process.env.CHECK_ROUTE && process.env.CHECK_ROUTE !== route) continue;
    const response = await page.goto(base + route, { timeout: 60000 });
    if (!response.ok()) throw Error(route + " HTTP " + response.status());
    await page.locator("main").waitFor();
    const results = [];
    for (const w of [1920, 1440, 1280, 1279, 1080, 960, 864, 863, 768, 767, 390, 320]) {
      await page.setViewportSize({ width: w, height: w === 960 ? 540 : 900 });
      // Marketplace updates its server-rendered page size after the resize observer fires.
      await page.waitForTimeout(route === "/marketplace" ? 1000 : 150);
      if (process.argv.includes("--screenshots") && [1440, 960, 390].includes(w)) {
        await page.screenshot({
          path: path.join(
            require("node:os").tmpdir(),
            "gw2-review-" + (route.slice(1) || "today") + "-" + w + ".png",
          ),
        });
      }
      const rail = await width(page.locator("aside:has(nav[aria-label='Primary navigation'])"));
      const body = await width(page.locator("body"));
      const content = await width(page.locator("main > :visible").first());
      const overflow = await page.locator("html").evaluate((el) => el.scrollWidth - el.clientWidth);
      const titles = await page.locator("h1:visible").count();
      const detail =
        route === "/explore"
          ? await width(
              page
                .locator('[placeholder="Search goals..."]')
                .locator("../..")
                .locator("xpath=following-sibling::*[1]"),
            )
          : 0;
      results.push(
        w + "=" + content + (detail ? "/" + detail : "") + (overflow ? "+" + overflow : ""),
      );
      if (
        overflow > 1 ||
        !body ||
        Boolean(rail) !== w >= 1280 ||
        titles !== 1 ||
        (route === "/explore" && (w >= 864 ? detail < 528 : detail !== 0))
      )
        failures.push([route, w, overflow, titles, rail, detail]);
      if (
        !baseline &&
        route === "/" &&
        !(await page.locator('form[action="/inventory"] input[name=q]:visible').count())
      )
        failures.push([route, w, "search"]);
    }
    console.log(route, results.join(" "));
    if (errors.size) {
      console.warn(route, "Browser errors", [...errors].slice(0, 3));
      errors.clear();
    }
    if (!baseline && route === "/marketplace") {
      const toggle = page.locator('button[aria-controls="marketplace-filters"]');
      const filters = page.locator("#marketplace-filters");
      await toggle.click();
      await filters.waitFor();
      await toggle.click();
      await filters.waitFor({ state: "hidden" });
    }
    if (!baseline && route === "/events") {
      const dot = page.locator("button[data-event-marker]").first();
      await dot.click();
      await page.locator("[data-event-detail]").waitFor();
      await page.keyboard.press("Escape");
      await page.locator("[data-event-detail]").waitFor({ state: "hidden" });
    }
  }
  console.log("Issues [route,width,overflow,titles,rail,detail]", JSON.stringify(failures));
  if (failures.length && !baseline) process.exitCode = 1;
}
engine.launch().then(async (browser) => {
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
});
