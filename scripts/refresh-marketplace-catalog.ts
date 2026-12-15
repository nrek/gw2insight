import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

const API = "https://api.guildwars2.com/v2";
const WIKI_API = "https://wiki.guildwars2.com/api.php";
const OUTPUT_DIR = path.resolve(process.cwd(), "lib/generated");
const CURRENCIES_PATH = path.join(OUTPUT_DIR, "currencies.json");
const MARKETPLACE_PATH = path.join(OUTPUT_DIR, "marketplace.json");
const MARKETPLACE_RARITIES_PATH = path.join(OUTPUT_DIR, "marketplace-item-rarities.json");
const PAGE_SIZE = 250;
const WIKI_IMAGE_BATCH_SIZE = 20;
const SEMANTIC_MAX_OFFSET = 5_000;
const PARTITION_PREFIXES = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789".split("");

type Currency = { id: number; name: string; description: string; icon: string; order: number };
type WikiPage = { fulltext: string; fullurl: string };
type Printouts = Record<string, unknown[]>;
type WikiResult = { printouts: Printouts; fulltext: string; fullurl: string };
type Item = {
  id: number;
  name: string;
  type: string;
  icon?: string;
  rarity?: string;
  flags?: string[];
  details?: { type?: string };
};
type WikiPageImageResponse = {
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages?: { title: string; thumbnail?: { source: string } }[];
  };
};
type Cost =
  | { kind: "currency"; currencyId: number; amount: number }
  | { kind: "item"; itemId: number; name: string; amount: number }
  | { kind: "coin"; amount: number };

const headers = { "User-Agent": "GW2Insight catalog refresh (+https://gw2insight.com)" };

async function getJson<T>(url: string): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, { headers });
    if (response.ok) return (await response.json()) as T;
    if (![403, 429, 502, 503, 504].includes(response.status) || attempt === 4)
      throw new Error(`${response.status} ${response.statusText}: ${url}`);
    const retryAfter = Number(response.headers.get("retry-after"));
    const delay =
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1_000 : 1_000 * 2 ** attempt;
    console.warn(`retry status=${response.status} attempt=${attempt + 1} delayMs=${delay}`);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  throw new Error(`Unreachable retry state: ${url}`);
}

function askUrl(query: string) {
  const url = new URL(WIKI_API);
  url.search = new URLSearchParams({
    action: "ask",
    format: "json",
    formatversion: "2",
    query,
  }).toString();
  return url.toString();
}

