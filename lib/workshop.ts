import type { ForgeMatch } from "@/lib/insight/forge";
import type { RefinementView } from "@/lib/refinements";

export type StoragePlace = {
  bags: number | null;
  bank: number | null;
  materials: number | null;
  shared: number | null;
};

export type WorkshopStatus = "ready" | "within" | "missing" | "check" | "chance";
export type WorkshopPreference = "own" | "gold" | "steps";

export type WorkshopCard = {
  id: string;
  kind: "refinement" | "forge";
  title: string;
  outputItemId: number | null;
  status: WorkshopStatus;
  next: string;
  wikiTitle: string | null;
  note?: string;
  /** Per-craft recipe line for the shared card layout; short counts eligible stock. */
  ingredients: Array<{ itemId: number; name: string; need: number; short: number }>;
  consumes: Array<{ itemId: number; count: number }>;
  steps: number;
  shortUnits: number;
};

const RANK: Record<WorkshopStatus, number> = {
  ready: 0,
  within: 1,
  missing: 2,
  check: 3,
  chance: 4,
};

export function eligibleCounts(input: {
  characters: unknown | null;
  bank: unknown | null;
  materials: unknown | null;
  shared: unknown | null;
  characterName: string | null;
}) {
  const counts = new Map<number, number>();
  let skippedCharacterBound = 0;
  if (Array.isArray(input.characters)) {
    for (const character of input.characters) {
      if (!character || typeof character !== "object") continue;
      const bags = (character as { bags?: unknown }).bags;
      if (!Array.isArray(bags)) continue;
      for (const bag of bags) {
        if (!bag || typeof bag !== "object") continue;
        skippedCharacterBound += takeSlots(
          counts,
          (bag as { inventory?: unknown }).inventory,
          input.characterName,
        );
      }
    }
  }
  skippedCharacterBound += takeSlots(counts, input.bank, input.characterName);
  skippedCharacterBound += takeSlots(counts, input.materials, input.characterName);
  skippedCharacterBound += takeSlots(counts, input.shared, input.characterName);
  return { counts, skippedCharacterBound };
}

export function buildWorkshopCards(input: {
  refinements: RefinementView[];
  forge: ForgeMatch[];
  places: Map<number, StoragePlace>;
  coverageComplete: boolean;
}): WorkshopCard[] {
  const cards = [
    ...input.refinements.map((row) => refinementCard(row, input.places, input.coverageComplete)),
    ...input.forge.map((row) => forgeCard(row, input.coverageComplete)),
  ];
  return sortWorkshop(cards, "own");
}

export function sortWorkshop(cards: WorkshopCard[], preference: WorkshopPreference) {
  return [...cards].sort((a, b) => {
    if (preference === "steps" && a.steps !== b.steps) return a.steps - b.steps;
    if (preference === "gold" && a.shortUnits !== b.shortUnits) return a.shortUnits - b.shortUnits;
    if (preference === "own") {
      const status = RANK[a.status] - RANK[b.status];
      if (status !== 0) return status;
      if (a.shortUnits !== b.shortUnits) return a.shortUnits - b.shortUnits;
    }
    return a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
  });
}

export function reservePinned(cards: WorkshopCard[], owned: Map<number, number>) {
  const ledger = new Map(owned);
  return cards.map((card) => {
    if (card.status !== "ready" || card.consumes.length === 0) return card;
    const blocked = card.consumes.some((row) => (ledger.get(row.itemId) ?? 0) < row.count);
    if (blocked) {
      return {
        ...card,
        status: "missing" as const,
        next: "Another project already uses this stock. This route is not ready.",
      };
    }
    for (const row of card.consumes)
      ledger.set(row.itemId, (ledger.get(row.itemId) ?? 0) - row.count);
    return card;
  });
}

/** Within reach: shorts and checks, plus ready Forge combinations (craft-station recipes live on Can make now). */
export function withinReachCards(cards: WorkshopCard[]) {
  return cards.filter(
    (card) =>
      card.status === "within" ||
      card.status === "missing" ||
      card.status === "check" ||
      (card.kind === "forge" && card.status === "ready"),
  );
}

function refinementCard(
  row: RefinementView,
  places: Map<number, StoragePlace>,
  coverageComplete: boolean,
): WorkshopCard {
  const wikiTitle = row.outputName === `Item ${row.outputId}` ? null : row.outputName;
  const ingredients = row.ingredients.map((ingredient) => ({
    itemId: ingredient.id,
    name: ingredient.name,
    need: ingredient.need,
    short: ingredient.short,
  }));
  const consumes = row.ingredients.map((ingredient) => ({
    itemId: ingredient.id,
    count: ingredient.need * (row.canMake > 0 ? row.canMake : 1),
  }));
  const shortUnits = row.ingredients.reduce((sum, ingredient) => sum + ingredient.short, 0);
  const made = (row.canMake > 0 ? row.canMake : 0) * row.outputCount;
  const retrieves =
    row.canMake > 0
      ? row.ingredients.flatMap((ingredient) => {
          const place = retrieveFrom(places.get(ingredient.id), ingredient.need * row.canMake);
          return place
            ? [`retrieve ${ingredient.need * row.canMake} ${ingredient.name} from ${place}`]
            : [];
        })
      : [];
  if (row.canMake > 0) {
    return {
      id: `recipe:${row.recipeId}`,
      kind: "refinement",
      title: row.outputName,
      outputItemId: row.outputId,
      status: "ready",
      next: sentence([`Refine ${made} ${row.outputName}`, ...retrieves]),
      wikiTitle,
      note: coverageComplete ? undefined : "A storage source is missing from this snapshot.",
      ingredients,
      consumes,
      steps: 1 + retrieves.length,
      shortUnits: 0,
    };
  }
  const named = row.ingredients
    .filter((ingredient) => ingredient.short > 0)
    .map((ingredient) => `${ingredient.short} ${ingredient.name}`);
  const shortText = named.join(", ");
  const partial = !coverageComplete;
  return {
    id: `recipe:${row.recipeId}`,
    kind: "refinement",
    title: row.outputName,
    outputItemId: row.outputId,
    status: partial ? "check" : "missing",
    next: partial
      ? `${shortText} short in synced storage. A storage source did not load, so check the rest in game.`
      : `${shortText} short in synced storage. Vendor and Trading Post prices are not indexed.`,
    wikiTitle,
    ingredients,
    consumes,
    steps: row.ingredients.length,
    shortUnits,
  };
}

