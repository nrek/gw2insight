import type { ExploreStep } from "@/lib/explore";

const NEAR_COMPLETE = 3;
const CHECKLIST_LIMIT = 8;

export type AchievementBit = {
  type: string;
  id: number | null;
  text: string | null;
};

export type AchievementDef = {
  id: number;
  name: string;
  bits: AchievementBit[];
};

export type AchievementProgress = {
  id: number;
  done: boolean;
  current: number | null;
  max: number | null;
  bits: number[] | null;
};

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
        if (typeof record.type !== "string") return [];
        return [
          {
            type: record.type,
            id: typeof record.id === "number" ? record.id : null,
            text: typeof record.text === "string" ? record.text : null,
          },
        ];
      })
    : [];
  return { id: row.id, name: row.name, bits };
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
    const card = collectionCard(row, definition, input);
    if (card) found.push(card);
  }
  return found
    .sort((a, b) => (a.remainingWork ?? 0) - (b.remainingWork ?? 0) || a.name.localeCompare(b.name))
    .slice(0, 5);
}

function collectionCard(
  row: AchievementProgress,
  definition: AchievementDef | null,
  input: {
    itemNames: Map<number, string>;
    owned: Map<number, number>;
    inventory: "known" | "partial" | "missing";
  },
) {
  const namedBits = definition && definition.bits.length > 0 && row.bits !== null;
  if (namedBits && definition) {
    const missing = definition.bits
      .map((bit, index) => ({ bit, index }))
      .filter((entry) => !row.bits!.includes(entry.index));
    if (missing.length === 0 || missing.length > NEAR_COMPLETE) return null;
    const steps = missing
      .slice(0, CHECKLIST_LIMIT)
      .map((entry, index) => bitStep(entry.bit, input, index === 0));
    const first = missing[0];
    return card(
      row.id,
      definition.name,
      missing.length,
      steps[0]?.title ?? "Unknown",
      steps,
      row.bits!.length === 0,
    );
  }
  const remaining = remainingCount(row, definition);
  if (remaining === null || remaining <= 0 || remaining > NEAR_COMPLETE) return null;
  const current = row.current ?? 0;
  const max = row.max ?? current + remaining;
  return card(
    row.id,
    definition?.name ?? `Collection ${row.id}`,
    remaining,
    "Unknown",
    [
      {
        group: "Do now",
        title: "Entries are not listed",
        detail: `${current} of ${max} is recorded. Individual entries are Unknown.`,
      },
    ],
    current === 0,
  );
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
  const title =
    bit.type === "Item" && bit.id !== null
      ? (input.itemNames.get(bit.id) ?? `Item ${bit.id}`)
      : (bit.text ?? "Unknown");
  let detail = "";
  if (bit.type === "Item" && bit.id !== null) {
    if (input.inventory !== "known")
      detail = "Storage is Unknown, so ownership is not treated as credit.";
    else if ((input.owned.get(bit.id) ?? 0) > 0)
      detail = "This item is in storage and is not credited yet.";
    else detail = "This item is not in the synced storage.";
  }
  return { group: first ? "Do now" : "Get next", title, detail };
}

function remainingCount(row: AchievementProgress, definition: AchievementDef | null) {
  if (row.bits && definition && definition.bits.length > 0)
    return definition.bits.length - row.bits.length;
  if (row.current !== null && row.max !== null) return Math.max(0, row.max - row.current);
  return null;
}
