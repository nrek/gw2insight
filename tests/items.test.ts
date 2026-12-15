import assert from "node:assert/strict";
import test from "node:test";
import { splitCoins, stackValue } from "../lib/coins";
import { inventoryBags } from "../lib/holdings";
import {
  filterByName,
  sortItems,
  inventoryResults,
  inventoryPage,
  holdingTotal,
} from "../lib/inventory-list";
import { itemMethod } from "../lib/needs";
import { unitCost, unitWorth } from "../lib/prices";
import { gatheredPages, limitedRegions, regionsInGuide, wikitextOf } from "../lib/regions";

import { loadItemTraits } from "../lib/loadout";

test("Marketplace reads fixed item stats and effects without owned gear", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json([
      {
        id: 37109,
        name: "Seal of the Khan-Ur (Infused)",
        type: "Trinket",
        level: 80,
        details: {
          type: "Ring",
          infusion_slots: [{}, {}],
          infix_upgrade: {
            attributes: [{ attribute: "Precision", modifier: 67 }],
            buff: { description: "+5 Agony Resistance" },
          },
        },
      },
    ]),
  );
  const card = await loadItemTraits(37109);
  assert.equal(card?.itemType, "Ring");
  assert.deepEqual(card?.attributes, { Precision: 67 });
  assert.deepEqual(card?.traits, ["Required level 80", "2 infusion slots", "+5 Agony Resistance"]);
  assert.equal(await loadItemTraits(42), null);
});

test("Marketplace distinguishes selectable stats and unavailable items", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json([
      {
        id: 1,
        name: "Selectable",
        type: "Armor",
        details: { stat_choices: [1, 2] },
      },
    ]),
  );
  const card = await loadItemTraits(1);
  assert.deepEqual(card?.attributes, {});
  assert.match(card?.traits.join(" ") ?? "", /Selectable attributes/);
  t.mock.restoreAll();
  t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 503 }));
  assert.equal(await loadItemTraits(1), null);
});

const COPPER_GUIDE = `;[[Ascalon]]\n;[[Kryta]]\n;[[Maguuma Jungle]]\n;[[World versus World]]\n`;
const LIMITED_GUIDE = `;[[Crystal Desert]]\n* [[Domain of Vabbi]]\n;[[Crystal Desert|Desert]]\n`;

test("coins split gold, silver, and copper", () => {
  assert.deepEqual(splitCoins(1000203), { gold: 100, silver: 2, copper: 3 });
  assert.deepEqual(splitCoins(-10105), { gold: 1, silver: 1, copper: 5 });
  assert.equal(stackValue(21, 4), 84);
  assert.equal(stackValue(null, 4), null);
});

test("inventory sort keeps missing counts at the bottom", () => {
  const items = [
    { name: "B", bags: null, bank: 1, materials: 0, shared: 0, value: 5 },
    { name: "A", bags: 2, bank: 1, materials: 0, shared: 0, value: 9 },
  ];
  assert.equal(sortItems(items, "bags", "desc")[0].name, "A");
  assert.equal(sortItems(items, "bags", "asc")[0].name, "A");
  assert.deepEqual(
    filterByName(items, "b").map((item) => item.name),
    ["B"],
  );
});

test("a guide with four regions is not a limited find", () => {
  assert.deepEqual(limitedRegions(regionsInGuide(COPPER_GUIDE)), []);
  assert.deepEqual(limitedRegions(regionsInGuide(LIMITED_GUIDE)), ["Crystal Desert"]);
  assert.deepEqual(
    limitedRegions(
      regionsInGuide(
        `${LIMITED_GUIDE}\n;[[Copper Harvesting Sickle]]\n<dt><a title="Kryta" href="/wiki/Kryta">Kryta</a></dt>`,
      ),
    ),
    ["Crystal Desert", "Kryta"],
  );
});

test("gathered nodes are read from the wiki ask payload", () => {
  const pages = gatheredPages({
    query: { results: { "Rich Copper Vein#gather1": {}, "Copper Ore": {} } },
  });
  assert.deepEqual(pages, ["Rich Copper Vein", "Copper Ore"]);
  assert.equal(
    wikitextOf({ parse: { wikitext: { "*": COPPER_GUIDE } } }).includes("Ascalon"),
    true,
  );
});

test("craft outputs and recipe sheets are labeled, gathered leaves are not", () => {
  assert.equal(itemMethod(19679, "Bronze Ingot"), "craft");
  assert.equal(itemMethod(9844, "Recipe: Knight's Intricate Silk Insignia"), "purchase");
  assert.equal(itemMethod(19697, "Copper Ore"), null);
});

test("worth uses the trading-post buy price and cost uses the sell price", () => {
  const price = { buy: 20, sell: 21 };
  assert.equal(unitWorth(price, 1, []), 20);
  assert.equal(unitCost(price, 1, []), 21);
  assert.equal(unitWorth({ buy: null, sell: null }, 8, []), 8);
  assert.equal(unitWorth({ buy: null, sell: null }, 8, ["NoSell"]), 0);
});

test("inventory scopes character bags, counts shared holdings once and excludes equipment", () => {
  const { characters, missing, owners } = inventoryBags([
    { name: "Bee", bags: [null, { inventory: [{ id: 1, count: 4 }, null, { id: 2, count: 6 }] }] },
    {
      name: "Ash",
      bags: [{ inventory: [{ id: 1, count: 3 }] }, { inventory: [{ id: 1, count: 2 }] }],
      equipment: [{ id: 2, count: 3 }],
    },
    { name: "Cy" },
  ]);
  assert.deepEqual(characters, ["Ash", "Bee", "Cy"]);
  assert.deepEqual(missing, ["Cy"]);
  const items = [
    {
      name: "Copper Ore",
      owners: owners.get(1)!,
      bags: 9,
      bank: 2,
      materials: 10,
      shared: 1,
      value: 5,
    },
    {
      name: "Iron Ore",
      owners: owners.get(2)!,
      bags: 6,
      bank: 0,
      materials: 0,
      shared: 0,
      value: 4,
    },
  ];
  const ash = inventoryResults(items, "Ash", "all", " ORE ", "name", "asc");
  assert.equal(ash.length, 1);
  assert.deepEqual(ash[0].owners, [{ name: "Ash", count: 5 }]);
  assert.equal(holdingTotal(ash[0]), 18);
  const combined = inventoryResults(items, "", "all", "ore", "quantity", "desc");
  assert.deepEqual(combined.map(holdingTotal), [22, 6]);
  assert.equal(combined[0].owners.length, 2);
  assert.equal(
    combined.reduce((sum, item) => sum + holdingTotal(item) * item.value, 0),
    134,
  );
  assert.deepEqual(
    inventoryResults(items, "Bee", "bags", "", "quantity", "desc").map(holdingTotal),
    [6, 4],
  );
  assert.deepEqual(inventoryResults(items, "", "bank", "", "name", "asc").map(holdingTotal), [2]);
  assert.deepEqual(inventoryResults(items, "Cy", "bags", "", "name", "asc"), []);
});

test("inventory splits unique matches into pages of 25 and clamps after filtering", () => {
  const items = Array.from({ length: 51 }, (_, i) => i);
  assert.deepEqual(inventoryPage(items, 1).rows, items.slice(0, 25));
  assert.deepEqual(inventoryPage(items, 2).rows, items.slice(25, 50));
  assert.deepEqual(inventoryPage(items, 3).rows, [50]);
  assert.equal(inventoryPage(items.slice(0, 25), 3).page, 1);
  assert.deepEqual(inventoryPage([], 1).rows, []);
});
