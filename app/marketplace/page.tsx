import Link from "next/link";
import { ActivityBadge, CostList, OfferLocation } from "@/components/catalog-ui";
import { AddToWishlist } from "@/components/wishlist-actions";
import {
  evaluateActivityRequirement,
  readActivityPreferences,
  type ActivityView,
} from "@/lib/activities";
import { getDb } from "@/lib/db";
import { CURRENCIES, VENDOR_OFFERS } from "@/lib/marketplace-catalog";
import { getActiveProfile } from "@/lib/session";
import { readWalletState } from "@/lib/wishlist";

function knownAffordable(
  offer: (typeof VENDOR_OFFERS)[number],
  wallet: ReturnType<typeof readWalletState>,
) {
  if (offer.availability !== "verified" || offer.unlockRequirement) return false;
  return offer.costs.every((cost) => {
    if (cost.kind === "item") {
      return wallet.itemsComplete && (wallet.items.get(cost.itemId) ?? 0) >= cost.amount;
    }
    const id = cost.kind === "coin" ? 1 : cost.currencyId;
    const held = wallet.balances.get(id);
    return held !== undefined && held >= cost.amount;
  });
}

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const profile = await getActiveProfile();
  const db = getDb();
  const selected = profile ? readActivityPreferences(db, profile.id) : [];
  const wallet = profile
    ? readWalletState(db, profile.id)
    : {
        balances: new Map<number, number>(),
        items: new Map<number, number>(),
        itemsComplete: false,
        succeededAt: null,
        state: "missing" as const,
        error: null,
      };
  const view: ActivityView = params.activities === "all" ? "all" : "mine";
  const q = typeof params.q === "string" ? params.q.toLowerCase().trim() : "";
  const currency = typeof params.currency === "string" ? Number(params.currency) : null;
  const map = typeof params.map === "string" ? params.map : "";
  const canBuy = params.canBuy === "1";
  const offers = VENDOR_OFFERS.filter((offer) => {
    const match = evaluateActivityRequirement(offer.requirement, selected, view);
    if (!match.included) return false;
    if (
      q &&
      ![offer.reward.name, offer.vendor, offer.location?.map ?? ""].some((value) =>
        value.toLowerCase().includes(q),
      )
    )
      return false;
    if (
      currency &&
      !offer.costs.some((cost) => cost.kind === "currency" && cost.currencyId === currency)
    )
      return false;
    if (map && offer.location?.mapSlug !== map) return false;
    if (canBuy && !knownAffordable(offer, wallet)) return false;
    return offer.costs.some((cost) => cost.kind !== "coin");
  });
  const maps = [
    ...new Map(
      VENDOR_OFFERS.filter((offer) => offer.location).map((offer) => [
        offer.location!.mapSlug,
        offer.location!.map,
      ]),
    ).entries(),
  ];
  return (
    <div className="mx-auto max-w-6xl py-4 md:py-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl text-paper md:hidden">Marketplace</h1>
          <p className="mt-2 text-sm text-mute">
            Verified non-Coin vendor offers. Geography controls where; requirements control
            relevance.
          </p>
        </div>
        <Link href="/wishlist" className="text-sm text-brass underline">
          Open Wishlist
        </Link>
      </div>
      <form className="mt-5 grid gap-3 rounded-xl border border-line bg-panel p-4 md:grid-cols-5">
        <input
          name="q"
          defaultValue={typeof params.q === "string" ? params.q : ""}
          placeholder="Map, currency, vendor, reward"
          className="rounded-md border border-line bg-ink px-3 py-2 text-paper md:col-span-2"
        />
        <select
          name="currency"
          defaultValue={currency ?? ""}
          className="rounded-md border border-line bg-ink px-3 py-2 text-paper"
        >
          <option value="">Any currency</option>
          {CURRENCIES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          name="map"
          defaultValue={map}
          className="rounded-md border border-line bg-ink px-3 py-2 text-paper"
        >
          <option value="">Any map / mode</option>
          {maps.map(([slug, name]) => (
            <option key={slug} value={slug}>
              {name}
            </option>
          ))}
        </select>
        <label className="flex min-h-11 items-center gap-2 text-sm text-mute">
          <input
            type="checkbox"
            name="canBuy"
            value="1"
            defaultChecked={canBuy}
            className="h-5 w-5"
          />{" "}
          Can buy now
        </label>
        <input type="hidden" name="activities" value={view === "all" ? "all" : "mine"} />
        <button className="w-fit rounded-md bg-brass px-4 py-2 font-semibold text-ink">
          Apply filters
        </button>
      </form>
      <p className="mt-4 text-sm text-mute">
        {offers.length} indexed result{offers.length === 1 ? "" : "s"}.{" "}
        {view === "all"
          ? "Known matches are highlighted; unverified requirements remain explicit."
          : selected.length === 0
            ? "No activity types are selected; unrestricted offers can still appear."
            : "Filtered to My Activities."}
      </p>
      <div className="mt-4 grid gap-4">
        {offers.map((offer) => {
          const match = evaluateActivityRequirement(offer.requirement, selected, view);
          const affordable = knownAffordable(offer, wallet);
          return (
            <article key={offer.id} className="rounded-xl border border-line bg-panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs tracking-[0.16em] text-brass uppercase">
                    {offer.reward.type}
                  </p>
                  <h2 className="mt-1 font-display text-2xl text-paper">{offer.reward.name}</h2>
                  <p className="mt-1 text-sm text-mute">
                    {offer.vendor} · <OfferLocation offer={offer} />
                  </p>
                </div>
                <ActivityBadge match={match} />
              </div>
              <div className="mt-4">
                <p className="text-xs text-mute">Price for {offer.quantity}</p>
                <CostList costs={offer.costs} />
              </div>
              {offer.unlockRequirement ? (
                <p className="mt-3 text-sm text-brass">Gate: {offer.unlockRequirement}</p>
              ) : null}
              <p className="mt-2 text-sm text-mute">
                {affordable
                  ? "Can buy now with known holdings and verified availability."
                  : offer.availability === "check-in-game"
                    ? "Enough currency is separate from availability — check availability in game."
                    : "Known holdings do not establish full affordability."}
              </p>
              <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
                <a
                  href={offer.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-sm text-brass underline"
                >
                  Source · verified {offer.verifiedAt}
                </a>
                <AddToWishlist offerId={offer.id} rewardName={offer.reward.name} />
              </div>
            </article>
          );
        })}
        {offers.length === 0 ? (
          <p className="rounded-xl border border-line p-6 text-sm text-mute">
            The catalog is indexed, but no offers match these filters.
          </p>
        ) : null}
      </div>
    </div>
  );
}
