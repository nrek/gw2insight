import { NON_COIN_CURRENCIES, type CurrencyDefinition } from "@/lib/marketplace-catalog";
import type { spendingIdeas } from "@/lib/spending";
const currencyNames = new Map(NON_COIN_CURRENCIES.map((c) => [c.id, c.name]));
export function SpendingIdeas({
  currency,
  ideas,
}: {
  currency: CurrencyDefinition;
  ideas: ReturnType<typeof spendingIdeas>;
}) {
  return (
    <>
      {ideas.map(({ offer, check, wish, purchases, pursuit }) => (
        <article key={offer.id} className="mt-3 text-sm">
          <p className="font-semibold text-brass">
            {pursuit ? "For " + pursuit + " · " : ""}
            {wish ? "Wishlist · " : ""}
            {offer.quantity * purchases} × {offer.reward.name}
          </p>
          <p>
            {check.eligible
              ? "You can afford this"
              : check.affordability === "unaffordable"
                ? "Save for this"
                : "Check in game"}{" "}
            · {offer.vendor}
            {offer.location ? " · " + offer.location.map : ""}
          </p>
          {check.components.map((c, i) => (
            <p key={i} className="text-mute">
              {c.required.toLocaleString()}{" "}
              {c.kind === "coin"
                ? "copper"
                : c.kind === "item"
                  ? c.name
                  : (currencyNames.get(c.currencyId) ?? "currency #" + c.currencyId)}
              {c.state === "insufficient"
                ? " · need " + (c.required - (c.held ?? 0)).toLocaleString() + " more"
                : c.state === "unknown" || c.state === "stale"
                  ? " · holdings unverified"
                  : ""}
            </p>
          ))}
          {offer.unlockRequirement && <p>{offer.unlockRequirement}</p>}
          {offer.purchaseLimit && <p>{offer.purchaseLimit}</p>}
          <a
            className="text-brass underline"
            href={offer.sourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            Vendor details
          </a>
        </article>
      ))}
      {!ideas.length && (
        <p className="mt-3 text-sm">
          No matching vendor offers.{" "}
          <a
            className="text-brass underline"
            href={
              "https://wiki.guildwars2.com/wiki/Special:Search?search=" +
              encodeURIComponent(currency.name)
            }
          >
            Check currency uses on the wiki
          </a>
        </p>
      )}
    </>
  );
}
