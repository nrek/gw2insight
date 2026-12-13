import type { DatabaseSync } from "node:sqlite";
import { saveCatalogItems } from "@/lib/snapshots";

export type GearPiece = {
  id: number;
  slot: string;
  upgrades: number[];
  stats: Record<string, number> | null;
};

export type GearTab = {
  tab: number;
  name: string;
  active: boolean;
  equipment: GearPiece[];
};

export type SkillSlot = {
  slot: string;
  id: number;
  name?: string;
};

export type ActiveBuild = {
  name: string;
  skills: SkillSlot[];
  legends: string[];
};

export type LoadoutPiece = {
  slot: string;
  name: string;
};

export type LoadoutTab = {
  tab: number;
  name: string;
  active: boolean;
  pieces: LoadoutPiece[];
  attributes: Record<string, number>;
};

export type LoadoutView = {
  characterName: string | null;
  profession: string | null;
  level: number | null;
  build: ActiveBuild;
  tabs: LoadoutTab[];
  note: string | null;
};

export function gearTabs(character: Record<string, unknown> | null): GearTab[] {
  const tabs = character ? character.equipment_tabs : null;
  if (Array.isArray(tabs) && tabs.length > 0) {
    return tabs.flatMap((entry, index) => {
      if (!entry || typeof entry !== "object") return [];
      const row = entry as Record<string, unknown>;
      const equipment = Array.isArray(row.equipment) ? row.equipment.flatMap(readPiece) : [];
      return [
        {
          tab: typeof row.tab === "number" ? row.tab : index,
          name: typeof row.name === "string" && row.name.trim() ? row.name : `Tab ${index + 1}`,
          active: row.is_active === true,
          equipment,
        },
      ];
    });
  }
  const equipped =
    character && Array.isArray(character.equipment) ? character.equipment.flatMap(readPiece) : [];
  if (equipped.length === 0) return [];
  return [{ tab: 0, name: "Equipped", active: true, equipment: equipped }];
}

