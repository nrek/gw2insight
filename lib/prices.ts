import type { DatabaseSync } from "node:sqlite";

const GW2_API = "https://api.guildwars2.com";
const PRICE_TTL_MS = 15 * 60 * 1000;

export type PriceRow = {
  buy: number | null;
  sell: number | null;
};

type StoredPrice = PriceRow & { fetchedAt: string };

export function unitWorth(price: PriceRow | null, vendor: number | null, flags: string[]) {
  if (price?.buy && price.buy > 0) return price.buy;
  if (flags.includes("NoSell")) return 0;
  return vendor;
}

export function unitCost(price: PriceRow | null, vendor: number | null, flags: string[]) {
  if (price?.sell && price.sell > 0) return price.sell;
  if (flags.includes("NoSell")) return price?.buy && price.buy > 0 ? price.buy : null;
  if (vendor !== null && vendor > 0) return vendor;
  return price?.buy && price.buy > 0 ? price.buy : vendor;
}

export async function pricesFor(
  db: DatabaseSync,
  ids: number[],
  fetchPrices: (ids: number[]) => Promise<Map<number, PriceRow> | null> = fetchCommercePrices,
  now = new Date(),
) {
  const unique = [...new Set(ids)];
  const stored = readPrices(db, unique);
  const due = unique.filter((id) => {
    const row = stored.get(id);
    if (!row) return true;
    const checked = Date.parse(row.fetchedAt);
    return !Number.isFinite(checked) || now.getTime() - checked > PRICE_TTL_MS;
  });
  if (due.length > 0) {
    const fresh = await fetchPrices(due);
    if (fresh) {
      savePrices(db, due, fresh, now.toISOString());
      for (const id of due)
        stored.set(id, {
          ...(fresh.get(id) ?? { buy: null, sell: null }),
          fetchedAt: now.toISOString(),
        });
    }
  }
  const quotes = new Map<number, PriceRow>();
  for (const id of unique) {
    const row = stored.get(id);
    quotes.set(id, { buy: row?.buy ?? null, sell: row?.sell ?? null });
  }
  return quotes;
}

export async function fetchCommercePrices(ids: number[]) {
  const found = new Map<number, PriceRow>();
  try {
    for (let index = 0; index < ids.length; index += 200) {
      const chunk = ids.slice(index, index + 200);
      const response = await fetch(`${GW2_API}/v2/commerce/prices?ids=${chunk.join(",")}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as unknown;
      if (!Array.isArray(data)) return null;
      for (const entry of data) {
        if (!entry || typeof entry !== "object") continue;
        const row = entry as {
          id?: unknown;
          buys?: { unit_price?: unknown };
          sells?: { unit_price?: unknown };
        };
        if (typeof row.id !== "number") continue;
        found.set(row.id, {
          buy: typeof row.buys?.unit_price === "number" ? row.buys.unit_price : null,
          sell: typeof row.sells?.unit_price === "number" ? row.sells.unit_price : null,
        });
      }
    }
  } catch {
    return null;
  }
  return found;
}

function readPrices(db: DatabaseSync, ids: number[]) {
  const found = new Map<number, StoredPrice>();
  const lookup = db.prepare("SELECT buy, sell, fetched_at FROM item_prices WHERE id = ?");
  for (const id of ids) {
    const row = lookup.get(id) as
      { buy: number | null; sell: number | null; fetched_at: string } | undefined;
    if (!row) continue;
    found.set(id, { buy: row.buy, sell: row.sell, fetchedAt: row.fetched_at });
  }
  return found;
}

function savePrices(
  db: DatabaseSync,
  requested: number[],
  fresh: Map<number, PriceRow>,
  fetchedAt: string,
) {
  const insert = db.prepare(
    `INSERT INTO item_prices (id, buy, sell, fetched_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET buy = excluded.buy, sell = excluded.sell, fetched_at = excluded.fetched_at`,
  );
  for (const id of requested) {
    const row = fresh.get(id);
    insert.run(id, row?.buy ?? null, row?.sell ?? null, fetchedAt);
  }
}