function normalized(value: string) {
  return value
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function slug(value: string) {
  return normalized(value).replaceAll(" ", "-") || "unknown";
}

function stableId(value: string) {
  return createHash("sha256").update(value).digest("hex").slice(0, 20);
}

function firstPage(value: unknown): WikiPage | null {
  if (!Array.isArray(value)) return null;
  const page = value[0];
  return page && typeof page === "object" && "fulltext" in page ? (page as WikiPage) : null;
}

function firstNumber(value: unknown, fallback = 0) {
  if (!Array.isArray(value)) return fallback;
  const number = Number(value[0]);
  return Number.isFinite(number) ? number : fallback;
}

function semanticText(value: unknown, property: string) {
  if (!value || typeof value !== "object" || !(property in value)) return null;
  const nested = (value as Record<string, { item?: unknown[] }>)[property];
  const text = nested?.item?.[0];
  return typeof text === "string" ? text : null;
}

function parseAmount(value: string | null) {
  if (!value) return null;
  const number = Number(value.replaceAll(",", "").trim());
  return Number.isFinite(number) && number > 0 ? number : null;
}

async function fetchVendorRows(filter: string, label: string) {
  const rows: WikiResult[] = [];
  let truncated = false;
  for (let offset = 0; offset <= SEMANTIC_MAX_OFFSET; offset += PAGE_SIZE) {
    const query = [
      "[[Has vendor::+]]",
      ...(filter ? [filter] : []),
      "?Sells item",
      "?Sells item.Has game id=Reward game id",
      "?Has vendor",
      "?Has vendor.Has location=Vendor location",
      "?Has item cost",
      "?Has item quantity",
      "limit=" + PAGE_SIZE,
      "offset=" + offset,
    ].join("|");
    const response = await getJson<{ query?: { results?: Record<string, WikiResult> } }>(
      askUrl(query),
    );
    const page = Object.values(response.query?.results ?? {});
    rows.push(...page);
    console.log(`wiki ${label} offset=${offset} rows=${page.length} total=${rows.length}`);
    if (page.length < PAGE_SIZE) break;
    if (offset === SEMANTIC_MAX_OFFSET) truncated = true;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return { rows, truncated };
}

async function fetchAllVendorRows(currencies: Currency[]) {
  const unique = new Map<string, WikiResult>();
  const gaps: string[] = [];
  const add = (rows: WikiResult[]) => rows.forEach((row) => unique.set(row.fulltext, row));

  // Coin runs independently so it can be refreshed without retiring other routes.
  for (const currency of currencies.filter((entry) => coinPass === (entry.id === 1))) {
    const filter = `[[Has item cost.Has item currency::${currency.name}]]`;
    const result = await fetchVendorRows(filter, currency.name);
    if (!result.truncated) {
      add(result.rows);
      continue;
    }

    // High-volume currencies (primarily Karma) are split by vendor-title
    // prefix so each semantic query stays below the upstream offset ceiling.
    let partitionTruncated = false;
    for (const prefix of PARTITION_PREFIXES) {
      const partition = await fetchVendorRows(
        `${filter}[[~${prefix}*]]`,
        `${currency.name}/${prefix}`,
      );
      add(partition.rows);
      partitionTruncated ||= partition.truncated;
    }
    if (partitionTruncated)
      gaps.push(
        `${currency.name} has at least one vendor-title prefix above the Wiki 5,000-row query ceiling.`,
      );
  }

  if (coinPass) {
    if (gaps.length) throw new Error(gaps.join("\n"));
    return { rows: [...unique.values()], gaps };
  }
  // One bounded general pass discovers item-token payments that are not part
  // of ArenaNet's public currency registry. It is explicitly reported as a
  // bounded supplemental source rather than pretending to be exhaustive.
  const tokenDiscovery = await fetchVendorRows("", "item-token discovery");
  add(tokenDiscovery.rows);
  if (tokenDiscovery.truncated)
    gaps.push(
      "Item-token discovery is bounded by the Wiki 5,000-row semantic offset ceiling; public-currency coverage is independently partitioned.",
    );

  return { rows: [...unique.values()], gaps };
}

async function resolveCostItemIds(names: string[]) {
  const result = new Map<string, number>();
  // Page-title OR selectors become fragile when any title contains SMW query
  // punctuation. Resolve a small concurrent group of exact titles instead so
  // one unusual token name cannot invalidate every other item in its batch.
  for (let index = 0; index < names.length; index += 6) {
    const batch = names.slice(index, index + 6);
    const rows = await Promise.all(
      batch.map(async (name) => {
        const response = await getJson<{ query?: { results?: Record<string, WikiResult> } }>(
          askUrl(`[[${name}]]|?Has game id|limit=1`),
        );
        return Object.values(response.query?.results ?? {})[0];
      }),
    );
    rows.forEach((row, offset) => {
      if (!row) return;
      const id = firstNumber(row.printouts["Has game id"]);
      if (id > 0) result.set(normalized(batch[offset]), id);
    });
    console.log(`cost ids batch=${Math.floor(index / 6) + 1} resolved=${result.size}`);
  }
  return result;
}

async function fetchItems(ids: number[]) {
  const result = new Map<number, Item>();
  for (let index = 0; index < ids.length; index += 200) {
    const batch = ids.slice(index, index + 200);
    if (batch.length === 0) continue;
    const items = await getJson<Item[]>(`${API}/items?ids=${batch.join(",")}`);
    for (const item of items) result.set(item.id, item);
    console.log(`items batch=${Math.floor(index / 200) + 1} resolved=${result.size}`);
  }
  return result;
}

async function fetchWikiPageImages(titles: string[]) {
  const result = new Map<string, string>();
  const unique = [...new Map(titles.map((title) => [normalized(title), title])).values()];
  for (let index = 0; index < unique.length; index += WIKI_IMAGE_BATCH_SIZE) {
    const batch = unique.slice(index, index + WIKI_IMAGE_BATCH_SIZE);
    const url = new URL(WIKI_API);
    url.search = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      prop: "pageimages",
      piprop: "thumbnail",
      pithumbsize: "128",
      redirects: "1",
      titles: batch.join("|"),
    }).toString();
    const response = await getJson<WikiPageImageResponse>(url.toString());
    const aliases = new Map<string, string>();
    for (const mapping of [
      ...(response.query?.normalized ?? []),
      ...(response.query?.redirects ?? []),
    ]) {
      aliases.set(normalized(mapping.from), normalized(mapping.to));
    }
    const images = new Map(
      (response.query?.pages ?? [])
        .filter((page) => page.thumbnail?.source)
        .map((page) => [normalized(page.title), page.thumbnail!.source]),
    );
    for (const title of batch) {
      const sourceKey = normalized(title);
      let pageKey = sourceKey;
      for (let hop = 0; hop < 4 && aliases.has(pageKey); hop += 1) {
        pageKey = aliases.get(pageKey)!;
      }
      const image = images.get(pageKey);
      if (image) result.set(sourceKey, image);
    }
    console.log(
      `wiki images batch=${Math.floor(index / WIKI_IMAGE_BATCH_SIZE) + 1} resolved=${result.size}/${unique.length}`,
    );
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  return result;
}

function rewardType(item: Item | undefined) {
  if (!item) return "item";
  if (item.type === "Container") return "container";
  if (item.type === "Armor" || item.type === "Weapon" || item.type === "Trinket") return "gear";
  if (item.details?.type === "Recipe") return "recipe";
  if (item.details?.type === "Transmutation") return "skin";
  return "item";
}

function activityRequirement(text: string) {
  const value = normalized(text);
  const matches = (terms: string[]) => terms.some((term) => value.includes(term));
  if (matches(["gem store"])) return { verified: true, anyOf: ["gem-store"] };
  if (
    matches([
      "world versus world",
      "wvw",
      "badge of honor",
      "skirmish claim ticket",
      "testimony of heroics",
    ])
  )
    return { verified: true, anyOf: ["wvw"] };
  if (matches(["player versus player", "pvp", "ascended shard of glory", "pvp league ticket"]))
    return { verified: true, anyOf: ["pvp"] };
  if (matches(["fractal relic", "fractal encryption"]))
    return { verified: true, anyOf: ["fractals"] };
  if (matches(["legendary insight", "magnetite shard", "gaeting crystal"]))
    return { verified: true, anyOf: ["raids"] };
  if (matches(["prophet shard", "strike mission"])) return { verified: true, anyOf: ["strikes"] };
  if (matches(["tale of dungeon delving", "dungeon"]))
    return { verified: true, anyOf: ["dungeons"] };
  return { verified: false };
}

function contentFamily(text: string) {
  const value = normalized(text);
  if (/(gem store)/.test(value)) return "commerce-gem-store";
  if (/(wvw|world versus world|skirmish|heroics)/.test(value)) return "competitive-wvw";
  if (/(pvp|player versus player|glory)/.test(value)) return "competitive-pvp";
  if (/(fractal)/.test(value)) return "instanced-fractals";
  if (/(raid|magnetite|gaeting|legendary insight)/.test(value)) return "instanced-raids";
  if (/(strike|prophet shard)/.test(value)) return "instanced-strikes";
  if (/(dungeon)/.test(value)) return "instanced-dungeons";
  if (/(halloween|wintersday|dragon bash|festival|lunar new year|super adventure)/.test(value))
    return "festival";
  if (/(heart of thorns|maguuma)/.test(value)) return "heart-of-thorns";
  if (/(path of fire|crystal desert|elona)/.test(value)) return "path-of-fire";
  if (/(end of dragons|cantha)/.test(value)) return "end-of-dragons";
  if (/(secrets of the obscure|janthir)/.test(value)) return "recent-expansions";
  return "unclassified";
}

async function previousOffers() {
  try {
    const parsed = JSON.parse(await readFile(MARKETPLACE_PATH, "utf8")) as { offers?: unknown[] };
    return Array.isArray(parsed.offers) ? parsed.offers : [];
  } catch {
    return [];
  }
}

async function atomicWrite(target: string, value: unknown) {
  const temporary = `${target}.next`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, "utf8");
  await rename(temporary, target);
}

