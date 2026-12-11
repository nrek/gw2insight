import type { DatabaseSync } from "node:sqlite";
import { itemMethod, namedItem, type ItemMethod } from "@/lib/needs";
import { pricesFor, unitCost, unitWorth, type PriceRow } from "@/lib/prices";
import { placesFromWiki, readPlaceCache, type PlaceRecord } from "@/lib/regions";
import { loadCatalog, saveCatalogItems, type CatalogItem } from "@/lib/snapshots";

export type ItemCard = {
  id: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  description: string | null;
  itemType: string | null;
  regions: string[];
  method: ItemMethod | null;
  /** Trading post price in copper (lowest sell listing, buy order fallback); null when not listed. */
  price: number | null;
};

export async function loadItemCard(db: DatabaseSync, id: number): Promise<ItemCard | null> {
  const stored = loadCatalog(db, [id]).get(id);
  const named = namedItem(id);
  const known =
    stored ??
    (named
      ? {
          id,
          name: named.name,
          icon: named.icon,
          rarity: named.rarity,
          description: null,
          itemType: null,
          vendorValue: null,
          flags: [] as string[],
        }
      : null);
  if (!known) return null;
  const [places, detailed, prices] = await Promise.all([
    cachedPlaces(db, id, known.name),
    itemDetail(db, known),
    pricesFor(db, [id]),
  ]);
  const quote = prices.get(id) ?? emptyPrice();
  return {
    id: detailed.id,
    name: detailed.name,
    icon: detailed.icon,
    rarity: detailed.rarity,
    description: detailed.description ?? null,
    itemType: detailed.itemType ?? null,
    regions: places?.regions ?? [],
    method: cardMethod(id, known.name, places?.gathered ?? null),
    price:
      quote.sell && quote.sell > 0 ? quote.sell : quote.buy && quote.buy > 0 ? quote.buy : null,
  };
}

export async function inventoryValues(
  db: DatabaseSync,
  items: Array<{ id: number; vendorValue: number | null; flags: string[] }>,
) {
  const prices = await pricesFor(
    db,
    items.map((item) => item.id),
  );
  const values = new Map<number, number | null>();
  for (const item of items) {
    values.set(
      item.id,
      unitWorth(prices.get(item.id) ?? emptyPrice(), item.vendorValue, item.flags),
    );
  }
  return values;
}

export function descriptionsFor(db: DatabaseSync, ids: number[]) {
  const catalog = loadCatalog(db, [...new Set(ids)]);
  const descriptions = new Map<number, string | null>();
  for (const id of ids) descriptions.set(id, catalog.get(id)?.description ?? null);
  return descriptions;
}

export async function goalValues(db: DatabaseSync, ids: number[]) {
  const unique = [...new Set(ids)];
  const catalog = loadCatalog(db, unique);
  const prices = await pricesFor(db, unique);
  const values = new Map<number, number | null>();
  for (const id of unique) {
    const item = catalog.get(id);
    values.set(
      id,
      unitCost(prices.get(id) ?? emptyPrice(), item?.vendorValue ?? null, item?.flags ?? []),
    );
  }
  return values;
}

function cardMethod(id: number, name: string, gathered: boolean | null): ItemMethod | null {
  const listed = itemMethod(id, name);
  if (listed) return listed;
  if (gathered === false) return "purchase";
  return null;
}

function emptyPrice(): PriceRow {
  return { buy: null, sell: null };
}

async function cachedPlaces(
  db: DatabaseSync,
  id: number,
  name: string,
): Promise<PlaceRecord | null> {
  const row = db
    .prepare("SELECT regions, gathered, checked_at FROM item_places WHERE id = ?")
    .get(id) as { regions: string; gathered: number; checked_at: string } | undefined;
  const cached = readPlaceCache(row);
  if (cached) return cached;
  const fresh = await placesFromWiki(name, wikiGet);
  if (!fresh) return null;
  db.prepare(
    `INSERT INTO item_places (id, regions, gathered, checked_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET regions = excluded.regions, gathered = excluded.gathered, checked_at = excluded.checked_at`,
  ).run(id, JSON.stringify(fresh.regions), fresh.gathered ? 1 : 0, new Date().toISOString());
  return fresh;
}

async function itemDetail(db: DatabaseSync, known: CatalogItem): Promise<CatalogItem> {
  if (known.description || known.itemType) return known;
  try {
    const response = await fetch(`https://api.guildwars2.com/v2/items/${known.id}`, {
      cache: "no-store",
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return known;
    const row = (await response.json()) as {
      name?: unknown;
      icon?: unknown;
      rarity?: unknown;
      description?: unknown;
      type?: unknown;
      vendor_value?: unknown;
      flags?: unknown;
    };
    const item: CatalogItem = {
      id: known.id,
      name: typeof row.name === "string" ? row.name : known.name,
      icon: typeof row.icon === "string" ? row.icon : known.icon,
      rarity: typeof row.rarity === "string" ? row.rarity : known.rarity,
      description: typeof row.description === "string" ? row.description : null,
      itemType: typeof row.type === "string" ? row.type : "",
      vendorValue:
        typeof row.vendor_value === "number" ? row.vendor_value : (known.vendorValue ?? 0),
      flags: Array.isArray(row.flags)
        ? row.flags.filter((flag): flag is string => typeof flag === "string")
        : (known.flags ?? []),
    };
    saveCatalogItems(db, [item]);
    return item;
  } catch {
    return known;
  }
}

async function wikiGet(url: string) {
  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: {
        accept: "application/json",
        "user-agent": "gw2insight/0.1 (local inventory lookup)",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}
