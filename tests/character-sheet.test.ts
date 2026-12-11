import assert from "node:assert/strict";
import test from "node:test";
import {
  LAST_LOGIN_REASON,
  characterSheet,
  characterSheets,
  colorRgb,
  emblemLayerUrl,
  formatBirthdate,
  formatCharacterAge,
  accessoryComparison,
  formatDurationPercent,
  formatPlaytime,
  gearAttributeTotal,
  parseGuildIdentity,
  presentGearStats,
  swapAttributeTotals,
} from "../lib/character-sheet";
import { className } from "../lib/character-display";

test("a character sheet keeps the snapshot facts and leaves last login to ArenaNet", () => {
  const sheet = characterSheet({
    name: "Enwrek",
    race: "Human",
    profession: "Revenant",
    level: 80,
    guild: "guild-1",
    age: 886388,
    created: "2026-01-31T02:28:00Z",
    crafting: [{ discipline: "Armorsmith", rating: 40, active: true }],
    specializations: { pve: [{ id: 3 }, { id: 63 }] },
    equipment: [
      { slot: "Helm", id: 1, upgrades: [9], stats: { attributes: { Power: 20 } } },
      { slot: "WeaponA1", id: 2, upgrades: [8], infusions: [7] },
      { slot: "WeaponB1", id: 3, stats: { attributes: { Power: 100 } } },
    ],
  });
  assert.ok(sheet);
  assert.equal(sheet.level, 80);
  assert.equal(sheet.race, "Human");
  assert.equal(sheet.guildId, "guild-1");
  assert.equal(formatPlaytime(sheet.ageSeconds ?? 0), "246 hours 13 minutes");
  assert.equal(formatBirthdate(sheet.created ?? ""), "Jan 30, 2026, 6:28 PM");
  assert.equal(
    formatCharacterAge(sheet.created ?? "", new Date("2026-12-06T19:00:00Z")),
    "10 months 5 days",
  );
  assert.deepEqual(sheet.specializationIds, [3, 63]);
  assert.equal(sheet.crafting?.[0].rating, 40);
  assert.equal(LAST_LOGIN_REASON, "Not provided by ArenaNet.");
  const details = new Map<number, Record<string, number>>([
    [8, { Precision: 5 }],
    [7, { Ferocity: 4 }],
    [3, { Power: 100 }],
  ]);
  const total = gearAttributeTotal(sheet.equipment, details);
  assert.equal(total.Power, 20);
  assert.equal(total.Precision, 5);
  assert.equal(total.Ferocity, 4);
  assert.equal(
    characterSheets([
      { name: "Novice", level: 10 },
      { name: "Enwrek", level: 80 },
    ])[0].name,
    "Enwrek",
  );
});

test("an elite specialization names the class and a guild emblem can be read", () => {
  const specs = new Map([
    [3, { name: "Invocation", elite: false }],
    [63, { name: "Renegade", elite: true }],
  ]);
  assert.equal(className("Revenant", [3, 63], specs), "Renegade");
  assert.equal(className("Revenant", [3], specs), "Revenant");
  const guild = parseGuildIdentity({
    id: "guild-1",
    name: "Lost Adventurers",
    tag: "LSAD",
    emblem: { background: { id: 4, colors: [10] }, foreground: { id: 5, colors: [11, 12] } },
  });
  assert.equal(guild?.tag, "LSAD");
  assert.equal(guild?.backgroundId, 4);
  assert.equal(guild?.foregroundColorId, 11);
  assert.equal(
    emblemLayerUrl({ layers: ["https://render.example/a.png"] }),
    "https://render.example/a.png",
  );
  assert.deepEqual(colorRgb({ cloth: { rgb: [1, 2, 3] } }), [1, 2, 3]);
});

test("594 duration points are concentration and expertise, and 39.6 percent from the attribute alone", () => {
  assert.equal(formatDurationPercent(594), "39.6");
  const rows = presentGearStats({
    Power: 630,
    BoonDuration: 594,
    ConditionDuration: 594,
    AgonyResistance: 28,
  });
  assert.equal(rows.find((row) => row.key === "Concentration")?.value, "594");
  assert.equal(rows.find((row) => row.key === "Expertise")?.value, "594");
  assert.equal(rows.find((row) => row.key === "BoonDuration")?.value, "39.6%");
  assert.equal(rows.find((row) => row.key === "ConditionDuration")?.value, "39.6%");
  assert.equal(
    rows.find((row) => row.label === "Boon Duration"),
    undefined,
  );
  assert.equal(rows.find((row) => row.key === "AgonyResistance")?.value, "28");
  const after = swapAttributeTotals(
    { BoonDuration: 594, ConditionDuration: 594 },
    { BoonDuration: 50, ConditionDuration: 50 },
    {},
  );
  const delta = accessoryComparison({ BoonDuration: 594, ConditionDuration: 594 }, after);
  assert.equal(delta.find((row) => row.key === "BoonDuration")?.before, "39.6%");
  assert.equal(delta.find((row) => row.key === "BoonDuration")?.after, "36.3%");
  assert.match(delta.find((row) => row.key === "BoonDuration")?.delta ?? "", /percentage points/);
});
