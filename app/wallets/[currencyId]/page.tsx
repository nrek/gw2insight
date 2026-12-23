import { balanceAmounts, balanceKey, marketplaceLink } from "@/lib/item-balances";
import { SpendingIdeas } from "@/components/spending-ideas";
import { listWishlistGoals } from "@/lib/wishlist";
import { spendingIdeas } from "@/lib/spending";
import { pursuitMaterials } from "@/lib/pursuit-materials";
import Link from "next/link";
import { ActivityBadge, CurrencyIcon } from "@/components/catalog-ui";
import {
  evaluateActivityRequirement,
  readActivityPreferences,
  type ActivityView,
} from "@/lib/activities";
import { getDb } from "@/lib/db";
import { EARNING_SOURCES, VENDOR_OFFERS, currencyById } from "@/lib/marketplace-catalog";
import { getActiveProfile } from "@/lib/session";
import { formatWalletBalance } from "@/lib/wallet-view";
import { wikiCurrencyFallbackFor } from "@/lib/wallet-currency-sources";
import { readWalletState } from "@/lib/wishlist";

export default async function CurrencyPage({
  params,
  searchParams,
}: {
  params: Promise<{ currencyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { currencyId } = await params;
  const query = await searchParams;
  const id = Number(currencyId);
  const currency = currencyById(id);
  if (!currency)
    return (
      <section className="app-panel panel-inset p-6">
        <h1 className="text-xl text-paper">Currency not indexed</h1>
        <p className="mt-2 text-mute">This currency is not covered by the verified catalog yet.</p>
        <Link href="/wallets" className="mt-3 inline-block text-brass underline">
          Back to Wallets
        </Link>
      </section>
    );
  const profile = await getActiveProfile();
  const db = getDb();
  const selected = profile ? readActivityPreferences(db, profile.id) : [];
  const wallet = profile ? readWalletState(db, profile.id) : null;
  const view: ActivityView = query.activities === "all" ? "all" : "mine";
  const knownSources = EARNING_SOURCES.filter((source) => source.currencyId === currency.id);
  const wikiFallback = wikiCurrencyFallbackFor(currency.id, EARNING_SOURCES);
  const sources = knownSources.filter(
    (source) => evaluateActivityRequirement(source.requirement, selected, view).included,
  );
  const offers = VENDOR_OFFERS.filter((offer) =>
    offer.costs.some((cost) => balanceKey(cost) === currency.id),
  );
  const goals = profile ? listWishlistGoals(db, profile.id) : [];
  const materials =
    profile && wallet?.itemsComplete
      ? await pursuitMaterials(db, profile.id, wallet.items)
      : new Map<number, string>();
  const wishes = new Map(goals.filter((g) => !g.acquired).map((g) => [g.rewardId, g]));
  const acquired = new Set(
    goals.filter((g) => g.acquired && !wishes.has(g.rewardId)).map((g) => g.rewardId),
  );

  const ideas = wallet
    ? spendingIdeas(offers, wallet, selected, wishes, acquired, materials, view)
    : [];
  return (
    <div className="mx-auto max-w-5xl py-4 md:py-0">
      <Link href="/wallets" className="text-sm text-brass underline">
        ← Wallets
      </Link>
      <div className="mt-4 flex items-center gap-4">
        <CurrencyIcon currency={currency} className="h-14 w-14" />
        <div>
          <h1 className="font-display text-4xl text-paper">
            {currency.name || `Currency ${currency.id}`}
          </h1>
          <p className="text-sm text-mute">
            Balance: {formatWalletBalance(wallet ? balanceAmounts(wallet).get(currency.id) : undefined)}
            {id < 0 && (wallet?.itemsComplete ? " · Inventory" : " · Partial inventory")}
          </p>
        </div>
      </div>
      {view === "mine" && sources.length === 0 && knownSources.length > 0 ? (
        <p className="mt-4 rounded-xl border border-brass/40 p-4 text-sm text-brass">
          Every known earning route is outside My Activities.{" "}
          <Link href={`?activities=all`} className="underline">
            Show full results
          </Link>
          .
        </p>
      ) : null}
      <section className="mt-6">
        <h2 className="font-display text-2xl text-paper">Where do I earn it?</h2>
        <div className="mt-3 grid gap-3">
          {sources.map((source) => {
            const match = evaluateActivityRequirement(source.requirement, selected, view);
            return (
              <article key={source.id} className="app-panel panel-inset p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-semibold text-paper">{source.name}</h3>
                  <ActivityBadge match={match} />
                </div>
                <p className="mt-2 text-sm text-mute">
                  {source.location
                    ? `${source.location.map} · ${source.location.area}`
                    : "Game-mode or account-wide source"}
                  {source.location?.waypoint ? ` · ${source.location.waypoint}` : ""}
                </p>
                <p className="mt-1 text-sm text-mute">
                  {source.payout
                    ? `${source.payout.min}–${source.payout.max} per completion`
                    : "Reward amount varies or is not safely verified."}{" "}
                  {source.repeatability}
                </p>
                {source.prerequisite ? (
                  <p className="mt-1 text-sm text-brass">{source.prerequisite}</p>
                ) : null}
                <a
                  href={source.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-xs text-brass underline"
                >
                  Verified source
                </a>
              </article>
            );
          })}
          {sources.length === 0 ? (
            wikiFallback ? (
              <article className="app-panel panel-inset p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <h3 className="font-semibold text-paper">Wiki acquisition guide</h3>
                  <span className="text-xs text-mute">Wiki fallback</span>
                </div>
                <p className="mt-2 whitespace-pre-line text-sm text-mute">{wikiFallback.summary}</p>
                <p className="mt-2 text-xs text-mute">
                  Earning locations are not provided by the ArenaNet API.
                </p>
                <a
                  href={wikiFallback.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-xs text-brass underline"
                >
                  Open Guild Wars 2 Wiki
                </a>
              </article>
            ) : (
              <p className="text-sm text-mute">No matching verified earning routes are indexed.</p>
            )
          ) : null}
        </div>
      </section>
      <section className="mt-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-2xl text-paper">What can I buy?</h2>
          <Link
            href={marketplaceLink(currency.id, view === "all")}
            className="text-sm text-brass underline"
          >
            Open Marketplace
          </Link>
        </div>
        {wallet && <SpendingIdeas currency={currency} ideas={ideas} />}
        <p className="mt-2 text-sm text-mute">
          {offers.length} indexed offer{offers.length === 1 ? "" : "s"} use this currency.
        </p>
      </section>
    </div>
  );
}
