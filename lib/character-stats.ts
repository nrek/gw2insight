export type WeaponSet = "land-a" | "land-b" | "aquatic";

export type StatId =
  | "Power"
  | "Toughness"
  | "Armor"
  | "Vitality"
  | "Health"
  | "Precision"
  | "CriticalChance"
  | "Ferocity"
  | "CriticalDamage"
  | "ConditionDamage"
  | "Healing"
  | "Concentration"
  | "BoonDuration"
  | "Expertise"
  | "ConditionDuration"
  | "AgonyResistance";

export type StatPart = {
  label: string;
  value: number | null;
  missing: string | null;
};

export type CharacterStat = {
  id: StatId;
  label: string;
  icon: string;
  kind: "points" | "percent";
  value: number | null;
  parts: StatPart[];
};

export type CharacterStatSheet = {
  weaponSet: WeaponSet;
  rows: Array<[CharacterStat, CharacterStat | null]>;
};

export type StatPiece = {
  slot: string;
  name: string;
  attributes: Record<string, number> | null;
  defense: number | null;
  detailType: string | null;
  children: Array<{ name: string; attributes: Record<string, number> | null }>;
};

const LAND_ARMOR = ["Helm", "Shoulders", "Coat", "Gloves", "Leggings", "Boots"];
const ACCESSORIES = ["Backpack", "Accessory1", "Accessory2", "Amulet", "Ring1", "Ring2", "Relic"];

export const STAT_ICONS: Record<StatId, string> = {
  Power: "/stats/power.png",
  Toughness: "/stats/toughness.png",
  Armor: "/stats/armor.png",
  Vitality: "/stats/vitality.png",
  Health: "/stats/health.png",
  Precision: "/stats/precision.png",
  CriticalChance: "/stats/critical-chance.png",
  Ferocity: "/stats/ferocity.png",
  CriticalDamage: "/stats/critical-damage.png",
  ConditionDamage: "/stats/condition-damage.png",
  Healing: "/stats/healing-power.png",
  Concentration: "/stats/concentration.png",
  BoonDuration: "/stats/boon-duration.png",
  Expertise: "/stats/expertise.png",
  ConditionDuration: "/stats/condition-duration.png",
  AgonyResistance: "/stats/agony-resistance.png",
};

const LABELS: Record<StatId, string> = {
  Power: "Power",
  Toughness: "Toughness",
  Armor: "Armor",
  Vitality: "Vitality",
  Health: "Health",
  Precision: "Precision",
  CriticalChance: "Critical Chance",
  Ferocity: "Ferocity",
  CriticalDamage: "Critical Damage",
  ConditionDamage: "Condition Damage",
  Healing: "Healing Power",
  Concentration: "Concentration",
  BoonDuration: "Boon Duration",
  Expertise: "Expertise",
  ConditionDuration: "Condition Duration",
  AgonyResistance: "Agony Resistance",
};

const ROW_ORDER: Array<[StatId, StatId | null]> = [
  ["Power", null],
  ["Toughness", "Armor"],
  ["Vitality", "Health"],
  ["Precision", "CriticalChance"],
  ["Ferocity", "CriticalDamage"],
  ["ConditionDamage", "Healing"],
  ["Concentration", "BoonDuration"],
  ["Expertise", "ConditionDuration"],
  ["AgonyResistance", null],
];

const SET_LABEL: Record<WeaponSet, string> = {
  "land-a": "Land primary weapon set",
  "land-b": "Land secondary weapon set",
  aquatic: "Aquatic weapon set",
};

const HEAVY = new Set(["Warrior", "Necromancer"]);
const MEDIUM = new Set(["Revenant", "Engineer", "Ranger", "Mesmer"]);
const LIGHT = new Set(["Guardian", "Thief", "Elementalist"]);

