import { achievementWiki } from "./wiki";
import { weaponInputs } from "./legendary-weapons";
import type { ExploreStep } from "@/lib/explore";

const NEAR_COMPLETE = 3;
const CHECKLIST_LIMIT = 8;

export type AchievementBit = {
  type: string;
  id: number | null;
  text: string | null;
  name?: string | null;
  icon?: string | null;
};

export type AchievementDef = {
  id: number;
  name: string;
  bits: AchievementBit[];
  icon?: string | null;
  description?: string | null;
  requirement?: string | null;
  sourceUrl?: string | null;
  categories?: string[];
};

export type AchievementProgress = {
  id: number;
  done: boolean;
  current: number | null;
  max: number | null;
  bits: number[] | null;
};

export function achievementBitTitle(
  bit: AchievementBit,
  itemNames: ReadonlyMap<number, string> = new Map(),
) {
  if (bit.name?.trim()) return bit.name.trim();
  if (bit.type === "Item" && bit.id !== null) {
    const cachedName = itemNames.get(bit.id)?.trim();
    if (cachedName) return cachedName;
  }
  if (bit.text?.trim()) return bit.text.trim();
  const kind =
    bit.type === "Minipet"
      ? "Miniature"
      : bit.type === "Unknown"
        ? "Undocumented collection"
        : bit.type && bit.type !== "undefined"
          ? bit.type
          : "Collection";
  return bit.id === null ? `${kind} objective` : `${kind} objective #${bit.id}`;
}

export function parseAchievementProgress(payload: unknown): AchievementProgress[] | null {
  if (!Array.isArray(payload)) return null;
  const rows: AchievementProgress[] = [];
  for (const entry of payload) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.id !== "number") continue;
    rows.push({
      id: row.id,
      done: row.done === true,
      current: typeof row.current === "number" ? row.current : null,
      max: typeof row.max === "number" ? row.max : null,
      bits: Array.isArray(row.bits)
        ? row.bits.filter((bit): bit is number => typeof bit === "number")
        : null,
    });
  }
  return rows;
}

export function parseAchievementDef(entry: unknown): AchievementDef | null {
  if (!entry || typeof entry !== "object") return null;
  const row = entry as Record<string, unknown>;
  if (typeof row.id !== "number" || typeof row.name !== "string") return null;
  const bits = Array.isArray(row.bits)
    ? row.bits.flatMap((bit) => {
        if (!bit || typeof bit !== "object") return [];
        const record = bit as Record<string, unknown>;
        return [
          {
            // ArenaNet currently publishes a small number of empty bit objects.
            // Preserve their position so account bit indexes never shift.
            type: typeof record.type === "string" ? record.type : "Unknown",
            id: typeof record.id === "number" ? record.id : null,
            text: typeof record.text === "string" ? record.text : null,
            name: typeof record.name === "string" ? record.name : null,
            icon: typeof record.icon === "string" ? record.icon : null,
          },
        ];
      })
    : [];
  return {
    id: row.id,
    name: row.name,
    bits,
    icon: typeof row.icon === "string" ? row.icon : null,
    description: typeof row.description === "string" ? row.description : null,
    requirement: typeof row.requirement === "string" ? row.requirement : null,
    sourceUrl: typeof row.sourceUrl === "string" ? row.sourceUrl : null,
    categories: Array.isArray(row.categories)
      ? row.categories.filter((value): value is string => typeof value === "string")
      : [],
  };
}

export function nearCompleteAchievementIds(payload: unknown) {
  const rows = parseAchievementProgress(payload) ?? [];
  return rows
    .filter(
      (row) =>
        !row.done &&
        remainingCount(row, null) !== null &&
        (remainingCount(row, null) ?? 99) <= NEAR_COMPLETE &&
        (remainingCount(row, null) ?? 0) > 0,
    )
    .map((row) => row.id);
}

export function discoverCollections(input: {
  progress: unknown;
  definitions: AchievementDef[];
  itemNames: Map<number, string>;
  owned: Map<number, number>;
  inventory: "known" | "partial" | "missing";
}) {
  const rows = parseAchievementProgress(input.progress);
  if (!rows) return [];
  const defs = new Map(input.definitions.map((definition) => [definition.id, definition]));
  const found = [];
  for (const row of rows) {
    if (row.done) continue;
    const definition = defs.get(row.id) ?? null;
    // Account achievements include every achievement family. Only rows that
    // joined the public collection catalog belong on this collection surface.
    if (!definition) continue;
    const card = collectionCard(row, definition, input);
    if (card) found.push(card);
  }
  return found
    .sort((a, b) => (a.remainingWork ?? 0) - (b.remainingWork ?? 0) || a.name.localeCompare(b.name))
    .slice(0, 5);
}