export function activeBuild(character: Record<string, unknown> | null): ActiveBuild {
  const tabs = character ? character.build_tabs : null;
  if (Array.isArray(tabs) && tabs.length > 0) {
    const rows = tabs.filter(
      (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object",
    );
    const chosen = rows.find((row) => row.is_active === true) ?? rows[0];
    const build =
      chosen?.build && typeof chosen.build === "object"
        ? (chosen.build as Record<string, unknown>)
        : {};
    const name = typeof build.name === "string" && build.name.trim() ? build.name : "Active build";
    return { name, ...skillBar(build.skills ?? chosen?.skills) };
  }
  return { name: "Equipped build", ...skillBar(character?.skills) };
}

export function sumAttributes(parts: Record<string, number>[]) {
  const total: Record<string, number> = {};
  for (const part of parts) addAttributes(total, part);
  return total;
}

export async function loadGearItems(db: DatabaseSync, ids: number[]) {
  const unique = [...new Set(ids)];
  const facts = await itemFacts(db, unique);
  const lookup = db.prepare(
    "SELECT name, icon, rarity, item_type, description, vendor_value FROM catalog_items WHERE id = ?",
  );
  const items = new Map<
    number,
    {
      name: string;
      icon: string | null;
      rarity: string | null;
      itemType: string | null;
      description: string | null;
      vendorValue: number | null;
      attributes: Record<string, number>;
      defense: number | null;
      detailType: string | null;
    }
  >();
  for (const id of unique) {
    const row = lookup.get(id) as
      | {
          name: string;
          icon: string | null;
          rarity: string | null;
          item_type: string | null;
          description: string | null;
          vendor_value: number | null;
        }
      | undefined;
    const fact = facts.get(id);
    items.set(id, {
      name: row?.name ?? `Item ${id}`,
      icon: row?.icon ?? null,
      rarity: row?.rarity ?? null,
      itemType: row?.item_type ?? null,
      description: row?.description ?? null,
      vendorValue: row?.vendor_value ?? null,
      attributes: fact?.attributes ?? {},
      defense: fact?.defense ?? null,
      detailType: fact?.detailType ?? null,
    });
  }
  return items;
}

export async function loadoutView(
  db: DatabaseSync,
  input: {
    characterName: string | null;
    profession: string | null;
    level: number | null;
    character: Record<string, unknown> | null;
    unavailableReason?: string | null;
  },
): Promise<LoadoutView> {
  const tabs = gearTabs(input.character);
  const build = activeBuild(input.character);
  const ids = [
    ...new Set(
      tabs.flatMap((tab) => tab.equipment.flatMap((piece) => [piece.id, ...piece.upgrades])),
    ),
  ];
  const details = await itemAttributes(db, ids);
  const skills = await skillLabels(
    db,
    build.skills.map((skill) => skill.id),
  );
  const names = itemNames(db, ids);
  const activeCount = tabs.filter((tab) => tab.active).length;
  return {
    characterName: input.characterName,
    profession: input.profession,
    level: input.level,
    build: {
      ...build,
      skills: build.skills.map((skill) => ({
        ...skill,
        name: skills.get(skill.id) ?? `Skill ${skill.id}`,
      })),
    },
    tabs: tabs.map((tab) => ({
      tab: tab.tab,
      name: tab.name,
      active: tab.active || (activeCount === 0 && tab === tabs[0]),
      pieces: tab.equipment.map((piece) => ({
        slot: piece.slot,
        name: names.get(piece.id) ?? `Item ${piece.id}`,
      })),
      attributes: equipmentAttributes(tab.equipment, details),
    })),
    note: input.character
      ? tabs.length > 1
        ? null
        : "This snapshot includes the equipped set. Equipment tabs were not included."
      : (input.unavailableReason ?? "No character snapshot yet."),
  };
}

export function equipmentAttributes(
  equipment: GearPiece[],
  details: Map<number, Record<string, number>>,
) {
  return sumAttributes(equipment.map((piece) => pieceAttributes(piece, details)));
}

function pieceAttributes(piece: GearPiece, details: Map<number, Record<string, number>>) {
  const total: Record<string, number> = {};
  addAttributes(total, piece.stats ?? details.get(piece.id) ?? {});
  for (const upgrade of piece.upgrades) addAttributes(total, details.get(upgrade) ?? {});
  return total;
}

function readPiece(entry: unknown): GearPiece[] {
  if (!entry || typeof entry !== "object") return [];
  const row = entry as Record<string, unknown>;
  if (typeof row.id !== "number") return [];
  const stats =
    row.stats && typeof row.stats === "object"
      ? (row.stats as { attributes?: unknown }).attributes
      : null;
  return [
    {
      id: row.id,
      slot: typeof row.slot === "string" ? row.slot : "Slot",
      upgrades: Array.isArray(row.upgrades)
        ? row.upgrades.filter((id): id is number => typeof id === "number")
        : [],
      stats: numericRecord(stats),
    },
  ];
}

function skillBar(skills: unknown): { skills: SkillSlot[]; legends: string[] } {
  const game =
    skills && typeof skills === "object"
      ? ((skills as Record<string, unknown>).pve ?? skills)
      : null;
  if (!game || typeof game !== "object") return { skills: [], legends: [] };
  const bar = game as Record<string, unknown>;
  const slots: SkillSlot[] = [];
  if (typeof bar.heal === "number") slots.push({ slot: "Heal", id: bar.heal });
  if (Array.isArray(bar.utilities)) {
    bar.utilities.forEach((id, index) => {
      if (typeof id === "number") slots.push({ slot: `Utility ${index + 1}`, id });
    });
  }
  if (typeof bar.elite === "number") slots.push({ slot: "Elite", id: bar.elite });
  const legends = Array.isArray(bar.legends)
    ? bar.legends.filter((id): id is string => typeof id === "string")
    : [];
  return { skills: slots, legends };
}

function addAttributes(total: Record<string, number>, source: unknown) {
  if (!source || typeof source !== "object") return;
  if (Array.isArray(source)) {
    for (const entry of source) {
      if (!entry || typeof entry !== "object") continue;
      const row = entry as { attribute?: unknown; modifier?: unknown };
      if (typeof row.attribute === "string" && typeof row.modifier === "number") {
        total[row.attribute] = (total[row.attribute] ?? 0) + row.modifier;
      }
    }
    return;
  }
  for (const [name, value] of Object.entries(source)) {
    if (typeof value === "number") total[name] = (total[name] ?? 0) + value;
  }
}

function numericRecord(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record: Record<string, number> = {};
  for (const [name, amount] of Object.entries(value)) {
    if (typeof amount === "number") record[name] = amount;
  }
  return Object.keys(record).length > 0 ? record : null;
}

async function itemAttributes(db: DatabaseSync, ids: number[]) {
  const facts = await itemFacts(db, ids);
  const found = new Map<number, Record<string, number>>();
  for (const [id, fact] of facts) found.set(id, fact.attributes);
  return found;
}

async function itemFacts(db: DatabaseSync, ids: number[]) {
  const found = new Map<
    number,
    { attributes: Record<string, number>; defense: number | null; detailType: string | null }
  >();
  const lookup = db.prepare("SELECT attributes, defense, detail_type FROM item_stats WHERE id = ?");
  const missing: number[] = [];
  for (const id of ids) {
    const row = lookup.get(id) as
      { attributes: string; defense: number | null; detail_type: string | null } | undefined;
    if (!row || row.defense === null) {
      missing.push(id);
      if (row)
        found.set(id, {
          attributes: parseRecord(row.attributes),
          defense: null,
          detailType: row.detail_type,
        });
      continue;
    }
    found.set(id, {
      attributes: parseRecord(row.attributes),
      defense: row.defense,
      detailType: row.detail_type,
    });
  }
  if (missing.length === 0) return found;
  const fresh = await fetchItems(missing);
  const insert = db.prepare(
    `INSERT INTO item_stats (id, attributes, defense, detail_type)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       attributes = excluded.attributes,
       defense = excluded.defense,
       detail_type = excluded.detail_type`,
  );
  for (const item of fresh) {
    const attributes = infixAttributes(item.details);
    const gear = readGearDetails(item.details);
    found.set(item.id, { attributes, defense: gear.defense, detailType: gear.detailType });
    insert.run(item.id, JSON.stringify(attributes), gear.defense, gear.detailType);
  }
  if (fresh.length > 0) {
    saveCatalogItems(
      db,
      fresh.map((item) => ({
        id: item.id,
        name: item.name,
        icon: item.icon,
        rarity: item.rarity,
        description: item.description,
        itemType: item.itemType,
        vendorValue: item.vendorValue,
        flags: item.flags,
      })),
    );
  }
  return found;
}

function itemNames(db: DatabaseSync, ids: number[]) {
  const names = new Map<number, string>();
  const lookup = db.prepare("SELECT name FROM catalog_items WHERE id = ?");
  for (const id of ids) {
    const row = lookup.get(id) as { name: string } | undefined;
    if (row?.name) names.set(id, row.name);
  }
  return names;
}

async function skillLabels(db: DatabaseSync, ids: number[]) {
  const names = new Map<number, string>();
  const lookup = db.prepare("SELECT name FROM skill_names WHERE id = ?");
  const missing: number[] = [];
  for (const id of ids) {
    const row = lookup.get(id) as { name: string } | undefined;
    if (row?.name) names.set(id, row.name);
    else missing.push(id);
  }
  if (missing.length === 0) return names;
  try {
    const response = await fetch(`https://api.guildwars2.com/v2/skills?ids=${missing.join(",")}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return names;
    const data = (await response.json()) as unknown;
    if (!Array.isArray(data)) return names;
    const insert = db.prepare(
      "INSERT INTO skill_names (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name",
    );
    for (const entry of data) {
      if (!entry || typeof entry !== "object") continue;
      const row = entry as { id?: unknown; name?: unknown };
      if (typeof row.id !== "number" || typeof row.name !== "string") continue;
      names.set(row.id, row.name);
      insert.run(row.id, row.name);
    }
  } catch {
    return names;
  }
  return names;
}

function readGearDetails(details: unknown) {
  if (!details || typeof details !== "object")
    return { defense: 0, detailType: null as string | null };
  const row = details as { defense?: unknown; type?: unknown };
  return {
    defense: typeof row.defense === "number" ? row.defense : 0,
    detailType: typeof row.type === "string" ? row.type : null,
  };
}

function infixAttributes(details: unknown) {
  const total: Record<string, number> = {};
  if (!details || typeof details !== "object") return total;
  const infix = (details as { infix_upgrade?: { attributes?: unknown } }).infix_upgrade?.attributes;
  addAttributes(total, infix);
  return total;
}

function parseRecord(value: string) {
  try {
    const parsed = JSON.parse(value) as unknown;
    return numericRecord(parsed) ?? {};
  } catch {
    return {};
  }
}

// Marketplace items need not have appeared in this account's inventory.
export async function loadItemTraits(id: number) {
  const item = (await fetchItems([id])).find((row) => row.id === id);
  if (!item) return null;
  const details = item.details as {
    stat_choices?: unknown;
    infix_upgrade?: { buff?: { description?: unknown } };
    bonuses?: unknown;
    infusion_slots?: unknown;
    min_power?: unknown;
    max_power?: unknown;
    weight_class?: unknown;
  } | null;
  const gear = readGearDetails(details);
  const traits: string[] = [];
  if (item.level) traits.push(`Required level ${item.level}`);
  if (typeof details?.weight_class === "string") traits.push(`${details.weight_class} armor`);
  if (gear.defense) traits.push(`${gear.defense} defense`);
  if (typeof details?.min_power === "number" && typeof details.max_power === "number")
    traits.push(`Strength ${details.min_power}–${details.max_power}`);
  if (Array.isArray(details?.stat_choices) && details.stat_choices.length)
    traits.push("Selectable attributes · values depend on your selection");
  if (Array.isArray(details?.infusion_slots) && details.infusion_slots.length) {
    const count = details.infusion_slots.length;
    traits.push(`${count} infusion slot${count === 1 ? "" : "s"}`);
  }
  const buff = details?.infix_upgrade?.buff?.description;
  if (typeof buff === "string" && buff !== item.description) traits.push(buff);
  if (Array.isArray(details?.bonuses))
    for (const bonus of details.bonuses) if (typeof bonus === "string") traits.push(bonus);
  return {
    id,
    name: item.name,
    icon: item.icon,
    rarity: item.rarity,
    description: item.description,
    itemType: gear.detailType ?? item.itemType,
    attributes: infixAttributes(item.details),
    traits,
    regions: [],
  };
}

async function fetchItems(ids: number[]) {
  const items: Array<{
    id: number;
    name: string;
    icon: string | null;
    rarity: string | null;
    description: string | null;
    itemType: string | null;
    vendorValue: number;
    flags: string[];
    details: unknown;
    level: number | null;
  }> = [];
  try {
    for (let index = 0; index < ids.length; index += 100) {
      const chunk = ids.slice(index, index + 100);
      const response = await fetch(`https://api.guildwars2.com/v2/items?ids=${chunk.join(",")}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) continue;
      const data = (await response.json()) as unknown;
      if (!Array.isArray(data)) continue;
      for (const entry of data) {
        if (!entry || typeof entry !== "object") continue;
        const row = entry as Record<string, unknown>;
        if (typeof row.id !== "number" || typeof row.name !== "string") continue;
        items.push({
          id: row.id,
          name: row.name,
          icon: typeof row.icon === "string" ? row.icon : null,
          rarity: typeof row.rarity === "string" ? row.rarity : null,
          description: typeof row.description === "string" ? row.description : null,
          itemType: typeof row.type === "string" ? row.type : null,
          vendorValue: typeof row.vendor_value === "number" ? row.vendor_value : 0,
          flags: Array.isArray(row.flags)
            ? row.flags.filter((flag): flag is string => typeof flag === "string")
            : [],
          details: row.details ?? null,
          level: typeof row.level === "number" ? row.level : null,
        });
      }
    }
  } catch {
    return items;
  }
  return items;
}