export function characterStats(input: {
  level: number | null;
  profession: string | null;
  weaponSet: WeaponSet;
  pieces: StatPiece[];
}): CharacterStatSheet {
  const slots = slotsFor(input.weaponSet);
  const gear = sumGear(input.pieces, slots);
  const defense = sumDefense(input.pieces, input.weaponSet);
  const level = input.level;
  const base = level === null ? null : primaryBase(level);
  const power = add(base, gear.value.Power ?? 0, base === null || gear.missing);
  const toughness = add(base, gear.value.Toughness ?? 0, base === null || gear.missing);
  const vitality = add(base, gear.value.Vitality ?? 0, base === null || gear.missing);
  const precision = add(base, gear.value.Precision ?? 0, base === null || gear.missing);
  const ferocity = add(0, gear.value.Ferocity ?? 0, gear.missing);
  const condition = add(0, gear.value.ConditionDamage ?? 0, gear.missing);
  const healing = add(0, gear.value.Healing ?? 0, gear.missing);
  const concentration = add(0, gear.value.Concentration ?? 0, gear.missing);
  const expertise = add(0, gear.value.Expertise ?? 0, gear.missing);
  const agony = add(0, gear.value.AgonyResistance ?? 0, gear.missing);
  const healthBase =
    level === null || !input.profession ? null : baseHealth(input.profession, level);
  const health =
    vitality.value === null || healthBase === null ? null : healthBase + vitality.value * 10;
  const armor =
    toughness.value === null || defense.value === null ? null : toughness.value + defense.value;
  const critChance =
    precision.value === null || level === null
      ? null
      : capPercent(5 + (precision.value - primaryBase(level)) / precisionPerPercent(level));
  const critDamage = ferocity.value === null ? null : 150 + ferocity.value / 15;
  const boon = concentration.value === null ? null : capPercent(concentration.value / 15);
  const conditionDuration = expertise.value === null ? null : capPercent(expertise.value / 15);
  const gearMissing = gear.names.length > 0 ? gear.names.join(", ") : null;
  const levelMissing = level === null ? "Character level" : null;

  const stats = new Map<StatId, CharacterStat>();
  const put = (id: StatId, kind: "points" | "percent", value: number | null, parts: StatPart[]) => {
    stats.set(id, { id, label: LABELS[id], icon: STAT_ICONS[id], kind, value, parts });
  };
  put("Power", "points", power.value, [
    part("Base", base, levelMissing),
    part("Gear", gear.missing ? null : (gear.value.Power ?? 0), gearMissing),
  ]);
  put("Toughness", "points", toughness.value, [
    part("Base", base, levelMissing),
    part("Gear", gear.missing ? null : (gear.value.Toughness ?? 0), gearMissing),
  ]);
  put("Armor", "points", armor, [
    part("Toughness", toughness.value, toughness.value === null ? "Toughness" : null),
    part("Defense", defense.value, defense.names.length > 0 ? defense.names.join(", ") : null),
  ]);
  put("Vitality", "points", vitality.value, [
    part("Base", base, levelMissing),
    part("Gear", gear.missing ? null : (gear.value.Vitality ?? 0), gearMissing),
  ]);
  put("Health", "points", health, [
    part(
      "Base",
      healthBase,
      healthBase === null ? (input.profession ? "Character level" : "Profession") : null,
    ),
    part(
      "Vitality",
      vitality.value === null ? null : vitality.value * 10,
      vitality.value === null ? "Vitality" : null,
    ),
  ]);
  put("Precision", "points", precision.value, [
    part("Base", base, levelMissing),
    part("Gear", gear.missing ? null : (gear.value.Precision ?? 0), gearMissing),
  ]);
  put("CriticalChance", "percent", critChance, [
    part("Base", level === null ? null : 5, levelMissing),
    part(
      "Precision",
      critChance === null || level === null
        ? null
        : (precision.value! - primaryBase(level)) / precisionPerPercent(level),
      precision.value === null ? "Precision" : null,
    ),
  ]);
  put("Ferocity", "points", ferocity.value, [
    part("Gear", gear.missing ? null : (gear.value.Ferocity ?? 0), gearMissing),
  ]);
  put("CriticalDamage", "percent", critDamage, [
    part("Base", 150, null),
    part(
      "Ferocity",
      ferocity.value === null ? null : ferocity.value / 15,
      ferocity.value === null ? "Ferocity" : null,
    ),
  ]);
  put("ConditionDamage", "points", condition.value, [
    part("Gear", gear.missing ? null : (gear.value.ConditionDamage ?? 0), gearMissing),
  ]);
  put("Healing", "points", healing.value, [
    part("Gear", gear.missing ? null : (gear.value.Healing ?? 0), gearMissing),
  ]);
  put("Concentration", "points", concentration.value, [
    part("Gear", gear.missing ? null : (gear.value.Concentration ?? 0), gearMissing),
  ]);
  put("BoonDuration", "percent", boon, [
    part(
      "Concentration",
      concentration.value === null ? null : concentration.value / 15,
      concentration.value === null ? "Concentration" : null,
    ),
  ]);
  put("Expertise", "points", expertise.value, [
    part("Gear", gear.missing ? null : (gear.value.Expertise ?? 0), gearMissing),
  ]);
  put("ConditionDuration", "percent", conditionDuration, [
    part(
      "Expertise",
      expertise.value === null ? null : expertise.value / 15,
      expertise.value === null ? "Expertise" : null,
    ),
  ]);
  put("AgonyResistance", "points", agony.value, [
    part("Gear", gear.missing ? null : (gear.value.AgonyResistance ?? 0), gearMissing),
  ]);

  return {
    weaponSet: input.weaponSet,
    rows: ROW_ORDER.map(([left, right]) => [stats.get(left)!, right ? stats.get(right)! : null]),
  };
}

