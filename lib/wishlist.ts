import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { ActivityId } from "@/lib/activities";
import { evaluateActivityRequirement } from "@/lib/activities";
import { ProfileError } from "@/lib/errors";
import {
  CURRENCIES,
  EARNING_SOURCES,
  VENDOR_OFFERS,
  currencyById,
  offerById,
  type CostComponent,
  type VendorOffer,
} from "@/lib/marketplace-catalog";
import { readSnapshots, snapshotMap } from "@/lib/snapshots";

export type WalletState = {
  balances: Map<number, number>;
  items: Map<number, number>;
  itemsComplete: boolean;
  succeededAt: string | null;
  state: "fresh" | "stale" | "missing" | "missing-permission" | "error";
  error: string | null;
};

export type WishlistGoal = {
  id: string;
  profileId: string;
  rewardId: string;
  offerId: string;
  desiredQuantity: number;
  tracked: boolean;
  acquired: boolean;
  createdAt: string;
  updatedAt: string;
};

type WishlistRow = {
  id: string;
  profile_id: string;
  reward_id: string;
  offer_id: string;
  desired_quantity: number;
  tracked: number;
  acquired: number;
  created_at: string;
  updated_at: string;
};

function rowToGoal(row: WishlistRow): WishlistGoal {
  return {
    id: row.id,
    profileId: row.profile_id,
    rewardId: row.reward_id,
    offerId: row.offer_id,
    desiredQuantity: row.desired_quantity,
    tracked: Boolean(row.tracked),
    acquired: Boolean(row.acquired),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function readWalletState(
  db: DatabaseSync,
  profileId: string,
  now = Date.now(),
): WalletState {
  const snapshots = snapshotMap(readSnapshots(db, profileId));
  const snapshot = snapshots.get("wallet");
  const balances = new Map<number, number>();
  const items = new Map<number, number>();
  if (Array.isArray(snapshot?.payload)) {
    for (const value of snapshot.payload) {
      if (!value || typeof value !== "object") continue;
      const entry = value as { id?: unknown; value?: unknown };
      if (
        typeof entry.id === "number" &&
        Number.isSafeInteger(entry.id) &&
        typeof entry.value === "number" &&
        Number.isSafeInteger(entry.value)
      ) {
        balances.set(entry.id, Math.max(0, entry.value));
      }
    }
  }

  const addSlots = (slots: unknown) => {
    if (!Array.isArray(slots)) return false;
    for (const raw of slots) {
      if (raw === null || typeof raw !== "object") continue;
      const slot = raw as { id?: unknown; count?: unknown };
      if (
        typeof slot.id !== "number" ||
        !Number.isSafeInteger(slot.id) ||
        typeof slot.count !== "number" ||
        !Number.isSafeInteger(slot.count) ||
        slot.count < 0
      ) {
        continue;
      }
      items.set(slot.id, (items.get(slot.id) ?? 0) + slot.count);
    }
    return true;
  };
  const accountSourcesComplete = (["bank", "materials", "shared"] as const).every((resource) =>
    addSlots(snapshots.get(resource)?.payload),
  );
  const characters = snapshots.get("characters")?.payload;
  let charactersComplete = Array.isArray(characters);
  if (Array.isArray(characters)) {
    for (const raw of characters) {
      if (!raw || typeof raw !== "object") {
        charactersComplete = false;
        continue;
      }
      const bags = (raw as { bags?: unknown }).bags;
      if (!Array.isArray(bags)) {
        charactersComplete = false;
        continue;
      }
      for (const bag of bags) {
        if (bag === null) continue;
        if (
          !bag ||
          typeof bag !== "object" ||
          !addSlots((bag as { inventory?: unknown }).inventory)
        ) {
          charactersComplete = false;
        }
      }
    }
  }
  const itemsComplete = accountSourcesComplete && charactersComplete;

  if (!snapshot) {
    return { balances, items, itemsComplete, succeededAt: null, state: "missing", error: null };
  }
  if (!snapshot.payload && snapshot.error?.toLowerCase().includes("permission")) {
    return {
      balances,
      items,
      itemsComplete,
      succeededAt: snapshot.succeededAt,
      state: "missing-permission",
      error: snapshot.error,
    };
  }
  if (!snapshot.payload && snapshot.error) {
    return {
      balances,
      items,
      itemsComplete,
      succeededAt: snapshot.succeededAt,
      state: "error",
      error: snapshot.error,
    };
  }
  const age = snapshot.succeededAt ? now - new Date(snapshot.succeededAt).getTime() : Infinity;
  return {
    balances,
    items,
    itemsComplete,
    succeededAt: snapshot.succeededAt,
    state: age > 30 * 60_000 ? "stale" : "fresh",
    error: snapshot.error,
  };
}

export function listWishlistGoals(db: DatabaseSync, profileId: string): WishlistGoal[] {
  return (
    db
      .prepare(
        `SELECT * FROM wishlist_goals
         WHERE profile_id = ?
         ORDER BY acquired ASC, updated_at DESC`,
      )
      .all(profileId) as WishlistRow[]
  ).map(rowToGoal);
}

function requireOffer(offerId: string) {
  const offer = offerById(offerId);
  if (!offer) throw new ProfileError("That marketplace offer is not available.", 404);
  return offer;
}

function normalizeQuantity(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > 9999) {
    throw new ProfileError("Choose a quantity from 1 to 9,999.", 400);
  }
  return value;
}

export function createWishlistGoal(
  db: DatabaseSync,
  profileId: string,
  input: { offerId: string; desiredQuantity?: number; tracked?: boolean },
): WishlistGoal {
  const offer = requireOffer(input.offerId);
  const existing = listWishlistGoals(db, profileId).find(
    (goal) => goal.rewardId === offer.reward.id && !goal.acquired,
  );
  if (existing) return existing;
  const desiredQuantity = normalizeQuantity(input.desiredQuantity ?? offer.quantity);
  const id = randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO wishlist_goals (
       id, profile_id, reward_id, offer_id, desired_quantity, tracked, acquired, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
  ).run(id, profileId, offer.reward.id, offer.id, desiredQuantity, input.tracked ? 1 : 0, now, now);
  return listWishlistGoals(db, profileId).find((goal) => goal.id === id)!;
}

export function updateWishlistGoal(
  db: DatabaseSync,
  profileId: string,
  goalId: string,
  input: {
    offerId?: string;
    desiredQuantity?: number;
    tracked?: boolean;
    acquired?: boolean;
  },
): WishlistGoal {
  const current = listWishlistGoals(db, profileId).find((goal) => goal.id === goalId);
  if (!current) throw new ProfileError("That wishlist goal is not on this account.", 404);
  const offer = input.offerId ? requireOffer(input.offerId) : requireOffer(current.offerId);
  if (offer.reward.id !== current.rewardId) {
    throw new ProfileError("Choose an alternate offer for the same reward.", 400);
  }
  const desiredQuantity =
    input.desiredQuantity === undefined
      ? current.desiredQuantity
      : normalizeQuantity(input.desiredQuantity);
  const tracked = input.tracked ?? current.tracked;
  const acquired = input.acquired ?? current.acquired;
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE wishlist_goals
     SET offer_id = ?, desired_quantity = ?, tracked = ?, acquired = ?, updated_at = ?
     WHERE id = ? AND profile_id = ?`,
  ).run(offer.id, desiredQuantity, tracked ? 1 : 0, acquired ? 1 : 0, now, goalId, profileId);
  return listWishlistGoals(db, profileId).find((goal) => goal.id === goalId)!;
}

export function deleteWishlistGoal(db: DatabaseSync, profileId: string, goalId: string) {
  const result = db
    .prepare("DELETE FROM wishlist_goals WHERE id = ? AND profile_id = ?")
    .run(goalId, profileId);
  if (result.changes === 0)
    throw new ProfileError("That wishlist goal is not on this account.", 404);
}

export type ComponentProgress = CostComponent & {
  required: number;
  held: number | null;
  stillNeeded: number | null;
  surplus: number | null;
  label: string;
};

export type WishlistProgress = {
  goal: WishlistGoal;
  offer: VendorOffer | null;
  purchases: number | null;
  components: ComponentProgress[];
  affordable: boolean;
  holdingsComplete: boolean;
  activity: ReturnType<typeof evaluateActivityRequirement> | null;
  alternatives: VendorOffer[];
  changed: boolean;
};

function componentHeld(component: CostComponent, wallet: WalletState) {
  if (component.kind === "currency") return wallet.balances.get(component.currencyId) ?? 0;
  if (component.kind === "coin") return wallet.balances.get(1) ?? null;
  return wallet.itemsComplete ? (wallet.items.get(component.itemId) ?? 0) : null;
}

function componentLabel(component: CostComponent) {
  if (component.kind === "currency") {
    return currencyById(component.currencyId)?.name ?? `Currency ${component.currencyId}`;
  }
  if (component.kind === "coin") return "Coin";
  return component.name;
}

export function wishlistProgress(
  goal: WishlistGoal,
  wallet: WalletState,
  selected: ActivityId[],
  catalogOffers: VendorOffer[] = VENDOR_OFFERS,
): WishlistProgress {
  const offer = catalogOffers.find((candidate) => candidate.id === goal.offerId) ?? null;
  if (!offer) {
    return {
      goal,
      offer: null,
      purchases: null,
      components: [],
      affordable: false,
      holdingsComplete: false,
      activity: null,
      alternatives: [],
      changed: true,
    };
  }
  const purchases = Math.ceil(goal.desiredQuantity / offer.quantity);
  const components = offer.costs.map((component) => {
    const held = componentHeld(component, wallet);
    const required = component.amount * purchases;
    return {
      ...component,
      required,
      held,
      stillNeeded: held === null ? null : Math.max(0, required - held),
      surplus: held === null ? null : Math.max(0, held - required),
      label: componentLabel(component),
    };
  });
  const holdingsComplete = components.every((component) => component.held !== null);
  const activity = evaluateActivityRequirement(offer.requirement, selected, "mine");
  const gatesKnown = offer.availability === "verified" && !offer.unlockRequirement;
  return {
    goal,
    offer,
    purchases,
    components,
    affordable:
      holdingsComplete &&
      components.every((component) => component.stillNeeded === 0) &&
      activity.state !== "excluded" &&
      activity.state !== "unverified" &&
      gatesKnown,
    holdingsComplete,
    activity,
    alternatives: catalogOffers.filter(
      (candidate) => candidate.reward.id === goal.rewardId && candidate.id !== offer.id,
    ),
    changed: offer.availability === "retired",
  };
}

export type WishlistHitTask = {
  goalId: string;
  title: string;
  state: "earn" | "gate" | "vendor" | "paused" | "verify";
  detail: string;
  href: string;
};

export function wishlistHitTask(
  progress: WishlistProgress,
  selected: ActivityId[],
): WishlistHitTask | null {
  const { goal, offer, activity, components } = progress;
  if (!goal.tracked || goal.acquired || !offer) return null;
  const href = `/wishlist#goal-${goal.id}`;
  if (progress.changed) {
    return {
      goalId: goal.id,
      title: goal.rewardId,
      state: "verify",
      detail: "Selected offer changed or retired. Choose a verified offer.",
      href,
    };
  }
  if (activity?.state === "excluded") {
    return {
      goalId: goal.id,
      title: offer.reward.name,
      state: "paused",
      detail: `${activity.reason}. Routine recommendations are paused.`,
      href,
    };
  }
  if (!activity || activity.state === "unverified" || offer.availability !== "verified") {
    return {
      goalId: goal.id,
      title: offer.reward.name,
      state: "verify",
      detail: "Price, access, or availability needs verification in game.",
      href,
    };
  }
  if (offer.unlockRequirement) {
    return {
      goalId: goal.id,
      title: offer.reward.name,
      state: "gate",
      detail: offer.unlockRequirement,
      href,
    };
  }
  const missing = components.filter((component) => (component.stillNeeded ?? 0) > 0);
  if (missing.length === 0 && progress.holdingsComplete) {
    const place = offer.location ? `${offer.vendor} in ${offer.location.map}` : offer.vendor;
    return {
      goalId: goal.id,
      title: offer.reward.name,
      state: "vendor",
      detail: `Visit ${place} with the full price.`,
      href,
    };
  }
  const source = missing
    .filter((component) => component.kind === "currency")
    .flatMap((component) =>
      EARNING_SOURCES.filter((candidate) => candidate.currencyId === component.currencyId).map(
        (candidate) => ({ component, candidate }),
      ),
    )
    .find(({ candidate }) =>
      ["match", "unrestricted"].includes(
        evaluateActivityRequirement(candidate.requirement, selected, "mine").state,
      ),
    );
  if (source) {
    const amount = source.component.stillNeeded;
    const location = source.candidate.location ? ` in ${source.candidate.location.map}` : "";
    return {
      goalId: goal.id,
      title: offer.reward.name,
      state: "earn",
      detail: `Earn ${amount} ${source.component.label}${location}: ${source.candidate.name}.`,
      href,
    };
  }
  return {
    goalId: goal.id,
    title: offer.reward.name,
    state: "verify",
    detail: missing.length
      ? `Still needed: ${missing.map((component) => `${component.stillNeeded ?? "?"} ${component.label}`).join(", ")}. No verified preferred route is indexed.`
      : "Holdings are incomplete; sync before calculating affordability.",
    href,
  };
}

export function wishlistCurrencyIds(goals: WishlistGoal[]) {
  const ids = new Set<number>();
  for (const goal of goals) {
    const offer = offerById(goal.offerId);
    for (const cost of offer?.costs ?? []) if (cost.kind === "currency") ids.add(cost.currencyId);
  }
  return ids;
}

export function catalogCoverage() {
  return {
    currencies: CURRENCIES.length,
    earningSources: EARNING_SOURCES.length,
    offers: VENDOR_OFFERS.length,
    uncoveredCurrencies: CURRENCIES.filter(
      (currency) =>
        !EARNING_SOURCES.some((source) => source.currencyId === currency.id) &&
        !VENDOR_OFFERS.some((offer) =>
          offer.costs.some((cost) => cost.kind === "currency" && cost.currencyId === currency.id),
        ),
    ),
  };
}
