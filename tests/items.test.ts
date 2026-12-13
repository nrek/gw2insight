import assert from "node:assert/strict";
import test from "node:test";
import { splitCoins, stackValue } from "../lib/coins";
import { filterByName, sortItems } from "../lib/inventory-list";
import { itemMethod } from "../lib/needs";
import { unitCost, unitWorth } from "../lib/prices";
import { gatheredPages, limitedRegions, regionsInGuide, wikitextOf } from "../lib/regions";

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
