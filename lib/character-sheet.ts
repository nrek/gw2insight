export const LAST_LOGIN_REASON = "Not provided by ArenaNet.";

export const ARMOR_SLOTS = ["Helm", "Shoulders", "Coat", "Gloves", "Leggings", "Boots"] as const;
export const WEAPON_SLOTS = ["WeaponA1", "WeaponA2", "WeaponB1", "WeaponB2"] as const;
export const ACCESSORY_SLOTS = [
  "Backpack",
  "Accessory1",
  "Accessory2",
  "Amulet",
  "Ring1",
  "Ring2",
  "Relic",
] as const;
export const UTILITY_SLOTS = [
  "HelmAquatic",
  "WeaponAquaticA",
  "WeaponAquaticB",
  "Sickle",
  "Axe",
  "Pick",
  "FishingRod",
] as const;

const STAT_SLOTS = new Set<string>([...ARMOR_SLOTS, "WeaponA1", "WeaponA2", ...ACCESSORY_SLOTS]);

export const SLOT_LABELS: Record<string, string> = {
  Helm: "Helm",
  Shoulders: "Shoulders",
  Coat: "Coat",
  Gloves: "Gloves",
  Leggings: "Leggings",
  Boots: "Boots",
  WeaponA1: "Primary weapon",
  WeaponA2: "Primary offhand",
  WeaponB1: "Secondary weapon",
  WeaponB2: "Secondary offhand",
  Backpack: "Back",
  Accessory1: "Earring",
  Accessory2: "Earring",
  Amulet: "Amulet",
  Ring1: "Ring",
  Ring2: "Ring",
  Relic: "Relic",
  HelmAquatic: "Aquatic helm",
  WeaponAquaticA: "Aquatic weapon",
  WeaponAquaticB: "Aquatic offhand",
  Sickle: "Sickle",
  Axe: "Axe",
  Pick: "Pick",
  FishingRod: "Fishing rod",
};

export type CraftRating = {
  discipline: string;
  rating: number;
  active: boolean;
};

export type SheetPiece = {
  slot: string;
  id: number;
  upgrades: number[];
  infusions: number[];
  stats: Record<string, number> | null;
};

export type CharacterSheet = {
  name: string;
  level: number | null;
  race: string | null;
  profession: string;
  specializationIds: number[];
  guildId: string | null;
  ageSeconds: number | null;
  created: string | null;
  crafting: CraftRating[] | null;
  equipment: SheetPiece[];
};

export type GuildIdentity = {
  id: string;
  name: string;
  tag: string;
  backgroundId: number | null;
  foregroundId: number | null;
  backgroundColorId: number | null;
  foregroundColorId: number | null;
};

export function characterSheets(payload: unknown): CharacterSheet[] {
  if (!Array.isArray(payload)) return [];
  const sheets: CharacterSheet[] = [];
  for (const entry of payload) {
    const sheet = characterSheet(entry);
    if (sheet) sheets.push(sheet);
  }
  sheets.sort((a, b) => (b.level ?? -1) - (a.level ?? -1) || a.name.localeCompare(b.name));
  return sheets;
}

export function characterSheet(entry: unknown): CharacterSheet | null {
  if (!entry || typeof entry !== "object") return null;
  const row = entry as Record<string, unknown>;
  if (typeof row.name !== "string" || !row.name.trim()) return null;
  return {
    name: row.name,
    level: typeof row.level === "number" ? row.level : null,
    race: typeof row.race === "string" && row.race.trim() ? row.race : null,
    profession:
      typeof row.profession === "string" && row.profession.trim() ? row.profession : "Unknown",
    specializationIds: specializationIds(row.specializations),
    guildId: typeof row.guild === "string" && row.guild.trim() ? row.guild : null,
    ageSeconds: typeof row.age === "number" ? row.age : null,
    created: typeof row.created === "string" && row.created.trim() ? row.created : null,
    crafting: craftingRatings(row.crafting),
    equipment: Array.isArray(row.equipment) ? row.equipment.flatMap(readPiece) : [],
  };
}

export function formatPlaytime(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  if (hours === 0) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return `${hours} hour${hours === 1 ? "" : "s"} ${minutes} minute${minutes === 1 ? "" : "s"}`;
}

export function formatDailyPlaytime(ageSeconds: number, createdIso: string, now: Date) {
  const created = new Date(createdIso).getTime();
  if (Number.isNaN(created)) return null;
  const elapsed = now.getTime() - created;
  if (elapsed <= 0) return null;
  const perDay = ageSeconds / (elapsed / 86_400_000);
  const minutes = Math.floor(perDay / 60);
  const seconds = Math.floor(perDay % 60);
  return `${minutes}m ${seconds}s per day`;
}