export function collectionCard(
  row: AchievementProgress,
  definition: AchievementDef | null,
  input: {
    itemNames: Map<number, string>;
    owned: Map<number, number>;
    inventory: "known" | "partial" | "missing";
  },
  limit = NEAR_COMPLETE,
) {
  const namedBits = definition && definition.bits.length > 0 && row.bits !== null;
  if (namedBits && definition) {
    const missing = definition.bits
      .map((bit, index) => ({ bit, index }))
      .filter((entry) => !row.bits!.includes(entry.index));
    if (missing.length === 0 || missing.length > limit) return null;
    const inStorage = ({ bit }: (typeof missing)[number]) =>
      input.inventory === "known" &&
      bit.type === "Item" &&
      bit.id !== null &&
      (input.owned.get(bit.id) ?? 0) > 0;
    missing.sort((a, b) => Number(inStorage(b)) - Number(inStorage(a)));
    const steps = missing
      .slice(0, limit === Infinity ? missing.length : CHECKLIST_LIMIT)
      .map((entry, index) => ({
        ...bitStep(entry.bit, input, index === 0),
        objectiveIndex: entry.index,
      }));
    const ownedUncredited = inStorage(missing[0]);
    const result = card(
      row.id,
      definition.name,
      missing.length,
      steps[0]?.title ?? "Unknown",
      steps,
      row.bits!.length === 0,
    );
    return {
      ...result,
      wiki: achievementWiki(definition.name, definition.sourceUrl),
      requirement: definition.requirement?.replace(/<[^>]+>/g, "").trim(),
      browseOnly: missing.some(
        ({ bit }) => bit.type === "Item" && bit.id !== null && weaponInputs.has(bit.id),
      ),
      ownedUncredited,
      why: ownedUncredited
        ? result.why + " The next item is in storage but still needs credit."
        : result.why,
    };
  }
  const remaining = remainingCount(row, definition);
  if (remaining === null || remaining <= 0 || remaining > limit) return null;
  const requirement = definition?.requirement?.replace(/<[^>]+>/g, "").trim();
  const current = row.current ?? 0;
  const max = row.max ?? current + remaining;
  return {
    ...card(
      row.id,
      definition?.name ?? `Collection ${row.id}`,
      remaining,
      requirement || "Unknown",
      [
        {
          group: "Do now",
          title: requirement || "Entries are not listed",
          detail: `${current} of ${max} recorded. Individual objectives are unavailable.`,
        },
      ],
      current === 0,
    ),
    wiki: definition ? achievementWiki(definition.name, definition.sourceUrl) : undefined,
  };
}

function card(
  id: number,
  name: string,
  remaining: number,
  next: string,
  steps: ExploreStep[],
  zero: boolean,
) {
  return {
    wiki: achievementWiki(name),
    achievementId: id,
    facetId: `collection-${id}`,
    name,
    scope: "account" as const,
    progress: zero ? ("zero" as const) : ("partial" as const),
    checked: true,
    blocked: false,
    remainingWork: remaining,
    rank: null,
    why: `${name} has ${remaining} recorded ${remaining === 1 ? "entry" : "entries"} left.`,
    remains:
      next === "Unknown"
        ? `${remaining} left. Individual entries are Unknown.`
        : `${remaining} left. Next is ${next}.`,
    next,
    benefits: "The whole account. Collection credit is shared by every character.",
    steps,
  };
}

function bitStep(
  bit: AchievementBit,
  input: {
    itemNames: Map<number, string>;
    owned: Map<number, number>;
    inventory: "known" | "partial" | "missing";
  },
  first: boolean,
): ExploreStep {
  const title = achievementBitTitle(bit, input.itemNames);
  let detail = "";
  if (bit.type === "Item" && bit.id !== null) {
    if (input.inventory !== "known")
      detail = "Storage is Unknown, so ownership is not treated as credit.";
    else if ((input.owned.get(bit.id) ?? 0) > 0)
      detail = "This item is in storage and is not credited yet.";
    else detail = "This item is not in the synced storage.";
    if (bit.text) detail = `${bit.text} ${detail}`;
  }
  return { group: first ? "Do now" : "Get next", title, detail };
}

function remainingCount(row: AchievementProgress, definition: AchievementDef | null) {
  if (row.bits && definition && definition.bits.length > 0)
    return definition.bits.length - row.bits.length;
  if (row.current !== null && row.max !== null) return Math.max(0, row.max - row.current);
  return null;
}
