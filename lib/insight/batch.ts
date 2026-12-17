import {
  milestoneXp,
  nextMilestone,
  applyCraftXp,
  craftExperience,
  rarityBonus,
} from "@/lib/craft-xp";
import { CRAFTING_DISCIPLINES, type CatalogRecipe } from "@/lib/insight/catalog";

export type CraftRequest = {
  actor: string;
  discipline: string;
  intent: "level" | "item";
  target: number;
  checkpoint: number | null;
  recipeId: number | null;
  focusRecipeId?: number | null;
  quantity: number;
  preference: "owned" | "gold" | "fast";
  protected: [number, number][];
};

const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

export function craftRequest(value: unknown): CraftRequest | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const actor = typeof record.actor === "string" ? record.actor.trim() : "";
  const supportedDiscipline = CRAFTING_DISCIPLINES.some(
    (discipline) => discipline === record.discipline,
  );

  if (!actor || actor.length > 100 || !supportedDiscipline) {
    return null;
  }
  if (record.intent !== "level" && record.intent !== "item") return null;
  if (!integer(record.target, 1, 500) || !integer(record.quantity, 1, 100)) return null;
  if (record.checkpoint != null && !integer(record.checkpoint, 1, record.target)) return null;
  if (record.intent === "item" && !integer(record.recipeId, 1, Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  if (record.focusRecipeId != null && !integer(record.focusRecipeId, 1, Number.MAX_SAFE_INTEGER)) {
    return null;
  }
  if (
    record.preference !== "owned" &&
    record.preference !== "gold" &&
    record.preference !== "fast"
  ) {
    return null;
  }
  if (!Array.isArray(record.protected) || record.protected.length > 50) return null;

  const protectedStock = new Map<number, number>();
  for (const pair of record.protected) {
    if (
      !Array.isArray(pair) ||
      !integer(pair[0], 1, Number.MAX_SAFE_INTEGER) ||
      !integer(pair[1], 1, 1_000_000)
    )
      return null;
    protectedStock.set(pair[0], Math.max(protectedStock.get(pair[0]) ?? 0, pair[1]));
  }
  return {
    actor,
    discipline: record.discipline as string,
    intent: record.intent,
    target: record.target,
    checkpoint: (record.checkpoint as number | null | undefined) ?? null,
    recipeId: record.intent === "item" ? (record.recipeId as number) : null,
    focusRecipeId:
      record.intent === "level"
        ? ((record.focusRecipeId as number | null | undefined) ?? null)
        : null,
    quantity: record.intent === "item" ? record.quantity : 1,
    preference: record.preference,
    protected: [...protectedStock].sort(([a], [b]) => a - b),
  };
}

export type Stock = {
  itemId: number;
  count: number;
  location: string;
  transfer?: boolean;
  owner?: string;
  boundTo?: string;
};
export type Listing = { offers: { count: number; copper: number }[]; checkedAt: string };
export type Vendor = {
  itemId: number;
  name: string;
  source: string;
  bundle: number;
  cost: number;
  currency: number;
  limit: number;
  accessible: boolean;
};
export type Action = {
  tag:
    | "Owned"
    | "Retrieve"
    | "Refine"
    | "Craft"
    | "Discover"
    | "Learn recipe"
    | "Buy"
    | "Switch"
    | "Check in game";
  name: string;
  itemId?: number;
  recipeId?: number;
  count: number;
  detail: string;
  checkedAt?: string;
  copper?: number;
};
export type Block = { name: string; itemId?: number; count: number; detail: string };
export type Batch = {
  recipe: CatalogRecipe;
  actions: Action[];
  crafts: number;
  discovered: number;
  rating: number;
  xp: number;
  copper: number;
  costs: [number, number][];
  owned: number;
  progress: number;
  buying: boolean;
  purchasedOutput: number;
  blocker?: Block;
  fulfilled: boolean;
};
export type PlannerInput = {
  request: CraftRequest;
  rating: number | null;
  active: boolean | null;
  stock: Stock[];
  inventoryComplete: boolean;
  known: Set<number>;
  unlockCoverage: boolean;
  recipes: CatalogRecipe[];
  listings?: Map<number, Listing>;
  wallet?: Map<number, number>;
  vendor?: Vendor[];
  producerStatus?: Map<number, string>;
  now?: number;
  reserved?: [number, number][];
  alternates?: { actor: string; discipline: string; rating: number; known: Set<number> }[];
};

const CAP = 40;
const MAX_DEPTH = 6;
const MAX_AGE = 5 * 60_000;

type Ledger = {
  stock: Stock[];
  actions: Action[];
  known: Set<number>;
  rating: number;
  bank: number;
  xp: number;
  costs: Map<number, number>;
  fills: Map<number, number>;
  packs: Map<Vendor, number>;
  owned: number;
  other: Map<string, { rating: number; bank: number; known: Set<number> }>;
};
type Resolver = {
  input: PlannerInput;
  producers: Map<number, CatalogRecipe[]>;
  spend: boolean;
  budget: { left: number };
};

function clone(s: Ledger): Ledger {
  return {
    ...s,
    stock: s.stock.map((row) => ({ ...row })),
    actions: [...s.actions],
    known: new Set(s.known),
    costs: new Map(s.costs),
    fills: new Map(s.fills),
    packs: new Map(s.packs),
    other: new Map(s.other),
  };
}

function cost(s: Ledger, currency: number) {
  return s.costs.get(currency) ?? 0;
}

/** Collapse repeated planner trace rows without changing their first dependency position. */
export function groupActions(actions: Action[]) {
  const grouped: Action[] = [];
  const indexes = new Map<string, number>();
  for (const action of actions) {
    // A later purchase or actor switch must precede the crafts that depend on it.
    if (action.tag === "Switch" || action.tag === "Retrieve") indexes.clear();
    const key = JSON.stringify([
      action.tag,
      action.name,
      action.itemId ?? null,
      action.recipeId ?? null,
      action.tag === "Buy" && action.checkedAt ? "Trading Post" : action.detail,
      action.checkedAt ?? null,
    ]);
    const index = indexes.get(key);
    if (index === undefined) {
      if (action.tag === "Buy") {
        for (const [key, index] of indexes) {
          if (grouped[index].tag !== "Buy" && grouped[index].tag !== "Owned") indexes.delete(key);
        }
      }
      if (action.tag !== "Switch") indexes.set(key, grouped.length);
      grouped.push({ ...action });
    } else {
      const previous = grouped[index];
      previous.count += action.count;
      if (action.tag === "Buy" && action.checkedAt) {
        previous.copper = (previous.copper ?? 0) + (action.copper ?? 0);
        previous.detail = `Trading Post sell orders: ${previous.copper} copper.`;
      }
    }
  }
  return grouped;
}

function locate(s: Ledger, id: number, name: string, count: number, actor: string) {
  for (const row of s.stock) {
    if (row.itemId !== id || row.count <= 0 || count <= 0 || (row.boundTo && row.boundTo !== actor))
      continue;
    const units = Math.min(row.count, count);
    row.count -= units;
    count -= units;
    if (row.location !== "This batch") {
      s.owned += units;
      s.actions.push({
        tag:
          (row.owner ? row.owner !== actor : row.transfer) ||
          row.location === "Bank" ||
          row.location === "Shared inventory"
            ? "Retrieve"
            : "Owned",
        name,
        itemId: id,
        count: units,
        detail: row.location,
      });
    }
  }
  return count;
}

function adding(s: Ledger, itemId: number, count: number, boundTo?: string) {
  const row = s.stock.find(
    (r) => r.itemId === itemId && r.location === "This batch" && r.boundTo === boundTo,
  );
  if (row) row.count += count;
  else s.stock.unshift({ itemId, count, location: "This batch", boundTo });
}

export function sellFill(listing: Listing, required: number, alreadyBought = 0) {
  let copper = 0;
  let filled = 0;
  for (const tier of [...listing.offers].sort((a, b) => a.copper - b.copper)) {
    const skip = Math.min(tier.count, alreadyBought);
    alreadyBought -= skip;
    const units = Math.min(required - filled, tier.count - skip);
    filled += units;
    copper += units * tier.copper;
    if (filled === required) break;
  }
  return { filled, copper };
}

function charge(s: Ledger, r: Resolver, currency: number, amount: number) {
  const available = r.input.wallet?.get(currency);
  if (available == null || amount + cost(s, currency) > available) return false;
  s.costs.set(currency, amount + cost(s, currency));
  return true;
}

function purchase(
  r: Resolver,
  s: Ledger,
  id: number,
  name: string,
  units: number,
  partial = false,
) {
  const listing = r.input.listings?.get(id);
  if (
    !listing ||
    !Number.isFinite(Date.parse(listing.checkedAt)) ||
    (r.input.now ?? Date.now()) - Date.parse(listing.checkedAt) > MAX_AGE
  )
    return 0;
  const already = s.fills.get(id) ?? 0;
  const fill = sellFill(listing, units, already);
  if (!fill.filled || (!partial && fill.filled < units) || !charge(s, r, 1, fill.copper)) return 0;
  s.fills.set(id, already + fill.filled);
  s.actions.push({
    tag: "Buy",
    name,
    itemId: id,
    count: fill.filled,
    detail: `Trading Post sell orders: ${fill.copper} copper.`,
    checkedAt: listing.checkedAt,
    copper: fill.copper,
  });
  return fill.filled;
}

function acquire(
  r: Resolver,
  s: Ledger,
  id: number,
  name: string,
  amount: number,
  path: Set<number>,
): Block | null {
  const actor = r.input.request.actor;
  const short = locate(s, id, name, amount, actor);
  if (!short) return null;
  const choices: Ledger[] = [];
  let failure: Block | null = null;
  let gated: string | null = null;
  const make = r.producers.get(id) ?? [];
  const cycle = make.length > 0 && make.every((recipe) => path.has(recipe.id));
  if (--r.budget.left <= 0 || path.size >= MAX_DEPTH) {
    return {
      name,
      itemId: id,
      count: short,
      detail: "Search limit reached; check other sources in game.",
    };
  }
  for (const recipe of make.slice(0, 4)) {
    if (path.has(recipe.id)) continue;
    if (s.rating < recipe.minRating) {
      gated ??= `${recipe.name} requires ${recipe.discipline} ${recipe.minRating}.`;
      continue;
    }
    const draft = clone(s);
    let problem: Block | null = null;
    for (let i = 0; i < Math.ceil(short / recipe.outputCount); i++) {
      problem = craft(r, draft, recipe, path);
      if (problem) break;
    }
    if (problem) failure ??= problem;
    else {
      locate(draft, id, name, short, actor);
      choices.push(draft);
    }
  }
  for (const recipe of make.slice(0, 4)) {
    if (!recipe.transferable || path.has(recipe.id)) continue;
    for (const alt of (r.input.alternates ?? []).slice(0, 2)) {
      if (alt.discipline !== recipe.discipline || alt.actor === actor) continue;
      const state = s.other.get(alt.actor) ?? { rating: alt.rating, bank: 0, known: alt.known };
      if (
        state.rating < recipe.minRating ||
        (recipe.unlock !== "automatic" && !state.known.has(recipe.id))
      )
        continue;
      const draft = clone(s);
      Object.assign(draft, { rating: state.rating, bank: state.bank, known: new Set(state.known) });
      draft.actions.push({
        tag: "Switch",
        name: alt.actor,
        count: 1,
        detail: `Use the active ${alt.discipline} station on ${alt.actor}.`,
      });
      const branch: Resolver = {
        ...r,
        input: {
          ...r.input,
          request: { ...r.input.request, actor: alt.actor },
          alternates: [],
          unlockCoverage: false,
        },
      };
      let problem: Block | null = null;
      for (let i = 0; i < Math.ceil(short / recipe.outputCount); i++) {
        problem = craft(branch, draft, recipe, path);
        if (problem) break;
      }
      if (problem) {
        failure ??= problem;
        continue;
      }
      draft.other.set(alt.actor, { rating: draft.rating, bank: draft.bank, known: draft.known });
      Object.assign(draft, { rating: s.rating, bank: s.bank, known: s.known, xp: s.xp });
      draft.actions.push({
        tag: "Retrieve",
        name,
        count: short,
        detail: `Deposit ${alt.actor}’s output in account bank, then switch to ${actor}.`,
      });
      locate(draft, id, name, short, actor);
      choices.push(draft);
    }
  }
  const wallet = r.input.wallet;
  const listing = r.input.listings?.get(id);
  const live = listing && (r.input.now ?? Date.now()) - Date.parse(listing.checkedAt) <= MAX_AGE;
  const already = s.fills.get(id) ?? 0;
  const fill = live ? sellFill(listing, short, already) : null;
  if (r.spend && fill?.filled === short) {
    const draft = clone(s);
    if (purchase(r, draft, id, name, short)) choices.push(draft);
  }
  if (r.spend)
    for (const offer of r.input.vendor ?? []) {
      if (offer.itemId !== id || !offer.accessible || offer.bundle < 1) continue;
      const packs = Math.ceil(short / offer.bundle);
      const used = s.packs.get(offer) ?? 0;
      const draft = clone(s);
      if (used + packs > offer.limit || !charge(draft, r, offer.currency, packs * offer.cost))
        continue;
      draft.packs.set(offer, used + packs);
      adding(draft, id, packs * offer.bundle - short);
      draft.actions.push({
        tag: "Buy",
        name,
        itemId: id,
        count: packs * offer.bundle,
        detail: `${offer.name}: ${packs} × ${offer.bundle}, ${packs * offer.cost} ${offer.currency === 1 ? "copper" : `of currency ${offer.currency}`}. ${offer.source}`,
      });
      choices.push(draft);
    }
  if (choices.length) {
    choices.sort((a, b) => compareLedger(a, b, r.input.request.preference));
    Object.assign(s, choices[0]);
    return null;
  }
  const detail =
    fill?.filled === short
      ? wallet?.has(1)
        ? `Immediate price: ${fill.copper} copper${r.spend ? "; not enough available coin" : ""}.`
        : `Immediate price: ${fill.copper} copper; wallet unavailable.`
      : fill
        ? `Trading Post only shows ${fill.filled} of ${short} for immediate purchase.`
        : "Immediate purchase price is unverified.";
  if (failure && (!r.spend || !live)) return failure;
  return {
    name,
    itemId: id,
    count: short,
    detail: [
      !r.input.inventoryComplete
        ? "Inventory coverage is incomplete; check unobserved storage."
        : "Not in eligible, unreserved stock.",
      gated ??
        (cycle ? "Producer cycle; this branch cannot supply its own inputs." : null) ??
        r.input.producerStatus?.get(id) ??
        (make.length
          ? "No evaluated producer is currently usable."
          : "Producer coverage incomplete."),
      detail,
    ].join(" "),
  };
}

function compareLedger(a: Ledger, b: Ledger, preference: CraftRequest["preference"]) {
  const other = (s: Ledger) => [...s.costs.keys()].filter((id) => id !== 1).length;
  return (
    (preference === "fast" ? a.actions.length - b.actions.length : 0) ||
    other(a) - other(b) ||
    cost(a, 1) - cost(b, 1) ||
    a.actions.length - b.actions.length
  );
}

function craft(
  r: Resolver,
  s: Ledger,
  recipe: CatalogRecipe,
  ancestors: Set<number>,
): Block | null {
  if (s.rating < recipe.minRating) {
    return {
      name: recipe.name,
      count: 1,
      detail: `Requires ${recipe.discipline} ${recipe.minRating}.`,
    };
  }
  const known = s.known.has(recipe.id) || recipe.unlock === "automatic";
  const discover = !known && recipe.unlock === "discoverable" && r.input.unlockCoverage;
  const path = new Set(ancestors).add(recipe.id);
  if (!known && !discover) {
    if (recipe.unlock === "recipe-sheet" && recipe.sheetItemId != null) {
      const missing = acquire(
        r,
        s,
        recipe.sheetItemId,
        recipe.sheetName ?? "Recipe sheet",
        1,
        path,
      );
      if (missing) return missing;
      s.actions.push({
        tag: "Learn recipe",
        recipeId: recipe.id,
        itemId: recipe.sheetItemId,
        name: recipe.sheetName ?? recipe.name,
        count: 1,
        detail: `Use on ${r.input.request.actor}.`,
      });
    } else {
      return {
        name: recipe.name,
        count: 1,
        detail:
          "Recipe knowledge is unverified. Check Production or Discovery in game before crafting.",
      };
    }
  }
  for (const ingredient of recipe.ingredients) {
    const missing = acquire(r, s, ingredient.itemId, ingredient.name, ingredient.count, path);
    if (missing) return missing;
  }
  const gain = craftExperience(
    s.rating,
    recipe.minRating,
    recipe.xpKind,
    rarityBonus(recipe.xpKind, recipe.rarity, discover),
  );
  Object.assign(s, applyCraftXp(s.rating, s.bank, gain));
  s.xp += gain;
  s.known.add(recipe.id);
  adding(
    s,
    recipe.outputItemId,
    recipe.outputCount,
    recipe.transferable ? undefined : r.input.request.actor,
  );
  s.actions.push({
    tag: discover ? "Discover" : recipe.type === "Refinement" ? "Refine" : "Craft",
    name: recipe.name,
    recipeId: recipe.id,
    itemId: recipe.outputItemId,
    count: 1,
    detail: `${recipe.outputCount} per craft · ${r.input.request.actor} · ${recipe.discipline} station`,
  });
  return null;
}

export function unreservedStock(input: Pick<PlannerInput, "request" | "stock" | "reserved">) {
  const stock = input.stock
    .map((row) => ({ ...row }))
    .sort((a, b) => Number(Boolean(a.transfer)) - Number(Boolean(b.transfer)));
  const protectedStock = new Map(input.request.protected);
  for (const [id, units] of input.reserved ?? [])
    protectedStock.set(id, Math.max(units, protectedStock.get(id) ?? 0));
  for (const [id, quantity] of protectedStock) {
    let left = quantity;
    for (const row of [...stock].reverse()) {
      if (row.itemId !== id) continue;
      const take = Math.min(left, row.count);
      row.count -= take;
      left -= take;
      if (!left) break;
    }
  }
  return stock;
}

function evaluate(
  input: PlannerInput,
  recipe: CatalogRecipe,
  producers: Resolver["producers"],
  checkpoint: number,
  spend: boolean,
  buyOutput = false,
): Batch {
  const { request } = input;
  const rating = input.rating!;
  const resolver: Resolver = { input, producers, spend, budget: { left: 1400 } };
  let s: Ledger = {
    stock: unreservedStock(input),
    actions: [],
    rating,
    bank: 0,
    xp: 0,
    known: new Set(input.known),
    costs: new Map(),
    fills: new Map(),
    packs: new Map(),
    owned: 0,
    other: new Map(),
  };
  const item = request.intent === "item";
  const missing = item
    ? locate(s, recipe.outputItemId, recipe.name, request.quantity, request.actor)
    : 0;
  let crafts = 0;
  const purchasedOutput =
    buyOutput && missing
      ? purchase(resolver, s, recipe.outputItemId, recipe.name, missing, true)
      : 0;
  let blocker: Block | undefined;
  const limit = CAP;
  while (
    !buyOutput &&
    crafts < limit &&
    (item ? crafts * recipe.outputCount < missing : s.rating < checkpoint)
  ) {
    if (
      !item &&
      craftExperience(s.rating, recipe.minRating, recipe.xpKind, 1) <= 0 &&
      s.rating >= recipe.minRating
    )
      break;
    if (input.active !== true) {
      blocker = {
        name: recipe.discipline,
        count: 1,
        detail:
          input.active === false
            ? `Activate ${recipe.discipline} on ${request.actor} at its trainer.`
            : "Station activation is unknown; check the selected character in game.",
      };
      break;
    }
    const draft = clone(s);
    const problem = craft(resolver, draft, recipe, new Set());
    if (problem) {
      blocker = problem;
      break;
    }
    s = draft;
    crafts++;
  }
  const discovered = s.actions.filter(
    (a) => a.recipeId === recipe.id && a.tag === "Discover",
  ).length;
  const actions = groupActions(s.actions);
  const progress = item
    ? request.quantity - Math.max(0, missing - crafts * recipe.outputCount - purchasedOutput)
    : s.xp;
  return {
    recipe,
    actions,
    crafts,
    discovered,
    rating: s.rating,
    xp: s.xp,
    copper: cost(s, 1),
    costs: [...s.costs],
    owned: s.owned,
    progress,
    buying: s.costs.size > 0,
    purchasedOutput,
    blocker,
    fulfilled: item ? progress === request.quantity : s.rating >= checkpoint,
  };
}

// Continue the chosen batch's XP curve assuming ready-made inputs. Extra
// component XP can reduce this estimate. Never promise a grey recipe will finish.
export function milestoneCrafts(
  batch: Batch,
  start: number,
  milestone: number,
  discoverFirst = false,
) {
  let rating = batch.rating;
  let bank = Math.max(0, batch.xp - milestoneXp(start, rating));
  const recipe = batch.recipe;
  let crafts = batch.crafts;
  while (rating < milestone) {
    const gain = craftExperience(
      rating,
      recipe.minRating,
      recipe.xpKind,
      rarityBonus(recipe.xpKind, recipe.rarity, discoverFirst && crafts === 0),
    );
    if (gain <= 0 || crafts >= 10000) return null;
    ({ rating, bank } = applyCraftXp(rating, bank, gain));
    crafts++;
  }
  return crafts;
}

function operations(batch: Batch) {
  return batch.actions.reduce(
    (n, a) => n + (a.tag === "Craft" || a.tag === "Refine" || a.tag === "Discover" ? a.count : 0),
    0,
  );
}

export function nextBatch(input: PlannerInput) {
  const { request, rating } = input;
  const eligible = input.recipes.filter((row) => row.discipline === request.discipline);
  const checkpoint =
    rating === null ? null : nextMilestone(rating, request.target, request.checkpoint);
  if (
    rating === null ||
    checkpoint === null ||
    (request.intent === "level" && rating >= request.target)
  ) {
    return {
      checkpoint,
      primary: null,
      alternative: null,
      blocked: [],
      probe: [],
      message:
        rating === null
          ? "Discipline rating is unavailable for this character."
          : "Target rating reached.",
    };
  }
  const producers = new Map<number, CatalogRecipe[]>();
  for (const recipe of eligible) {
    const rows = producers.get(recipe.outputItemId) ?? [];
    rows.push(recipe);
    producers.set(recipe.outputItemId, rows);
  }
  for (const rows of producers.values())
    rows.sort((a, b) => a.minRating - b.minRating || a.id - b.id);
  const stocked = new Map<number, number>();
  for (const slot of unreservedStock(input))
    if (slot.count > 0) stocked.set(slot.itemId, (stocked.get(slot.itemId) ?? 0) + slot.count);
  const ready = (r: CatalogRecipe) =>
    Number(
      (r.unlock === "automatic" || input.known.has(r.id)) &&
        r.ingredients.every((i) => (stocked.get(i.itemId) ?? 0) >= i.count),
    );
  const direct = (r: CatalogRecipe) => r.ingredients.filter((i) => stocked.has(i.itemId)).length;
  const candidates = eligible
    .filter((r) =>
      request.intent === "item"
        ? r.id === request.recipeId
        : craftExperience(rating, r.minRating, r.xpKind, 1) > 0,
    )
    .sort(
      (a, b) =>
        Number(b.id === request.focusRecipeId) - Number(a.id === request.focusRecipeId) ||
        ready(b) - ready(a) ||
        direct(b) - direct(a) ||
        b.minRating - a.minRating ||
        a.id - b.id,
    )
    .slice(0, 32);
  const initial = candidates.map((r) => evaluate(input, r, producers, checkpoint, false));
  const buy = initial
    .filter(
      (b) =>
        !b.fulfilled && input.inventoryComplete && (input.listings?.size || input.vendor?.length),
    )
    .flatMap((b) => [
      evaluate(input, b.recipe, producers, checkpoint, true),
      ...(request.intent === "item"
        ? [evaluate(input, b.recipe, producers, checkpoint, true, true)]
        : []),
    ]);
  const rows = [...initial, ...buy]
    .filter((b) => b.progress > 0)
    .sort(
      (a, b) =>
        Number(a.crafts === 0 && !a.fulfilled && !a.purchasedOutput) -
          Number(b.crafts === 0 && !b.fulfilled && !b.purchasedOutput) ||
        Number(!a.fulfilled) - Number(!b.fulfilled) ||
        (request.focusRecipeId != null
          ? Number(a.recipe.id !== request.focusRecipeId) -
            Number(b.recipe.id !== request.focusRecipeId)
          : 0) ||
        (request.preference === "owned" ? Number(a.buying) - Number(b.buying) : 0) ||
        (request.preference === "fast" ? operations(a) - operations(b) : 0) ||
        (request.preference === "gold" ? a.copper - b.copper : 0) ||
        (a.fulfilled && b.fulfilled && request.intent === "level"
          ? operations(a) - operations(b)
          : b.progress - a.progress) ||
        a.copper - b.copper ||
        a.actions.length - b.actions.length ||
        a.recipe.id - b.recipe.id,
    );
  const primary = rows.at(0) ?? null;
  const alternative =
    rows.find(
      (b) =>
        b.recipe.id !== primary?.recipe.id &&
        !b.buying &&
        (b.actions.length < primary!.actions.length || b.progress > primary!.progress),
    ) ?? null;
  const blocked = initial.filter((b) => b.blocker).slice(0, 6);
  const probe = [...new Set(blocked.flatMap((b) => (b.blocker?.itemId ? [b.blocker.itemId] : [])))];
  return {
    checkpoint,
    primary,
    alternative,
    blocked,
    probe,
    message: primary
      ? primary.purchasedOutput
        ? "Immediate Trading Post purchase using observed sell orders."
        : primary.buying
          ? "Smallest evaluated purchase that enables a craft."
          : "Uses eligible stock without a purchase."
      : candidates.length
        ? "No verified batch can start with the current evidence."
        : request.intent === "item"
          ? "No verified recipe for this item was found at this station."
          : "No eligible XP-bearing recipe was found in the bounded catalog.",
  };
}