function forgeCard(match: ForgeMatch, coverageComplete: boolean): WorkshopCard {
  const recipe = match.recipe;
  const ingredients = match.slots.map((slot) => ({
    itemId: slot.itemId,
    name: slot.name,
    need: slot.count,
    short: slot.short,
  }));
  const seed =
    recipe.outputItemId != null &&
    recipe.slots.some((slot) => slot.itemId === recipe.outputItemId && slot.count > 0);
  const seedShort =
    seed && match.slots.some((slot) => slot.itemId === recipe.outputItemId && slot.short > 0);
  if (recipe.random || recipe.outputName == null) {
    return {
      id: `forge:${recipe.id}`,
      kind: "forge",
      title: recipe.name,
      outputItemId: recipe.outputItemId ?? null,
      status: "chance",
      next: "This Forge result is random. It does not finish a guaranteed plan.",
      wikiTitle: null,
      ingredients,
      consumes: [],
      steps: recipe.slots.length,
      shortUnits: match.missingUnits,
    };
  }
  if (seedShort) {
    return {
      id: `forge:${recipe.id}`,
      kind: "forge",
      title: recipe.name,
      outputItemId: recipe.outputItemId ?? null,
      status: "missing",
      next: "This promotion needs one of its own output as a seed. The seed has to exist before this step.",
      wikiTitle: recipe.outputName,
      ingredients,
      consumes: [],
      steps: recipe.slots.length,
      shortUnits: match.missingUnits,
    };
  }
  if (match.state === "ready") {
    return {
      id: `forge:${recipe.id}`,
      kind: "forge",
      title: recipe.name,
      outputItemId: recipe.outputItemId ?? null,
      status: "ready",
      next: `Combine these ingredients in the Mystic Forge for ${recipe.outputName}.`,
      wikiTitle: recipe.outputName,
      note: coverageComplete ? undefined : "A storage source is missing from this snapshot.",
      ingredients,
      consumes: match.slots.map((slot) => ({ itemId: slot.itemId, count: slot.count })),
      steps: match.slots.length,
      shortUnits: 0,
    };
  }
  const shorts = match.slots
    .filter((slot) => slot.short > 0)
    .map((slot) => `${slot.short} ${slot.name}`);
  return {
    id: `forge:${recipe.id}`,
    kind: "forge",
    title: recipe.name,
    outputItemId: recipe.outputItemId ?? null,
    status: coverageComplete ? "within" : "check",
    next: coverageComplete
      ? `${shorts.join(", ")} short in synced storage. Vendor and Trading Post prices are not indexed.`
      : `${shorts.join(", ")} short in synced storage. A storage source did not load, so check the rest in game.`,
    wikiTitle: recipe.outputName,
    ingredients,
    consumes: match.slots.map((slot) => ({ itemId: slot.itemId, count: slot.count })),
    steps: match.slots.length,
    shortUnits: match.missingUnits,
  };
}

function retrieveFrom(place: StoragePlace | undefined, needed: number) {
  if (!place || needed <= 0) return null;
  const bags = place.bags ?? 0;
  const bank = place.bank ?? 0;
  const materials = place.materials ?? 0;
  const shared = place.shared ?? 0;
  if (materials >= needed && bags + bank + shared === 0) return null;
  if (bank >= needed && bags + materials + shared === 0) return "the bank";
  if (shared >= needed && bags + bank + materials === 0) return "shared inventory";
  if (bags >= needed && bank + materials + shared === 0) return "a character bag";
  if (bank > 0 && materials > 0) return "the bank and material storage";
  if (bank > 0) return "the bank";
  if (bags > 0 && materials === 0) return "a character bag";
  return null;
}

function sentence(parts: string[]) {
  if (parts.length === 0) return "";
  if (parts.length === 1) return `${parts[0]}.`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts.at(-1)}.`;
}

function takeSlots(counts: Map<number, number>, slots: unknown, characterName: string | null) {
  if (!Array.isArray(slots)) return 0;
  let skipped = 0;
  for (const slot of slots) {
    if (!slot || typeof slot !== "object") continue;
    const row = slot as { id?: unknown; count?: unknown; binding?: unknown; bound_to?: unknown };
    if (typeof row.id !== "number" || typeof row.count !== "number" || row.count <= 0) continue;
    if (row.binding === "Character" && row.bound_to !== characterName) {
      skipped += row.count;
      continue;
    }
    counts.set(row.id, (counts.get(row.id) ?? 0) + row.count);
  }
  return skipped;
}
