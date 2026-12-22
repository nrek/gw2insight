import type { DatabaseSync } from "node:sqlite";
import { SIM_CHARACTER, SIM_PREFIX } from "./constants";
import { canSimulate } from "./simulation";
import { ProfileError } from "./errors";
import { readTracks } from "./mastery-needs";
import { saveSnapshot, type SnapshotResource } from "./snapshots";
import { loadCollectionDefinitions, loadMountRoutes } from "./progression";
import currencies from "./generated/currencies.json";
import market from "./generated/marketplace-tp.json";

const created = "2012-08-28T12:00:00Z";
const gear = {
  Helm: 10684,
  Shoulders: 10509,
  Coat: 10635,
  Gloves: 10614,
  Leggings: 10544,
  Boots: 10579,
  WeaponA1: 30703,
  WeaponB1: 30699,
  WeaponB2: 30696,
  Backpack: 77474,
  Accessory1: 13459,
  Accessory2: 13459,
  Amulet: 13501,
  Ring1: 13417,
  Ring2: 13417,
  Relic: 100916,
  WeaponAquaticA: 15559,
  WeaponAquaticB: 13990,
};
const legendary = [30703, 30704, 30699, 30696, 30684, 30698, 30690, 30686, 77474];
const disciplines = [
  "Armorsmith",
  "Weaponsmith",
  "Huntsman",
  "Artificer",
  "Leatherworker",
  "Tailor",
  "Chef",
  "Jeweler",
  "Scribe",
];
const materials = [
  19697, 19699, 19702, 19701, 19700, 19703, 19698, 19680, 19683, 19684, 19685, 19704, 19721, 19737,
  19739, 19746, 24277, 24289, 24295, 24283, 24300, 24306, 24358, 24351,
];
const balances: Record<number, number> = {
  1: 82457316,
  2: 9862400,
  3: 1240,
  4: 3820,
  15: 18570,
  18: 1090,
  23: 5821,
  61: 37500,
  63: 1075,
  68: 19420,
};