export function formatCharacterAge(createdIso: string, now: Date) {
  const created = new Date(createdIso);
  if (Number.isNaN(created.getTime())) return null;
  let months =
    (now.getUTCFullYear() - created.getUTCFullYear()) * 12 +
    (now.getUTCMonth() - created.getUTCMonth());
  let days = now.getUTCDate() - created.getUTCDate();
  if (days < 0) {
    months -= 1;
    days += new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).getUTCDate();
  }
  if (months < 0) {
    months = 0;
    days = 0;
  }
  const years = Math.floor(months / 12);
  const remMonths = months % 12;
  const parts: string[] = [];
  if (years > 0) parts.push(`${years} year${years === 1 ? "" : "s"}`);
  if (remMonths > 0) parts.push(`${remMonths} month${remMonths === 1 ? "" : "s"}`);
  if (years === 0) parts.push(`${days} day${days === 1 ? "" : "s"}`);
  return parts.join(" ") || "0 days";
}

export function formatBirthdate(createdIso: string, timeZone = "America/Los_Angeles") {
  const created = new Date(createdIso);
  if (Number.isNaN(created.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(created);
}

export function gearAttributeTotal(
  pieces: SheetPiece[],
  details: Map<number, Record<string, number>>,
) {
  const total: Record<string, number> = {};
  for (const piece of pieces) {
    if (!STAT_SLOTS.has(piece.slot)) continue;
    addAttributes(total, piece.stats ?? details.get(piece.id) ?? {});
    for (const id of [...piece.upgrades, ...piece.infusions])
      addAttributes(total, details.get(id) ?? {});
  }
  if (typeof total.CritDamage === "number") {
    total.Ferocity = (total.Ferocity ?? 0) + total.CritDamage;
    delete total.CritDamage;
  }
  return total;
}

export const ATTRIBUTE_ORDER = [
  "Power",
  "Toughness",
  "Vitality",
  "Precision",
  "Ferocity",
  "ConditionDamage",
  "Expertise",
  "Concentration",
  "Healing",
  "AgonyResistance",
  "BoonDuration",
  "ConditionDuration",
] as const;

export type GearStatRow = {
  key: string;
  label: string;
  value: string;
};

const POINT_STATS = [
  "Power",
  "Toughness",
  "Vitality",
  "Precision",
  "Ferocity",
  "ConditionDamage",
  "Healing",
] as const;

export function formatDurationPercent(points: number) {
  return (points / 15).toFixed(1);
}

export function presentGearStats(total: Record<string, number>): GearStatRow[] {
  const concentration = (total.Concentration ?? 0) + (total.BoonDuration ?? 0);
  const expertise = (total.Expertise ?? 0) + (total.ConditionDuration ?? 0);
  const points: Record<string, number> = {
    ...total,
    Concentration: concentration,
    Expertise: expertise,
  };
  if (typeof points.CritDamage === "number") {
    points.Ferocity = (points.Ferocity ?? 0) + points.CritDamage;
  }
  const rows: GearStatRow[] = [];
  for (const key of POINT_STATS) {
    if ((points[key] ?? 0) <= 0) continue;
    rows.push({
      key,
      label: ATTRIBUTE_LABELS[key] ?? key,
      value: points[key].toLocaleString("en-US"),
    });
  }
  if (concentration > 0) {
    rows.push({
      key: "Concentration",
      label: "Concentration",
      value: concentration.toLocaleString("en-US"),
    });
  }
  if (expertise > 0) {
    rows.push({ key: "Expertise", label: "Expertise", value: expertise.toLocaleString("en-US") });
  }
  if ((points.AgonyResistance ?? 0) > 0) {
    rows.push({
      key: "AgonyResistance",
      label: ATTRIBUTE_LABELS.AgonyResistance,
      value: points.AgonyResistance.toLocaleString("en-US"),
    });
  }
  if (concentration > 0) {
    rows.push({
      key: "BoonDuration",
      label: "Boon duration",
      value: `${formatDurationPercent(concentration)}%`,
    });
  }
  if (expertise > 0) {
    rows.push({
      key: "ConditionDuration",
      label: "Condition duration",
      value: `${formatDurationPercent(expertise)}%`,
    });
  }
  const known = new Set<string>([
    ...POINT_STATS,
    "Concentration",
    "Expertise",
    "BoonDuration",
    "ConditionDuration",
    "AgonyResistance",
    "CritDamage",
  ]);
  for (const key of Object.keys(points)
    .filter((name) => !known.has(name) && points[name] > 0)
    .sort()) {
    rows.push({
      key,
      label: ATTRIBUTE_LABELS[key] ?? key,
      value: points[key].toLocaleString("en-US"),
    });
  }
  return rows;
}

export function swapAttributeTotals(
  total: Record<string, number>,
  removed: Record<string, number>,
  added: Record<string, number>,
) {
  const next: Record<string, number> = { ...total };
  for (const [key, value] of Object.entries(removed)) next[key] = (next[key] ?? 0) - value;
  for (const [key, value] of Object.entries(added)) next[key] = (next[key] ?? 0) + value;
  for (const key of Object.keys(next)) {
    if (!next[key]) delete next[key];
  }
  return next;
}

export function accessoryComparison(before: Record<string, number>, after: Record<string, number>) {
  const left = new Map(presentGearStats(before).map((row) => [row.key, row]));
  const right = new Map(presentGearStats(after).map((row) => [row.key, row]));
  const keys = [...new Set([...left.keys(), ...right.keys()])];
  return keys.flatMap((key) => {
    const previous = left.get(key);
    const proposed = right.get(key);
    if (previous?.value === proposed?.value) return [];
    const beforeValue = previous?.value ?? "0";
    const afterValue = proposed?.value ?? "0";
    const delta =
      Number(afterValue.replace("%", "").replace(/,/g, "")) -
      Number(beforeValue.replace("%", "").replace(/,/g, ""));
    const points = key === "BoonDuration" || key === "ConditionDuration";
    const rounded = Number.isInteger(delta) ? String(delta) : delta.toFixed(1);
    return [
      {
        key,
        label: previous?.label ?? proposed?.label ?? key,
        before: beforeValue,
        after: afterValue,
        delta: `${delta > 0 ? "+" : ""}${rounded}${points ? " percentage points" : ""}`,
      },
    ];
  });
}

export const ATTRIBUTE_LABELS: Record<string, string> = {
  Power: "Power",
  Toughness: "Toughness",
  Vitality: "Vitality",
  Precision: "Precision",
  Ferocity: "Ferocity",
  ConditionDamage: "Condition Damage",
  Expertise: "Expertise",
  Concentration: "Concentration",
  Healing: "Healing Power",
  AgonyResistance: "Agony Resistance",
  BoonDuration: "Boon Duration",
  ConditionDuration: "Condition Duration",
};

export function parseGuildIdentity(data: unknown): GuildIdentity | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.name !== "string" || typeof row.tag !== "string")
    return null;
  const emblem =
    row.emblem && typeof row.emblem === "object" ? (row.emblem as Record<string, unknown>) : null;
  const background = layerIds(emblem?.background);
  const foreground = layerIds(emblem?.foreground);
  return {
    id: row.id,
    name: row.name,
    tag: row.tag,
    backgroundId: background.id,
    foregroundId: foreground.id,
    backgroundColorId: background.colorId,
    foregroundColorId: foreground.colorId,
  };
}