export function replaceAccessory(
  pieces: StatPiece[],
  slot: string,
  next: { name: string; attributes: Record<string, number>; defense: number | null },
) {
  const found = pieces.some((piece) => piece.slot === slot);
  const replacement: StatPiece = {
    slot,
    name: next.name,
    attributes: next.attributes,
    defense: next.defense,
    detailType: null,
    children: [],
  };
  if (!found) return [...pieces, replacement];
  return pieces.map((piece) => (piece.slot === slot ? replacement : piece));
}

export function compareStats(before: CharacterStatSheet, after: CharacterStatSheet) {
  const next = new Map(
    after.rows.flat().flatMap((stat) => (stat ? [[stat.id, stat] as const] : [])),
  );
  return before.rows.flat().flatMap((stat) => {
    if (!stat || stat.value === null) return [];
    const proposed = next.get(stat.id);
    if (!proposed || proposed.value === null || proposed.value === stat.value) return [];
    return [
      {
        id: stat.id,
        label: stat.label,
        before: formatStat(stat.kind, stat.value),
        after: formatStat(stat.kind, proposed.value),
        delta: formatDelta(stat.kind, proposed.value - stat.value),
      },
    ];
  });
}

export function formatStat(kind: "points" | "percent", value: number) {
  if (kind === "percent") return `${truncate1(value).toFixed(1)}%`;
  const shown = Number.isInteger(value) ? value : truncate1(value);
  return shown.toLocaleString("en-US");
}

export function formatDelta(kind: "points" | "percent", delta: number) {
  const shown = kind === "percent" || !Number.isInteger(delta) ? truncate1(delta) : delta;
  const sign = shown > 0 ? "+" : "";
  const text = kind === "percent" ? shown.toFixed(1) : shown.toLocaleString("en-US");
  return kind === "percent" ? `${sign}${text} percentage points` : `${sign}${text}`;
}

export function primaryBase(level: number) {
  let value = 37;
  for (let current = 2; current <= level; current += 1) {
    if (current <= 10) value += 7;
    else if (current % 2 === 0) value += evenPrimaryIncrease(current);
  }
  return value;
}

export function baseHealth(profession: string, level: number) {
  const gains = HEAVY.has(profession)
    ? [28, 70, 140, 210, 280]
    : MEDIUM.has(profession)
      ? [18, 45, 90, 135, 180]
      : LIGHT.has(profession)
        ? [5, 12.5, 25, 37.5, 50]
        : null;
  if (!gains) return null;
  let total = 0;
  for (let current = 1; current <= level; current += 1) total += gains[healthBand(current)];
  return total;
}

function slotsFor(set: WeaponSet) {
  const armor = set === "aquatic" ? ["HelmAquatic", ...LAND_ARMOR.slice(1)] : LAND_ARMOR;
  const weapons =
    set === "land-b"
      ? ["WeaponB1", "WeaponB2"]
      : set === "aquatic"
        ? ["WeaponAquaticA", "WeaponAquaticB"]
        : ["WeaponA1", "WeaponA2"];
  return new Set([...armor, ...weapons, ...ACCESSORIES]);
}

