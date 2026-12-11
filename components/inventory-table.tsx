"use client";

import { useMemo, useState } from "react";
import { Coins } from "@/components/coins";
import { ItemTip } from "@/components/item-tip";
import { holdingTotal, filterByName, sortItems, type InventorySortKey } from "@/lib/inventory-list";
import { rarityFrame, rarityText } from "@/lib/rarity";

export type InventoryRow = {
  id: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  description: string | null;
  itemType: string | null;
  bags: number | null;
  bank: number | null;
  materials: number | null;
  shared: number | null;
  value: number | null;
};

const COLUMNS: Array<{ key: InventorySortKey; label: string }> = [
  { key: "name", label: "Item" },
  { key: "bags", label: "Bags" },
  { key: "bank", label: "Bank" },
  { key: "materials", label: "Materials" },
  { key: "shared", label: "Shared" },
  { key: "value", label: "Value" },
];

export function InventoryTable({
  items,
  initialQuery,
}: {
  items: InventoryRow[];
  initialQuery: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [sortKey, setSortKey] = useState<InventorySortKey>("name");
  const [direction, setDirection] = useState<"asc" | "desc">("asc");
  const visible = useMemo(
    () => sortItems(filterByName(items, query), sortKey, direction),
    [items, query, sortKey, direction],
  );
  const total = items.reduce((sum, item) => sum + (item.value ?? 0) * holdingTotal(item), 0);
  const priced = items.some((item) => item.value !== null);

  function countCell(value: number | null) {
    return value === null ? "—" : String(value);
  }

  function sortBy(key: InventorySortKey) {
    if (key === sortKey) {
      setDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setDirection(key === "name" ? "asc" : "desc");
  }

  return (
    <>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search items..."
        aria-label="Item search"
        className="mt-6 w-full max-w-md rounded-md border border-line bg-ink px-3 py-2 text-paper outline-none focus:border-brass"
      />
      <p className="mt-3 text-sm text-mute">
        {visible.length} item{visible.length === 1 ? "" : "s"}. A dash means that location was not
        available. Equipped gear is not counted.
      </p>
      <div className="mt-4 overflow-hidden rounded-xl border border-line">
        {priced ? (
          <p className="hidden items-center gap-2 border-b border-line bg-panel px-3 py-2 text-sm text-paper md:flex">
            Inventory value <Coins copper={total} />
          </p>
        ) : null}
        <div className="max-h-[36rem] overflow-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="sticky top-0 bg-panel text-mute">
              <tr>
                {COLUMNS.map((column) => (
                  <th
                    key={column.key}
                    className="px-3 py-2 font-medium"
                    aria-sort={
                      sortKey === column.key
                        ? direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none"
                    }
                  >
                    <button
                      type="button"
                      onClick={() => sortBy(column.key)}
                      className="inline-flex items-center gap-1 text-mute"
                    >
                      {column.label}
                      {sortKey === column.key ? (
                        <span aria-hidden>{direction === "asc" ? "▲" : "▼"}</span>
                      ) : null}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => {
                const count = holdingTotal(item);
                return (
                  <tr key={item.id} className="border-t border-line">
                    <td className="px-3 py-2 text-paper">
                      <ItemTip
                        seed={{
                          id: item.id,
                          name: item.name,
                          icon: item.icon,
                          rarity: item.rarity,
                          description: item.description,
                          itemType: item.itemType,
                          value: item.value,
                          count,
                        }}
                      >
                        <span className="flex items-center gap-2">
                          {item.icon ? (
                            <img
                              src={item.icon}
                              alt=""
                              width={28}
                              height={28}
                              style={rarityFrame(item.rarity)}
                              className="h-7 w-7"
                            />
                          ) : null}
                          <span style={rarityText(item.rarity)}>{item.name}</span>
                        </span>
                      </ItemTip>
                    </td>
                    <td className="px-3 py-2 text-fog">{countCell(item.bags)}</td>
                    <td className="px-3 py-2 text-fog">{countCell(item.bank)}</td>
                    <td className="px-3 py-2 text-fog">{countCell(item.materials)}</td>
                    <td className="px-3 py-2 text-fog">{countCell(item.shared)}</td>
                    <td className="px-3 py-2 text-fog">
                      {item.value === null ? (
                        "—"
                      ) : (
                        <>
                          <Coins copper={item.value} />
                          <span className="text-mute">
                            {" "}
                            (<Coins copper={item.value * count} />)
                          </span>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="mt-4 text-lg text-mute">No items match “{query.trim()}”.</p>
      ) : null}
    </>
  );
}
