import { evaluateOffer } from "./data-contracts";
import type { VendorOffer } from "./marketplace-catalog";
import type { WishlistGoal, WalletState } from "./wishlist";
import type { ActivityId } from "./activities";

export function spendingIdeas(
  offers: VendorOffer[],
  wallet: WalletState,
  activities: ActivityId[],
  wishes: Map<string, WishlistGoal>,
  acquired: Set<string>,
  materials = new Map<number, string>(),
  view: "mine" | "all" = "mine",
) {
  const seen = new Set<string>();
  return offers
    .flatMap((offer) => {
      if (offer.availability === "retired" || acquired.has(offer.reward.id) || !offer.costs.length)
        return [];
      const wish = wishes.get(offer.reward.id);
      const purchases = wish ? Math.ceil(wish.desiredQuantity / offer.quantity) : 1;
      const check = evaluateOffer(offer, wallet, activities, view, purchases);
      if (!check.activity.included) return [];
      const coverage = Math.min(
        ...check.components.map((c) =>
          c.state === "sufficient"
            ? 1
            : c.state === "insufficient" && c.required
              ? (c.held ?? 0) / c.required
              : 0,
        ),
      );
      const pursuit = offer.reward.itemId ? materials.get(offer.reward.itemId) : undefined;
      return [{ offer, wish, purchases, check, coverage, pursuit }];
    })
    .sort(
      (a, b) =>
        Number(!!b.pursuit) - Number(!!a.pursuit) ||
        Number(!!b.wish) - Number(!!a.wish) ||
        Number(b.check.eligible) - Number(a.check.eligible) ||
        b.coverage - a.coverage ||
        Number(b.offer.reward.type === "unlock") - Number(a.offer.reward.type === "unlock") ||
        a.offer.reward.name.localeCompare(b.offer.reward.name),
    )
    .filter(({ offer }) => {
      if (seen.has(offer.reward.id)) return false;
      seen.add(offer.reward.id);
      return true;
    })
    .slice(0, 3);
}