function sumGear(pieces: StatPiece[], slots: Set<string>) {
  const value: Record<string, number> = {};
  const names: string[] = [];
  for (const piece of pieces) {
    if (!slots.has(piece.slot)) continue;
    if (piece.attributes === null) names.push(piece.name);
    else addAttributes(value, piece.attributes);
    for (const child of piece.children) {
      if (child.attributes === null) names.push(child.name);
      else addAttributes(value, child.attributes);
    }
  }
  return { value: foldAttributes(value), missing: names.length > 0, names };
}

function sumDefense(pieces: StatPiece[], set: WeaponSet) {
  const armor = new Set(set === "aquatic" ? ["HelmAquatic", ...LAND_ARMOR.slice(1)] : LAND_ARMOR);
  const offhand = set === "land-b" ? "WeaponB2" : set === "aquatic" ? "WeaponAquaticB" : "WeaponA2";
  let value = 0;
  const names: string[] = [];
  const present = new Set(pieces.map((piece) => piece.slot));
  for (const slot of armor) {
    if (!present.has(slot)) continue;
    const piece = pieces.find((entry) => entry.slot === slot);
    if (!piece) continue;
    if (piece.defense === null) names.push(piece.name);
    else value += piece.defense;
  }
  const offhandPiece = pieces.find((piece) => piece.slot === offhand);
  if (offhandPiece && (offhandPiece.defense === null || offhandPiece.detailType === null))
    names.push(offhandPiece.name);
  else if (offhandPiece?.detailType === "Shield" && offhandPiece.defense !== null)
    value += offhandPiece.defense;
  return { value: names.length > 0 ? null : value, names };
}

function foldAttributes(source: Record<string, number>) {
  const next = { ...source };
  if (typeof next.BoonDuration === "number") {
    next.Concentration = (next.Concentration ?? 0) + next.BoonDuration;
    delete next.BoonDuration;
  }
  if (typeof next.ConditionDuration === "number") {
    next.Expertise = (next.Expertise ?? 0) + next.ConditionDuration;
    delete next.ConditionDuration;
  }
  if (typeof next.CritDamage === "number") {
    next.Ferocity = (next.Ferocity ?? 0) + next.CritDamage;
    delete next.CritDamage;
  }
  return next;
}

function addAttributes(total: Record<string, number>, source: Record<string, number>) {
  for (const [name, value] of Object.entries(source)) total[name] = (total[name] ?? 0) + value;
}

function add(base: number | null, gear: number, missing: boolean) {
  if (base === null || missing) return { value: null as number | null };
  return { value: base + gear };
}

function part(label: string, value: number | null, missing: string | null): StatPart {
  return { label, value: missing ? null : value, missing };
}

function capPercent(value: number) {
  return Math.min(100, value);
}

function truncate1(value: number) {
  const sign = value < 0 ? -1 : 1;
  return (sign * Math.trunc(Math.abs(value) * 10 + 1e-8)) / 10;
}

function evenPrimaryIncrease(level: number) {
  if (level <= 20) return 10;
  if (level <= 24) return 14;
  if (level <= 26) return 15;
  if (level <= 30) return 16;
  if (level <= 40) return 20;
  if (level <= 44) return 24;
  if (level <= 46) return 25;
  if (level <= 50) return 26;
  if (level <= 60) return 30;
  if (level <= 64) return 34;
  if (level <= 66) return 35;
  if (level <= 70) return 36;
  if (level <= 74) return 44;
  if (level <= 76) return 45;
  return 46;
}

function healthBand(level: number) {
  if (level < 20) return 0;
  if (level < 40) return 1;
  if (level < 60) return 2;
  if (level < 80) return 3;
  return 4;
}

function precisionPerPercent(level: number) {
  const steps =
    level <= 20
      ? 1.1 + (level - 1) * 0.1
      : level <= 40
        ? 3.2 + (level - 21) * 0.2
        : level <= 60
          ? 7.3 + (level - 41) * 0.3
          : 13.4 + (level - 61) * 0.4;
  return Math.round(steps * 10) / 10;
}
