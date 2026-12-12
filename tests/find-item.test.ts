import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase } from "../lib/db";
import { locateItem, personalCoverage, searchCatalog } from "../lib/find-item";
import type { SnapshotRow } from "../lib/snapshots";
import { searchTradingPost } from "../lib/trading-post";

const NOW = "2026-12-12T12:00:00.000Z";

test("catalog search is bounded, case-insensitive, and exact matches sort first", () => {
  const db = openDatabase(":memory:");
  const insert = db.prepare(
    "INSERT INTO catalog_items (id, name, icon, rarity, item_type, fetched_at) VALUES (?, ?, NULL, NULL, ?, ?)",
  );
  insert.run(1, "Mystic Coin", "Trophy", NOW);
  insert.run(2, "Bag of Mystic Coins", "Container", NOW);
  assert.deepEqual(
    searchCatalog(db, "mystic coin").map((row) => row.id),
    [1, 2],
  );
  db.close();
});

test("find item returns each character, equipment, and account location", () => {
  const rows: SnapshotRow[] = [
    snapshot("characters", [
      { name: "Rytlock", bags: [{ inventory: [{ id: 42, count: 3 }] }], equipment: [{ id: 42 }] },
      { name: "Caithe", bags: [{ inventory: [{ id: 42, count: 2 }] }], equipment: [] },
    ]),
    snapshot("bank", [{ id: 42, count: 4 }]),
    snapshot("materials", [{ id: 42, count: 5 }]),
    snapshot("shared", [{ id: 42, count: 1 }]),
  ];
  assert.deepEqual(
    locateItem(rows, 42)
      .filter((row) => row.quantity !== null)
      .map((row) => [row.label, row.quantity]),
    [
      ["Rytlock · Bags", 3],
      ["Rytlock · Equipped", 1],
      ["Caithe · Bags", 2],
      ["Account Bank", 4],
      ["Material Storage", 5],
      ["Shared Inventory", 1],
    ],
  );
});

test("missing storage stays unavailable instead of becoming zero", () => {
  const rows = [snapshot("characters", [])];
  const located = locateItem(rows, 42);
  assert.equal(personalCoverage(rows).complete, false);
  assert.equal(located.find((row) => row.key === "bank")?.state, "unavailable");
  assert.equal(located.find((row) => row.key === "bank")?.quantity, null);
});

test("Trading Post search returns cached quotes without inventing orders", () => {
  const db = openDatabase(":memory:");
  db.prepare(
    "INSERT INTO catalog_items (id, name, icon, rarity, item_type, fetched_at) VALUES (7, 'Ectoplasm', NULL, 'Rare', 'Trophy', ?)",
  ).run(NOW);
  db.prepare("INSERT INTO item_prices (id, buy, sell, fetched_at) VALUES (7, 123, 145, ?)").run(
    NOW,
  );
  assert.deepEqual(searchTradingPost(db, "ecto"), [
    {
      id: 7,
      name: "Ectoplasm",
      icon: null,
      rarity: "Rare",
      itemType: "Trophy",
      buy: 123,
      sell: 145,
      fetchedAt: NOW,
    },
  ]);
  db.close();
});

function snapshot(resource: SnapshotRow["resource"], payload: unknown): SnapshotRow {
  return { resource, payload, checkedAt: NOW, succeededAt: NOW, error: null };
}
