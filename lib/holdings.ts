export type CharacterSummary = {
  name: string;
  profession: string;
  race: string;
  level: number | null;
};

export type HoldingRow = {
  id: number;
  bags: number | null;
  bank: number | null;
  materials: number | null;
  shared: number | null;
};

const LOCATIONS = ["bags", "bank", "materials", "shared"] as const;

export function readAccountName(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const name = (payload as { name?: unknown }).name;
  return typeof name === "string" && name.trim() ? name.trim() : null;
}

export function readCharacters(payload: unknown): CharacterSummary[] {
  if (!Array.isArray(payload)) return [];
  const characters: CharacterSummary[] = [];
  for (const entry of payload) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    if (typeof row.name !== "string" || !row.name.trim()) continue;
    characters.push({
      name: row.name,
      profession: typeof row.profession === "string" ? row.profession : "Unknown",
      race: typeof row.race === "string" ? row.race : "",
      level: typeof row.level === "number" ? row.level : null,
    });
  }
  characters.sort((a, b) => (b.level ?? -1) - (a.level ?? -1) || a.name.localeCompare(b.name));
  return characters;
}

export function summarizeHoldings(input: {
  characters: unknown | null;
  bank: unknown | null;
  materials: unknown | null;
  shared: unknown | null;
}): HoldingRow[] {
  const bags = input.characters === null ? null : countsFromCharacters(input.characters);
  const bank = input.bank === null ? null : countsFromSlots(input.bank);
  const materials = input.materials === null ? null : countsFromSlots(input.materials);
  const shared = input.shared === null ? null : countsFromSlots(input.shared);
  const locations = { bags, bank, materials, shared };
  const ids = new Set<number>();
  for (const counts of Object.values(locations)) {
    if (!counts) continue;
    for (const id of counts.keys()) ids.add(id);
  }

  const rows: HoldingRow[] = [];
  for (const id of ids) {
    const row: HoldingRow = { id, bags: null, bank: null, materials: null, shared: null };
    let any = false;
    for (const location of LOCATIONS) {
      const counts = locations[location];
      if (!counts) continue;
      const count = counts.get(id) ?? 0;
      row[location] = count;
      if (count > 0) any = true;
    }
    if (any) rows.push(row);
  }
  rows.sort((a, b) => a.id - b.id);
  return rows;
}

export function collectItemIds(payloads: Array<unknown | null>, resource: "characters" | "slots") {
  const ids = new Set<number>();
  for (const payload of payloads) {
    const counts =
      resource === "characters" ? countsFromCharacters(payload) : countsFromSlots(payload);
    if (!counts) continue;
    for (const id of counts.keys()) ids.add(id);
  }
  return [...ids];
}

// Send only item ownership and roster names to the inventory browser.
export function inventoryBags(payload: unknown) {
  const characters: string[] = [];
  const missing: string[] = [];
  const owners = new Map<number, { name: string; count: number }[]>();
  for (const character of Array.isArray(payload) ? payload : []) {
    if (typeof character?.name !== "string" || !character.name.trim()) continue;
    const name = character.name;
    characters.push(name);
    if (!Array.isArray(character.bags)) {
      missing.push(name);
      continue;
    }
    const counts = new Map<number, number>();
    addBags(counts, character.bags);
    for (const [id, count] of counts) {
      const entries = owners.get(id) ?? [];
      entries.push({ name, count });
      owners.set(id, entries);
    }
  }
  characters.sort((a, b) => a.localeCompare(b));
  return { characters, missing, owners };
}

function countsFromCharacters(payload: unknown | null) {
  if (payload === null) return null;
  if (!Array.isArray(payload)) return new Map<number, number>();
  const counts = new Map<number, number>();
  for (const entry of payload) {
    if (!entry || typeof entry !== "object") continue;
    const bags = (entry as { bags?: unknown }).bags;
    addBags(counts, bags);
  }
  return counts;
}

function addBags(counts: Map<number, number>, bags: unknown) {
  if (!Array.isArray(bags)) return;
  for (const bag of bags) {
    if (!bag || typeof bag !== "object") continue;
    addSlots(counts, (bag as { inventory?: unknown }).inventory);
  }
}

function countsFromSlots(payload: unknown | null) {
  if (payload === null) return null;
  const counts = new Map<number, number>();
  addSlots(counts, payload);
  return counts;
}

function addSlots(counts: Map<number, number>, slots: unknown) {
  if (!Array.isArray(slots)) return;
  for (const slot of slots) {
    if (!slot || typeof slot !== "object") continue;
    const id = (slot as { id?: unknown }).id;
    const count = (slot as { count?: unknown }).count;
    if (typeof id !== "number" || typeof count !== "number" || count <= 0) continue;
    counts.set(id, (counts.get(id) ?? 0) + count);
  }
}
