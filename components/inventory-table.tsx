"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Coins } from "@/components/coins";
import { ItemTip } from "@/components/item-tip";
import {
  holdingTotal,
  inventoryPage,
  inventoryResults,
  type BagOwner,
  type InventoryLocation,
  type InventorySortKey,
} from "@/lib/inventory-list";
import { rarityFrame, rarityText } from "@/lib/rarity";

export type InventoryRow = {
  id: number;
  name: string;
  icon: string | null;
  rarity: string | null;
  description: string | null;
  itemType: string | null;
  owners: BagOwner[];
  bags: number | null;
  bank: number | null;
  materials: number | null;
  shared: number | null;
  value: number | null;
};

const locations = [
  ["all", "All locations"],
  ["bags", "Character bags"],
  ["bank", "Bank"],
  ["materials", "Materials"],
  ["shared", "Shared slots"],
] as const;

const control =
  "w-full min-w-0 rounded-md border border-line bg-ink px-3 py-2 font-normal text-paper focus:border-brass";

export function InventoryTable({
  items,
  initialQuery,
  characters,
  selected,
  missing,
  partial,
}: {
  items: InventoryRow[];
  initialQuery: string;
  characters: string[];
  selected: string;
  missing: string[];
  partial: boolean;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [character, setCharacter] = useState(selected);
  const [location, setLocation] = useState<InventoryLocation>("all");
  const [sort, setSort] = useState<InventorySortKey>("name");
  const [direction, setDirection] = useState<"asc" | "desc">("asc");
  const [requested, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const matches = useMemo(
    () => inventoryResults(items, character, location, query, sort, direction),
    [items, character, location, query, sort, direction],
  );
  const { page, pages, start, rows } = inventoryPage(matches, requested);
  const total = matches.reduce((sum, item) => sum + (item.value ?? 0) * holdingTotal(item), 0);
  const bagsVisible = location === "all" || location === "bags";
  const missingBags = bagsVisible && (character ? missing.includes(character) : missing.length > 0);

  function reset() {
    setQuery("");
    setCharacter(selected);
    setLocation("all");
    setSort("name");
    setDirection("asc");
    setPage(1);
  }

  function goTo(next: number) {
    setPage(next);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: "start" });
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <aside
        aria-label="Inventory filters"
        className="grid min-w-0 gap-4 rounded-xl border border-line bg-panel p-4 text-sm sm:grid-cols-2 lg:grid-cols-1 lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1"
      >
        <label className="grid min-w-0 gap-2 font-semibold">
          Search inventory
          <input
            type="search"
            className={control}
            placeholder="Item name"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="grid min-w-0 gap-2 font-semibold">
          Character
          <select
            className={control}
            value={character}
            onChange={(e) => {
              setCharacter(e.target.value);
              if (!bagsVisible) setLocation("bags");
              setPage(1);
            }}
          >
            <option value="">All characters</option>
            {characters.map((name) => (
              <option key={name} value={name}>
                {name}
                {name === selected ? " · Selected" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-2 font-semibold">
          Location
          <select
            className={control}
            value={location}
            onChange={(e) => {
              setLocation(e.target.value as InventoryLocation);
              if (locations.some(([id]) => id === sort)) setSort("quantity");
              setPage(1);
            }}
          >
            {locations.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          <label className="grid min-w-0 flex-1 gap-2 font-semibold">
            Sort by
            <select
              className={control}
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as InventorySortKey);
                setDirection(e.target.value === "name" ? "asc" : "desc");
                setPage(1);
              }}
            >
              <option value="name">Item name</option>
              <option value="quantity">Quantity</option>
              <option value="value">Unit value</option>
              {location === "all" &&
                locations.slice(1).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          <button
            type="button"
            className="size-11 rounded-md border border-line text-lg text-brass"
            aria-label={direction === "asc" ? "Sort descending" : "Sort ascending"}
            onClick={() => {
              setDirection(direction === "asc" ? "desc" : "asc");
              setPage(1);
            }}
          >
            {direction === "asc" ? "↑" : "↓"}
          </button>
        </div>
        <div className="col-span-full flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={reset} className="text-brass underline">
            Reset filters
          </button>
          <Link href="/workshop" className="text-brass underline">
            Workshop
          </Link>
        </div>
      </aside>
      <section
        aria-labelledby="inventory-title"
        className="min-w-0 overflow-hidden rounded-xl border border-line bg-panel lg:col-start-1 lg:row-start-1"
      >
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4">
          <h2
            id="inventory-title"
            ref={heading}
            tabIndex={-1}
            aria-live="polite"
            className="scroll-mt-24 font-display text-2xl text-paper"
          >
            {pages > 1 && (
              <>
                {start + 1}–{start + rows.length} of{" "}
              </>
            )}
            {matches.length.toLocaleString()} {matches.length === 1 ? "item" : "items"}
          </h2>
          {matches.some((item) => item.value !== null) && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-mute">
              {matches.some((item) => item.value === null) ? "Known value" : "Inventory value"}{" "}
              <Coins copper={total} />
            </p>
          )}
        </header>
        {(partial || missingBags) && (
          <p role="status" className="px-4 pb-3 text-sm text-warn">
            {missingBags
              ? character
                ? "Bag data unavailable for " + character + "."
                : "Some character bags are unavailable."
              : "Some inventory sources are unavailable or out of date."}
          </p>
        )}
        <ul className="divide-y divide-line border-t border-line">
          {rows.map((item) => (
            <InventoryEntry key={item.id} item={item} />
          ))}
        </ul>
        {!rows.length && (
          <div className="p-5 text-sm text-mute">
            <p>{items.length ? "No items match these filters." : "No synced items yet."}</p>
            {character && bagsVisible && (
              <button
                type="button"
                className="text-brass underline"
                onClick={() => {
                  setCharacter("");
                  setPage(1);
                }}
              >
                Search all characters
              </button>
            )}
          </div>
        )}
        {pages > 1 && (
          <nav
            aria-label="Inventory pages"
            className="flex flex-wrap items-center justify-center gap-3 border-t border-line p-3 text-sm"
          >
            <button
              type="button"
              className="rounded-md border border-line px-3 text-brass disabled:opacity-40"
              disabled={page === 1}
              onClick={() => goTo(page - 1)}
            >
              Previous
            </button>
            <label className="flex items-center gap-2">
              Page
              <select
                className="rounded-md border border-line bg-ink px-2 py-2"
                value={page}
                onChange={(e) => goTo(Number(e.target.value))}
              >
                {Array.from({ length: pages }, (_, i) => (
                  <option key={i + 1}>{i + 1}</option>
                ))}
              </select>{" "}
              of {pages}
            </label>
            <button
              type="button"
              className="rounded-md border border-line px-3 text-brass disabled:opacity-40"
              disabled={page === pages}
              onClick={() => goTo(page + 1)}
            >
              Next
            </button>
          </nav>
        )}
      </section>
    </div>
  );
}

function InventoryEntry({ item }: { item: InventoryRow }) {
  const count = holdingTotal(item);
  const labels = item.owners.map((owner) => owner.name + " ×" + owner.count);
  if (item.bags && !labels.length) labels.push("Bags ×" + item.bags);
  if (item.bank) labels.push("Bank ×" + item.bank);
  if (item.materials) labels.push("Materials ×" + item.materials);
  if (item.shared) labels.push("Shared ×" + item.shared);
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-canopy">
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
        <span className="flex min-w-0 items-center gap-3">
          {item.icon && (
            <img
              src={item.icon}
              alt=""
              width={40}
              height={40}
              style={rarityFrame(item.rarity)}
              className="size-10 shrink-0 rounded-sm"
            />
          )}
          <span className="min-w-0">
            <span className="block font-semibold" style={rarityText(item.rarity)}>
              {item.name}
            </span>
            <span className="block text-sm text-mute">{labels.join(" · ")}</span>
          </span>
        </span>
      </ItemTip>
      <div className="max-w-[45%] shrink-0 text-right tabular-nums">
        <p className="font-semibold text-paper">×{count.toLocaleString()}</p>
        {item.value !== null && (
          <p className="text-xs text-mute" title="Stack value">
            <Coins copper={item.value * count} />
          </p>
        )}
      </div>
    </li>
  );
}
