import { buildGuide, hallSnapshot } from "./hall-guide";
import type { AchievementProgress } from "@/lib/collections";

export const ORIGINAL_HALL_IDS = [111, 112, 113, 114, 115, 116, 117, 118, 119, 120, 141];

const LEVEL_TARGET = 80;
const MINI_TARGET = 400;
const ARMOR_TARGET = 1;
const WEAPON_TARGET = 1;
const WEAPON_SET_TARGET = 3;

export type HallCategory = {
  id: number;
  name: string;
  achievements: number[];
};

export type HallObjective = {
  id: string;
  title: string;
  status: "done" | "open" | "unknown";
  remaining: number | null;
  detail: string;
};

export type HallFocus = {
  characterName: string | null;
  guide: ReturnType<typeof buildGuide>;
  originalDone: number | null;
  originalTotal: number;
  measurableDone: number;
  measurableTotal: number;
  newerDone: number;
  newerTotal: number;
  shortWins: HallObjective[];
  unknown: HallObjective[];
  note: string;
};

export function hallCategories(
  payload: unknown,
  ids = hallSnapshot.map((c) => c.id),
): HallCategory[] {
  if (!Array.isArray(payload)) return [];
  const found: HallCategory[] = [];
  for (const entry of payload) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== "number" || typeof row.name !== "string") continue;
    if (!ids.includes(row.id) && !/hall of monuments/i.test(row.name)) continue;
    if (!Array.isArray(row.achievements)) continue;
    found.push({
      id: row.id,
      name: row.name,
      achievements: row.achievements
        .map((item) => (typeof item === "object" && item ? item.id : item))
        .filter((id): id is number => typeof id === "number"),
    });
  }
  return found;
}

export function parseArmory(payload: unknown): { id: number; count: number }[] | null {
  if (!Array.isArray(payload)) return null;
  const rows = [];
  for (const entry of payload) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== "number" || typeof row.count !== "number") continue;
    rows.push({ id: row.id, count: row.count });
  }
  return rows;
}

export function parseMiniCount(payload: unknown): number | null {
  if (!Array.isArray(payload)) return null;
  return payload.filter((id) => typeof id === "number").length;
}

export function buildHallFocus(input: {
  characterName: string | null;
  level: number | null;
  categories: HallCategory[];
  progress: AchievementProgress[] | null;
  armory: { id: number; count: number }[] | null;
  itemTypes: Map<number, string>;
  miniCount: number | null;
  names: Map<number, string>;
}): HallFocus {
  const published = input.categories.flatMap((category) => category.achievements);
  const originalIds = published.filter((id) => ORIGINAL_HALL_IDS.includes(id));
  const newerIds = published.filter((id) => !ORIGINAL_HALL_IDS.includes(id));
  const progress = new Map((input.progress ?? []).map((row) => [row.id, row]));
  const names = input.names;

  const originalDone =
    input.categories.length === 0 || !input.progress
      ? null
      : originalIds.filter((id) => progress.get(id)?.done === true).length;

  const newer = newerIds.map((id) =>
    objectiveFromAchievement(id, progress.get(id) ?? null, names.get(id) ?? null),
  );
  const claimed = new Set<string>();
  const inferred: HallObjective[] = [];

  inferred.push(
    takeMatching(newer, /level 80/i, claimed) ?? levelObjective(input.characterName, input.level),
  );

  const gear = gearCounts(input.armory, input.itemTypes);
  inferred.push(takeMatching(newer, /legendary armor/i, claimed) ?? armorObjective(gear));
  inferred.push(
    takeMatching(newer, /triple|three unique/i, claimed) ??
      weaponObjective(
        "legendary-weapons-3",
        "Legendary Weapon Triple Threat",
        WEAPON_SET_TARGET,
        gear,
      ),
  );
  inferred.push(
    takeMatching(newer, /legendary weapon/i, claimed) ??
      weaponObjective("legendary-weapon", "Legendary Weapon Owner", WEAPON_TARGET, gear),
  );

  inferred.push(takeMatching(newer, /miniature/i, claimed) ?? miniObjective(input.miniCount));
  inferred.push(
    takeMatching(newer, /vista/i, claimed) ??
      unknownObjective(
        "vistas",
        "Map Completion: Vistas Discovered",
        "Vista progress is not on the character record. The preview asks for 100 vistas on one character.",
      ),
  );
  inferred.push(
    takeMatching(newer, /map completion/i, claimed) ??
      unknownObjective(
        "map-completion",
        "Core Tyria map completion",
        "Map completion is not on the character record.",
      ),
  );
  inferred.push(
    takeMatching(newer, /yakslapper/i, claimed) ??
      unknownObjective(
        "yakslapper",
        "Yakslapper",
        "Supply-caravan kills are not on the character record.",
      ),
  );

  for (const row of newer) {
    if (!claimed.has(row.id)) inferred.push(row);
  }

  const known = inferred.filter((row) => row.status !== "unknown");
  const shortWins = known
    .filter((row) => row.status === "open")
    .sort((a, b) => (a.remaining ?? 0) - (b.remaining ?? 0) || a.title.localeCompare(b.title));

  const newerDone = newer.filter((row) => row.status === "done").length;

  return {
    characterName: input.characterName,
    guide: buildGuide(input.categories, progress, names),
    originalDone,
    originalTotal: originalIds.length,
    measurableDone: known.filter((row) => row.status === "done").length,
    measurableTotal: known.length,
    newerDone,
    newerTotal: newer.length,
    shortWins,
    unknown: inferred.filter((row) => row.status === "unknown"),
    note:
      newer.length === 0
        ? "The public Hall of Monuments category is still the original eleven titles. Monument weapons, homestead decorations, and the Prismatic armor set are not in that category."
        : "New Hall achievements are in the public category. Short wins use those records when a name matches, and the character record otherwise.",
  };
}