export function seedVeteran(db: DatabaseSync, owner: string) {
  if (!canSimulate(db, owner))
    throw new ProfileError("Simulation unavailable for this account.", 403);
  const id = SIM_PREFIX + owner;
  const now = new Date().toISOString();
  const tracks = readTracks(db, id);
  const totals = new Map<string, number>();
  for (const track of tracks)
    totals.set(
      track.region,
      (totals.get(track.region) ?? 0) + track.costs.reduce((a, b) => a + b, 0),
    );
  const recipes = db
    .prepare(
      "SELECT DISTINCT recipe_id FROM discipline_goal_recipes WHERE recipe_id>0 AND min_rating<475 ORDER BY recipe_id",
    )
    .all()
    .map((r) => Number(r.recipe_id))
    .filter((n) => n % 9 !== 0);
  const crafting = disciplines.map((discipline, i) => ({
    discipline,
    rating: (i >= 7 ? 400 : 500) - [2, 5, 1, 7, 4, 3, 6, 2, 4][i],
    active: true,
  }));
  const equipment = Object.entries(gear).map(([slot, id]) => ({ slot, id, binding: "Account" }));
  const catalog = market.rows as [number, string, string, string | null, string | null, number][];
  const stock = new Set(materials);
  for (const row of db
    .prepare(
      "SELECT id FROM catalog_items WHERE item_type='CraftingMaterial' ORDER BY id LIMIT 450",
    )
    .all())
    stock.add(Number(row.id));
  for (const [item, name] of catalog) {
    if (stock.size >= 420) break;
    if (
      /(?: Ore| Ingot| Plank| Log| Leather Section| Cloth Scrap| Leather Square| Totem| Fang| Claw| Scale| Venom Sac| Lodestone)$|^(?:Vial of .* Blood|Pile of .* Dust|Bolt of .*|Glob of .*|[A-Za-z]+ Core)$/.test(
        name,
      )
    )
      stock.add(item);
  }
  const bags = [
    {
      id: 8932,
      size: 20,
      inventory: [
        19685, 19721, 24277, 24358, 24351, 24289, 24295, 24283, 24300, 24306, 19737, 19976,
      ].map((id, i) => ({ id, count: 230 - i * 7 })),
    },
  ];
  const character = {
    name: SIM_CHARACTER,
    profession: "Guardian",
    level: 80,
    race: "Human",
    gender: "Female",
    created,
    age: 44827200,
    deaths: 2918,
    crafting,
    recipes,
    bags,
    equipment,
    equipment_tabs: [{ tab: 1, name: "Legendary Vanguard", is_active: true, equipment }],
    active_equipment_tab: 1,
  };
  const definitions = loadCollectionDefinitions(db)
    .filter((d) => d.bits.length >= 3)
    .sort((a, b) => a.id - b.id);
  const achievements = definitions.slice(0, 240).map((d, i) => {
    const max = d.bits.length,
      current = i < 3 ? max - 1 : max;
    return {
      id: d.id,
      done: current === max,
      current,
      max,
      bits: Array.from({ length: current }, (_, i) => i),
    };
  });
  const vault = (weekly: boolean) => ({
    meta_progress_current: weekly ? 5 : 3,
    objectives: (weekly
      ? ["Complete 10 events", "Complete 3 fractals", "Defeat 100 enemies"]
      : ["Gather 10 resources", "Complete an event"]
    ).map((title, i) => ({
      id: (weekly ? 300 : 200) + i,
      title,
      track: "PvE",
      acclaim: weekly ? 50 : 10,
      progress_current: (weekly ? [8, 2, 86] : [8, 0])[i],
      progress_complete: (weekly ? [10, 3, 100] : [10, 1])[i],
      claimed: false,
    })),
  });
  const payloads: Partial<Record<SnapshotResource, unknown>> = {
    account: {
      id,
      name: "Veteran simulation",
      created,
      age: 44827200,
      access: [
        "GuildWars2",
        "HeartOfThorns",
        "PathOfFire",
        "EndOfDragons",
        "SecretsOfTheObscure",
        "JanthirWilds",
      ],
      fractal_level: 100,
      wvw_rank: 3742,
      mastery_level: [...totals.values()].reduce((a, b) => a + b, 0),
      daily_ap: 15000,
      monthly_ap: 0,
    },
    characters: [character],
    recipes,
    achievements,
    vault_daily: vault(false),
    vault_weekly: vault(true),
    wallet: currencies.definitions
      .filter((c) => c.name)
      .map((c) => ({ id: c.id, value: balances[c.id] ?? 350 + ((c.id * 127) % 5100) })),
    materials: [...stock].map((id) => ({ id, count: 500 + ((id * 73) % 1950) })),
    bank: [
      19976, 19721, 19737, 19739, 19684, 19746, 24358, 24351, 24277, 24289, 24295, 24283, 24300,
      24306,
    ].flatMap((id) => Array.from({ length: 5 }, () => ({ id, count: 250 }))),
    shared: [
      { id: 44602, count: 1 },
      { id: 49099, count: 1 },
    ],
    legendaryarmory: legendary.map((id) => ({ id, count: 1 })),
    mount_types: loadMountRoutes(db).map((m) => m.id),
    account_masteries: tracks.map((t) => ({ id: t.id, level: t.costs.length })),
    mastery_points: {
      totals: [...totals].map(([region, spent], i) => ({
        region,
        spent,
        earned: spent + 15 + i * 3,
      })),
    },
  };
  db.exec("SAVEPOINT veteran_seed");
  try {
    db.prepare(
      "INSERT INTO profiles(id,name,permissions,created_at,simulation_owner) VALUES (?,?,?,?,?) ON CONFLICT(id) DO NOTHING",
    ).run(
      id,
      "Veteran · " + owner,
      JSON.stringify([
        "account",
        "characters",
        "progression",
        "inventories",
        "builds",
        "unlocks",
        "wallet",
      ]),
      now,
      owner,
    );
    const save = db.prepare(
      "INSERT OR IGNORE INTO catalog_items(id,name,icon,rarity,fetched_at) VALUES(?,?,?,?,?)",
    );
    const equipmentIds = new Set([
      ...equipment.map((piece) => piece.id),
      ...bags[0].inventory.map((slot) => slot.id),
    ]);
    for (const [item, name, , icon, rarity] of catalog)
      if (stock.has(item) || equipmentIds.has(item)) save.run(item, name, icon, rarity, now);
    for (const [resource, payload] of Object.entries(payloads))
      saveSnapshot(db, id, resource as SnapshotResource, { ok: true, payload }, now);
    db.exec("RELEASE veteran_seed");
  } catch (error) {
    db.exec("ROLLBACK TO veteran_seed; RELEASE veteran_seed");
    throw error;
  }
  return id;
}
