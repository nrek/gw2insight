import assert from "node:assert/strict";
import test from "node:test";
import {
  baseHealth,
  characterStats,
  compareStats,
  formatStat,
  primaryBase,
  replaceAccessory,
  type StatPiece,
} from "../lib/character-stats";

test("the reference fixture matches the wiki formulas", () => {
  assert.equal(primaryBase(80), 1000);
  assert.equal(primaryBase(1), 37);
  assert.equal(baseHealth("Revenant", 80), 5922);
  assert.equal(baseHealth("Warrior", 80), 9212);
  assert.equal(baseHealth("Elementalist", 80), 1645);
  const sheet = characterStats({
    level: 80,
    profession: "Revenant",
    weaponSet: "land-a",
    pieces: [
      piece(
        "Helm",
        {
          Toughness: 669,
          Vitality: 669,
          Precision: 794,
          Ferocity: 805,
          Concentration: 633,
          Expertise: 633,
        },
        1271,
      ),
    ],
  });
  const stat = (id: string) => sheet.rows.flat().find((row) => row?.id === id);
  assert.equal(stat("Toughness")?.value, 1669);
  assert.equal(stat("Armor")?.value, 2940);
  assert.equal(stat("Health")?.value, 22612);
  assert.equal(stat("Precision")?.value, 1794);
  assert.ok(Math.abs((stat("CriticalChance")?.value ?? 0) - (5 + 794 / 21)) < 1e-9);
  assert.equal(formatStat("percent", stat("CriticalChance")?.value ?? 0), "42.8%");
  assert.equal(formatStat("percent", stat("CriticalDamage")?.value ?? 0), "203.6%");
  assert.equal(formatStat("percent", stat("BoonDuration")?.value ?? 0), "42.2%");
  assert.equal(formatStat("percent", stat("ConditionDuration")?.value ?? 0), "42.2%");
});

test("a missing defense stays unknown and the inactive weapon set stays out", () => {
  const pieces = [
    piece("Helm", { Power: 10 }, null, "Helm"),
    piece("WeaponB1", { Power: 100 }, 0, "Sword"),
    piece("WeaponA2", { Power: 4 }, 0, "Sword"),
  ];
  const land = characterStats({ level: 80, profession: "Revenant", weaponSet: "land-a", pieces });
  const other = characterStats({ level: 80, profession: "Revenant", weaponSet: "land-b", pieces });
  const armor = land.rows.flat().find((row) => row?.id === "Armor");
  const power = land.rows.flat().find((row) => row?.id === "Power");
  assert.equal(armor?.value, null);
  assert.match(armor?.parts.find((part) => part.label === "Defense")?.missing ?? "", /Helm/);
  assert.equal(power?.value, 1014);
  assert.equal(other.rows.flat().find((row) => row?.id === "Power")?.value, 1110);
});

test("an accessory swap and an infusion swap move health, duration, and agony", () => {
  const pieces = [
    piece("Accessory1", { Vitality: 100, ConditionDuration: 633 }, 0, "Accessory"),
    piece("Ring1", {}, 0, "Ring", [
      { name: "+5 Agony Infusion", attributes: { AgonyResistance: 5, Expertise: 15 } },
    ]),
  ];
  const before = characterStats({ level: 80, profession: "Revenant", weaponSet: "land-a", pieces });
  const vitality = replaceAccessory(pieces, "Accessory1", {
    name: "Spare",
    attributes: { Vitality: 50, ConditionDuration: 600 },
    defense: 0,
  });
  const afterVitality = characterStats({
    level: 80,
    profession: "Revenant",
    weaponSet: "land-a",
    pieces: vitality,
  });
  const infusion = pieces.map((entry) =>
    entry.slot === "Ring1"
      ? {
          ...entry,
          children: [
            { name: "+9 Agony Infusion", attributes: { AgonyResistance: 9, Expertise: 40 } },
          ],
        }
      : entry,
  );
  const afterInfusion = characterStats({
    level: 80,
    profession: "Revenant",
    weaponSet: "land-a",
    pieces: infusion,
  });
  const health = compareStats(before, afterVitality).find((row) => row.id === "Health");
  const duration = compareStats(before, afterVitality).find(
    (row) => row.id === "ConditionDuration",
  );
  const agony = compareStats(before, afterInfusion).find((row) => row.id === "AgonyResistance");
  assert.equal(health?.before, "16,922");
  assert.equal(health?.after, "16,422");
  assert.equal(health?.delta, "-500");
  assert.equal(
    duration?.before,
    formatStat(
      "percent",
      before.rows.flat().find((row) => row?.id === "ConditionDuration")?.value ?? 0,
    ),
  );
  assert.equal(duration?.delta, "-2.2 percentage points");
  assert.equal(agony?.before, "5");
  assert.equal(agony?.after, "9");
  assert.equal(compareStats(before, before).length, 0);
});

function piece(
  slot: string,
  attributes: Record<string, number> | null,
  defense: number | null,
  detailType: string | null = "Helm",
  children: StatPiece["children"] = [],
): StatPiece {
  return { slot, name: slot, attributes, defense, detailType, children };
}