function objectiveFromAchievement(
  id: number,
  row: AchievementProgress | null,
  name: string | null,
): HallObjective {
  const title = name ?? `Achievement ${id}`;
  if (!row) {
    return {
      id: `achievement-${id}`,
      title,
      status: "unknown",
      remaining: null,
      detail: "No progress is stored for this achievement.",
    };
  }
  if (row.done)
    return { id: `achievement-${id}`, title, status: "done", remaining: 0, detail: "Done." };
  if (row.current != null && row.max != null) {
    const remaining = Math.max(0, row.max - row.current);
    return {
      id: `achievement-${id}`,
      title,
      status: remaining === 0 ? "done" : "open",
      remaining,
      detail: `${row.current} of ${row.max}.`,
    };
  }
  return {
    id: `achievement-${id}`,
    title,
    status: "open",
    remaining: 1,
    detail: "Started, with no count on the account record.",
  };
}

function takeMatching(rows: HallObjective[], pattern: RegExp, claimed: Set<string>) {
  const found = rows.find((row) => !claimed.has(row.id) && pattern.test(row.title));
  if (!found) return null;
  claimed.add(found.id);
  return found;
}

function levelObjective(name: string | null, level: number | null): HallObjective {
  if (level == null) {
    return unknownObjective(
      "level-80",
      "Reach level 80",
      "The selected character's level is not in the snapshot.",
    );
  }
  const who = name ?? "This character";
  if (level >= LEVEL_TARGET) {
    return {
      id: "level-80",
      title: "Reach level 80",
      status: "done",
      remaining: 0,
      detail: `${who} is level ${level}.`,
    };
  }
  return {
    id: "level-80",
    title: "Reach level 80",
    status: "open",
    remaining: LEVEL_TARGET - level,
    detail: `${who} is level ${level}.`,
  };
}

function gearCounts(
  armory: { id: number; count: number }[] | null,
  itemTypes: Map<number, string>,
) {
  if (!armory) return null;
  let armor = 0;
  let weapons = 0;
  let unclassified = 0;
  for (const row of armory) {
    if (row.count <= 0) continue;
    const type = itemTypes.get(row.id);
    if (type === "Armor") armor += 1;
    else if (type === "Weapon") weapons += 1;
    else if (!type) unclassified += 1;
  }
  return { armor, weapons, unclassified };
}

function armorObjective(gear: ReturnType<typeof gearCounts>): HallObjective {
  if (!gear)
    return unknownObjective(
      "legendary-armor",
      "Legendary Armor Piece Owner",
      "The legendary armory has not been read.",
    );
  if (gear.unclassified > 0 && gear.armor < ARMOR_TARGET) {
    return unknownObjective(
      "legendary-armor",
      "Legendary Armor Piece Owner",
      "An armory item has no stored item type, so the armor count is incomplete.",
    );
  }
  const remaining = Math.max(0, ARMOR_TARGET - gear.armor);
  return {
    id: "legendary-armor",
    title: "Legendary Armor Piece Owner",
    status: remaining === 0 ? "done" : "open",
    remaining,
    detail: `${gear.armor} legendary armor ${gear.armor === 1 ? "piece" : "pieces"} bound.`,
  };
}

function weaponObjective(
  id: string,
  title: string,
  target: number,
  gear: ReturnType<typeof gearCounts>,
): HallObjective {
  if (!gear) return unknownObjective(id, title, "The legendary armory has not been read.");
  if (gear.unclassified > 0 && gear.weapons < target) {
    return unknownObjective(
      id,
      title,
      "An armory item has no stored item type, so the weapon count is incomplete.",
    );
  }
  const remaining = Math.max(0, target - gear.weapons);
  return {
    id,
    title,
    status: remaining === 0 ? "done" : "open",
    remaining,
    detail: `${gear.weapons} legendary ${gear.weapons === 1 ? "weapon" : "weapons"} bound.`,
  };
}

function miniObjective(count: number | null): HallObjective {
  if (count == null)
    return unknownObjective(
      "miniatures",
      "Miniature Aficionado",
      "Unlocked miniatures have not been read.",
    );
  const remaining = Math.max(0, MINI_TARGET - count);
  return {
    id: "miniatures",
    title: "Miniature Aficionado",
    status: remaining === 0 ? "done" : "open",
    remaining,
    detail: `${count} of ${MINI_TARGET} miniatures unlocked.`,
  };
}

function unknownObjective(id: string, title: string, detail: string): HallObjective {
  return { id, title, status: "unknown", remaining: null, detail };
}
