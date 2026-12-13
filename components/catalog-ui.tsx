import Link from "next/link";
import { Coins } from "@/components/coins";
import { activityLabel, type ActivityMatch } from "@/lib/activities";
import { currencyLabelForAmount } from "@/lib/currency-format";
import {
  currencyById,
  type CostComponent,
  type CurrencyDefinition,
  type VendorOffer,
} from "@/lib/marketplace-catalog";

export function CurrencyIcon({
  currency,
  className = "h-10 w-10",
}: {
  currency: CurrencyDefinition;
  className?: string;
}) {
  if (currency.icon) {
    return (
      <img src={currency.icon} alt="" className={`${className} rounded-full object-contain`} />
    );
  }
  return (
    <span
      aria-hidden
      className={`inline-flex ${className} items-center justify-center rounded-full border border-brass/50 bg-canopy text-sm font-semibold text-brass`}
    >
      {currency.name.slice(0, 2).toUpperCase()}
    </span>
  );
}

export function ActivityBadge({ match }: { match: ActivityMatch }) {
  const tone =
    match.state === "match" || match.state === "unrestricted"
      ? "text-good border-good/40"
      : match.state === "excluded"
        ? "text-brass border-brass/40"
        : "text-mute border-line";
  return (
    <span className={`inline-flex rounded-full border px-2 py-1 text-xs ${tone}`}>
      {match.reason}
    </span>
  );
}

export function CostList({
  costs,
  multiplier = 1,
}: {
  costs: CostComponent[];
  multiplier?: number;
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-paper">
      {costs.map((cost, index) => {
        const amount = cost.amount * multiplier;
        const baseLabel =
          cost.kind === "currency"
            ? (currencyById(cost.currencyId)?.name ?? `Currency ${cost.currencyId}`)
            : cost.kind === "coin"
              ? "copper"
              : cost.name;
        const label = currencyLabelForAmount(baseLabel, amount);
        return (
          <li key={`${cost.kind}-${index}`}>
            {cost.kind === "coin" ? (
              <Coins copper={amount} />
            ) : (
              <>
                {amount.toLocaleString()} {label}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function OfferLocation({ offer }: { offer: VendorOffer }) {
  if (!offer.location) return <span>Game-mode or account-wide vendor</span>;
  return (
    <span>
      <Link href={`/marketplace/maps/${offer.location.mapSlug}`} className="text-brass underline">
        {offer.location.map}
      </Link>
      {` · ${offer.location.area}`}
      {offer.location.waypoint ? ` · ${offer.location.waypoint}` : ""}
    </span>
  );
}

export function RequirementList({ match }: { match: ActivityMatch }) {
  if (match.required.length === 0) return null;
  return <span className="text-xs text-mute">{match.required.map(activityLabel).join(" + ")}</span>;
}