async function refreshExistingMarketplaceImages() {
  const snapshot = JSON.parse(await readFile(MARKETPLACE_PATH, "utf8")) as Record<string, unknown>;
  const offers = Array.isArray(snapshot.offers)
    ? (snapshot.offers as Record<string, unknown>[])
    : [];
  const missingTitles = offers.flatMap((offer) => {
    const reward =
      offer.reward && typeof offer.reward === "object"
        ? (offer.reward as Record<string, unknown>)
        : null;
    return reward && !reward.icon && typeof reward.name === "string" ? [reward.name] : [];
  });
  const images = await fetchWikiPageImages(missingTitles);
  const updatedRewards = new Set<string>();
  const updatedOffers = offers.map((offer) => {
    const reward =
      offer.reward && typeof offer.reward === "object"
        ? (offer.reward as Record<string, unknown>)
        : null;
    if (!reward || reward.icon || typeof reward.name !== "string") return offer;
    const icon = images.get(normalized(reward.name));
    if (!icon) return offer;
    updatedRewards.add(String(reward.id ?? reward.name));
    return { ...offer, reward: { ...reward, icon } };
  });
  const fallbackGap =
    "Reward icons use ArenaNet item metadata first and the reward's verified Wiki page thumbnail as fallback.";
  const gaps = Array.isArray(snapshot.gaps) ? snapshot.gaps.map(String) : [];
  if (!gaps.includes(fallbackGap)) gaps.push(fallbackGap);
  await atomicWrite(MARKETPLACE_PATH, {
    ...snapshot,
    imagesRefreshedAt: new Date().toISOString(),
    counts: {
      ...((snapshot.counts as Record<string, unknown> | undefined) ?? {}),
      resolvedWikiImages: updatedRewards.size,
    },
    gaps,
    offers: updatedOffers,
  });
  console.log(
    JSON.stringify(
      {
        missingRewardTitles: new Set(missingTitles.map(normalized)).size,
        resolvedWikiImages: updatedRewards.size,
      },
      null,
      2,
    ),
  );
}