export function emblemLayerUrl(data: unknown) {
  if (!data || typeof data !== "object") return null;
  const layers = (data as { layers?: unknown }).layers;
  if (!Array.isArray(layers)) return null;
  const url = layers.find(
    (layer): layer is string => typeof layer === "string" && layer.trim().length > 0,
  );
  return url ?? null;
}

export function colorRgb(data: unknown): [number, number, number] | null {
  if (!data || typeof data !== "object") return null;
  const cloth = (data as { cloth?: { rgb?: unknown } }).cloth?.rgb;
  if (!Array.isArray(cloth) || cloth.length < 3) return null;
  const [red, green, blue] = cloth;
  if (typeof red !== "number" || typeof green !== "number" || typeof blue !== "number") return null;
  return [red, green, blue];
}

function layerIds(value: unknown) {
  if (!value || typeof value !== "object") return { id: null, colorId: null };
  const row = value as { id?: unknown; colors?: unknown };
  const colors = Array.isArray(row.colors)
    ? row.colors.find((id): id is number => typeof id === "number")
    : null;
  return {
    id: typeof row.id === "number" ? row.id : null,
    colorId: colors ?? null,
  };
}

function specializationIds(value: unknown) {
  const rows = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? (value as { pve?: unknown }).pve
      : null;
  if (!Array.isArray(rows)) return [];
  const ids: number[] = [];
  for (const entry of rows) {
    if (!entry || typeof entry !== "object") continue;
    const id = (entry as { id?: unknown }).id;
    if (typeof id === "number") ids.push(id);
  }
  return ids;
}

function craftingRatings(value: unknown): CraftRating[] | null {
  if (!Array.isArray(value)) return null;
  const ratings: CraftRating[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as { discipline?: unknown; rating?: unknown; active?: unknown };
    if (typeof row.discipline !== "string" || typeof row.rating !== "number") continue;
    ratings.push({ discipline: row.discipline, rating: row.rating, active: row.active === true });
  }
  return ratings;
}

function readPiece(entry: unknown): SheetPiece[] {
  if (!entry || typeof entry !== "object") return [];
  const row = entry as Record<string, unknown>;
  if (typeof row.id !== "number" || typeof row.slot !== "string") return [];
  const stats =
    row.stats && typeof row.stats === "object"
      ? (row.stats as { attributes?: unknown }).attributes
      : null;
  return [
    {
      slot: row.slot,
      id: row.id,
      upgrades: numberList(row.upgrades),
      infusions: numberList(row.infusions),
      stats: numericRecord(stats),
    },
  ];
}

function numberList(value: unknown) {
  return Array.isArray(value) ? value.filter((id): id is number => typeof id === "number") : [];
}

function numericRecord(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record: Record<string, number> = {};
  for (const [name, amount] of Object.entries(value)) {
    if (typeof amount === "number") record[name] = amount;
  }
  return Object.keys(record).length > 0 ? record : null;
}

function addAttributes(total: Record<string, number>, source: Record<string, number>) {
  for (const [name, value] of Object.entries(source)) total[name] = (total[name] ?? 0) + value;
}
