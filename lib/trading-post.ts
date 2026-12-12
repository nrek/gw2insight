import type { DatabaseSync } from "node:sqlite";

export type TradingPostQuote = {
  id: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  itemType: string | null;
  buy: number | null;
  sell: number | null;
  fetchedAt: string;
};

export function searchTradingPost(db: DatabaseSync, rawQuery: string, limit = 50) {
  const query = rawQuery.trim().replace(/\s+/g, " ");
  if (!query) return [];
  const escaped = query.replace(/[\\%_]/g, (value) => `\\${value}`);
  const safeLimit = Number.isSafeInteger(limit) ? Math.min(100, Math.max(1, limit)) : 50;
  return db
    .prepare(
      `SELECT catalog_items.id, catalog_items.name, catalog_items.icon, catalog_items.rarity,
              catalog_items.item_type, item_prices.buy, item_prices.sell, item_prices.fetched_at
       FROM catalog_items
       JOIN item_prices ON item_prices.id = catalog_items.id
       WHERE catalog_items.name LIKE ? ESCAPE '\\' COLLATE NOCASE
       ORDER BY CASE WHEN catalog_items.name = ? COLLATE NOCASE THEN 0 ELSE 1 END,
                catalog_items.name COLLATE NOCASE, catalog_items.id
       LIMIT ?`,
    )
    .all(`%${escaped}%`, query, safeLimit)
    .map((row) => {
      const quote = row as {
        id: number;
        name: string;
        icon: string | null;
        rarity: string | null;
        item_type: string | null;
        buy: number | null;
        sell: number | null;
        fetched_at: string;
      };
      return {
        id: Number(quote.id),
        name: quote.name,
        icon: quote.icon,
        rarity: quote.rarity,
        itemType: quote.item_type,
        buy: quote.buy === null ? null : Number(quote.buy),
        sell: quote.sell === null ? null : Number(quote.sell),
        fetchedAt: quote.fetched_at,
      } satisfies TradingPostQuote;
    });
}