async function refreshMarketplaceRarities() {
  const snapshot = JSON.parse(await readFile(MARKETPLACE_PATH, "utf8")) as {
    offers?: Array<{ reward?: { itemId?: number } }>;
  };
  const itemIds = [
    ...new Set(
      (snapshot.offers ?? [])
        .map((offer) => offer.reward?.itemId)
        .filter(
          (itemId): itemId is number =>
            typeof itemId === "number" && Number.isInteger(itemId) && itemId > 0,
        ),
    ),
  ].sort((left, right) => left - right);
  const items = await fetchItems(itemIds);
  const rarities = Object.fromEntries(
    itemIds.flatMap((itemId) => {
      const rarity = items.get(itemId)?.rarity;
      return rarity ? [[String(itemId), rarity]] : [];
    }),
  );
  await atomicWrite(MARKETPLACE_RARITIES_PATH, {
    refreshedAt: new Date().toISOString(),
    source: `${API}/items`,
    count: Object.keys(rarities).length,
    rarities,
  });
  console.log(
    JSON.stringify({ requested: itemIds.length, resolved: Object.keys(rarities).length }, null, 2),
  );
}

const coinPass = process.argv.includes("--coin-only");
async function main() {
  await mkdir(OUTPUT_DIR, { recursive: true });
  const refreshedAt = new Date().toISOString();
  const currencies = (await getJson<Currency[]>(`${API}/currencies?ids=all`)).sort(
    (a, b) => a.order - b.order || a.id - b.id,
  );
  if (currencies.length < 50)
    throw new Error(`Refusing incomplete currency snapshot (${currencies.length})`);

  const vendorSnapshot = await fetchAllVendorRows(currencies);
  const rows = coinPass
    ? vendorSnapshot.rows.filter((row) => {
        const costs = row.printouts["Has item cost"] ?? [];
        return (
          costs.length > 0 &&
          costs.every((raw) => normalized(semanticText(raw, "Has item currency") ?? "") === "coin")
        );
      })
    : vendorSnapshot.rows;
  if (rows.length < 1_000)
    throw new Error(`Refusing incomplete Wiki vendor snapshot (${rows.length})`);

  const currencyByName = new Map(currencies.map((entry) => [normalized(entry.name), entry]));
  const currencyNameById = new Map(currencies.map((entry) => [entry.id, entry.name]));
  const rawCostNames = new Set<string>();
  for (const row of rows) {
    for (const rawCost of row.printouts["Has item cost"] ?? []) {
      const name = semanticText(rawCost, "Has item currency");
      if (
        name &&
        !currencyByName.has(normalized(name)) &&
        !["coin", "gold", "silver", "copper"].includes(normalized(name))
      )
        rawCostNames.add(name);
    }
  }
  const costItemIds = await resolveCostItemIds([...rawCostNames].sort());
  const rewardIds = rows
    .map((row) => firstNumber(row.printouts["Reward game id"]))
    .filter((id) => id > 0);
  const items = await fetchItems([...new Set([...rewardIds, ...costItemIds.values()])]);
  const wikiPageImages = await fetchWikiPageImages(
    rows
      .map((row) => {
        const rewardPage = firstPage(row.printouts["Sells item"]);
        const rewardId = firstNumber(row.printouts["Reward game id"]);
        return rewardPage && !items.get(rewardId)?.icon ? rewardPage.fulltext : null;
      })
      .filter((title): title is string => Boolean(title)),
  );

  const rejected: Record<string, number> = {};
  const reject = (reason: string) => (rejected[reason] = (rejected[reason] ?? 0) + 1);
  const offers: Record<string, unknown>[] = [];
  for (const row of rows) {
    const rewardPage = firstPage(row.printouts["Sells item"]);
    const vendorPage = firstPage(row.printouts["Has vendor"]);
    if (!rewardPage || !vendorPage) {
      reject("missing reward or vendor");
      continue;
    }
    const costs: Cost[] = [];
    let unresolved = false;
    for (const rawCost of row.printouts["Has item cost"] ?? []) {
      const name = semanticText(rawCost, "Has item currency");
      const amount = parseAmount(semanticText(rawCost, "Has item value"));
      if (!name || !amount) {
        unresolved = true;
        break;
      }
      const currency = currencyByName.get(normalized(name));
      if (currency?.id === 1 || ["coin", "gold", "silver", "copper"].includes(normalized(name))) {
        costs.push({ kind: "coin", amount });
      } else if (currency) {
        costs.push({ kind: "currency", currencyId: currency.id, amount });
      } else {
        const itemId = costItemIds.get(normalized(name));
        if (!itemId) {
          unresolved = true;
          break;
        }
        costs.push({ kind: "item", itemId, name, amount });
      }
    }
    if (unresolved || costs.length === 0) {
      reject(unresolved ? "unresolved cost component" : "missing cost");
      continue;
    }
    if (coinPass !== costs.every((cost) => cost.kind === "coin")) {
      reject("handled by separate payment pass");
      continue;
    }
    const rewardId = firstNumber(row.printouts["Reward game id"]);
    const rewardItem = items.get(rewardId);
    const rewardIcon = rewardItem?.icon ?? wikiPageImages.get(normalized(rewardPage.fulltext));
    const locationPage = firstPage(row.printouts["Vendor location"]);
    const sourceKey = row.fulltext;
    const isLegacyTrophy =
      rewardPage.fulltext === "Trophy Shipment" &&
      costs.some((cost) => cost.kind === "currency" && cost.currencyId === 45);
    const searchable = [
      rewardPage.fulltext,
      vendorPage.fulltext,
      locationPage?.fulltext ?? "",
      ...costs.map((cost) =>
        cost.kind === "item"
          ? cost.name
          : cost.kind === "currency"
            ? (currencyNameById.get(cost.currencyId) ?? "")
            : "Coin",
      ),
    ].join(" ");
    offers.push({
      id: isLegacyTrophy ? "trophy-shipment-volatile-magic" : `wiki-${stableId(sourceKey)}`,
      sourceKey,
      reward: {
        id: rewardId > 0 ? `item:${rewardId}` : `wiki:${slug(rewardPage.fulltext)}`,
        name: rewardItem?.name ?? rewardPage.fulltext,
        type: rewardType(rewardItem),
        ...(rewardId > 0 ? { itemId: rewardId } : {}),
        ...(rewardIcon ? { icon: rewardIcon } : {}),
        ...(coinPass && rewardItem?.rarity ? { rarity: rewardItem.rarity } : {}),
      },
      quantity: Math.max(1, firstNumber(row.printouts["Has item quantity"], 1)),
      vendor: vendorPage.fulltext,
      location: locationPage
        ? {
            region: "Unclassified",
            map: locationPage.fulltext,
            mapSlug: slug(locationPage.fulltext),
            area: locationPage.fulltext,
          }
        : null,
      costs,
      requirement: activityRequirement(searchable),
      availability: /\b(historical|discontinued|removed|unavailable)\b/i.test(searchable)
        ? "retired"
        : "verified",
      sourceUrl: row.fullurl || vendorPage.fullurl,
      verifiedAt: refreshedAt.slice(0, 10),
      family: contentFamily(searchable),
    });
  }

  const unique = new Map(offers.map((offer) => [String(offer.id), offer]));
  if (coinPass) {
    if (unique.size < 1000) throw new Error("Incomplete Coin offers");
    const published = [...unique.values()];
    await atomicWrite(path.join(OUTPUT_DIR, "marketplace-coin.json"), {
      refreshedAt,
      offers: published,
    });
    console.log({ coinOffers: published.length, rejected });
    return;
  }
  const prior = await previousOffers();
  for (const raw of prior) {
    if (!raw || typeof raw !== "object" || !("id" in raw)) continue;
    const offer = raw as Record<string, unknown>;
    const id = String(offer.id);
    if (!unique.has(id)) {
      unique.set(id, { ...offer, availability: "retired" });
    }
  }
  const published = [...unique.values()];
  const retiredOffers = published.filter((offer) => offer.availability === "retired").length;
  const activeOffers = published.length - retiredOffers;
  if (activeOffers < 1_000)
    throw new Error(`Refusing undersized published catalog (${published.length})`);

  const vendors = new Set(published.map((offer) => String(offer.vendor)));
  const rewards = new Set(
    published.map((offer) => String((offer.reward as Record<string, unknown>).id)),
  );
  const families = Object.fromEntries(
    [...new Set(published.map((offer) => String(offer.family)))]
      .sort()
      .map((family) => [family, published.filter((offer) => offer.family === family).length]),
  );

  await atomicWrite(CURRENCIES_PATH, {
    refreshedAt,
    source: `${API}/currencies?ids=all`,
    count: currencies.length,
    definitions: currencies,
  });
  await atomicWrite(MARKETPLACE_RARITIES_PATH, {
    refreshedAt,
    source: `${API}/items`,
    count: [...items.values()].filter((item) => item.rarity).length,
    rarities: Object.fromEntries(
      [...items.values()]
        .filter((item): item is Item & { rarity: string } => Boolean(item.rarity))
        .sort((left, right) => left.id - right.id)
        .map((item) => [String(item.id), item.rarity]),
    ),
  });
  await atomicWrite(MARKETPLACE_PATH, {
    refreshedAt,
    source: "GW2 Wiki Semantic MediaWiki",
    sourceRows: rows.length,
    counts: {
      offers: published.length,
      activeOffers,
      retiredOffers,
      vendors: vendors.size,
      rewards: rewards.size,
      resolvedCostItems: costItemIds.size,
      resolvedWikiImages: wikiPageImages.size,
    },
    rejected,
    families,
    gaps: [
      "Vendor locations are present only where the Wiki semantic vendor record exposes Has location.",
      "Activity requirements remain unverified unless the vendor, reward, or payment component identifies an exclusive mode.",
      "Rows with unresolved payment components are rejected instead of being presented as affordable.",
      "Reward icons use ArenaNet item metadata first and the reward's verified Wiki page thumbnail as fallback.",
      ...vendorSnapshot.gaps,
    ],
    offers: published,
  });

  console.log(
    JSON.stringify(
      {
        currencies: currencies.length,
        sourceRows: rows.length,
        offers: published.length,
        vendors: vendors.size,
        rewards: rewards.size,
        rejected,
        families,
      },
      null,
      2,
    ),
  );
}

async function refreshTradingPost() {
  const refreshedAt = new Date().toISOString();
  const ids = await getJson<number[]>(API + "/commerce/prices");
  const rows = [];
  type Quote = { id: number; sells: { quantity: number; unit_price: number } };
  for (let start = 0; start < ids.length; start += 200) {
    const batch = ids.slice(start, start + 200);
    const quotes = await getJson<Quote[]>(API + "/commerce/prices?ids=" + batch.join(","));
    const listed = quotes.filter((q) => q.sells.quantity > 0 && q.sells.unit_price > 0);
    if (!listed.length) continue;
    const items = await fetchItems(listed.map((q) => q.id));
    for (const { id, sells } of listed) {
      const item = items.get(id);
      if (
        !item ||
        !item.name ||
        item.flags?.some((flag) => ["AccountBound", "SoulbindOnAcquire"].includes(flag))
      )
        continue;
      rows.push([id, item.name, rewardType(item), item.icon, item.rarity, sells.unit_price]);
    }
    if (start % 2000 === 0) console.log("Trading Post", start, ids.length);
    await new Promise((resolve) => setTimeout(resolve, 450));
  }
  if (
    rows.length < Math.max(1000, ids.length * 0.8) ||
    new Set(rows.map((row) => row[0])).size !== rows.length
  )
    throw new Error("Refusing incomplete Trading Post snapshot");
  const target = path.join(process.env.GW2INSIGHT_MARKET_DIR || OUTPUT_DIR, "marketplace-tp.json");
  await writeFile(target + ".next", JSON.stringify({ refreshedAt, rows }) + "\n");
  await rename(target + ".next", target);
  console.log("Listed items", rows.length);
}

(process.argv.includes("--trading-post")
  ? refreshTradingPost()
  : process.argv.includes("--images-only")
    ? refreshExistingMarketplaceImages()
    : process.argv.includes("--rarities-only")
      ? refreshMarketplaceRarities()
      : main()
).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
