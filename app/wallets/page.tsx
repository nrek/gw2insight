import Link from "next/link";
import { faCaretDown } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { CurrencyIcon } from "@/components/catalog-ui";
import { PUBLIC_CATALOG_SUPPORT } from "@/lib/data-contracts";
import {
  CATALOG_META,
  EARNING_SOURCES,
  NON_COIN_CURRENCIES,
  VENDOR_OFFERS,
} from "@/lib/marketplace-catalog";
import { getDb } from "@/lib/db";
import { getActiveProfile } from "@/lib/session";
import { formatWalletBalance, hideEmptyWalletBalance } from "@/lib/wallet-view";
import { wikiCurrencyFallbackFor } from "@/lib/wallet-currency-sources";
import { listWishlistGoals, readWalletState, wishlistCurrencyIds } from "@/lib/wishlist";

const EARNING_ROUTES_PROVIDED_BY_API = PUBLIC_CATALOG_SUPPORT.some(
  (support) => support.domain === "acquisition-relationships" && support.source === "arenanet",
);

export default async function WalletsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const profile = await getActiveProfile();
  const db = getDb();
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
  const goals = profile ? listWishlistGoals(db, profile.id) : [];
  const used = wishlistCurrencyIds(goals.filter((goal) => !goal.acquired));
  const query = typeof params.q === "string" ? params.q.trim().toLowerCase() : "";
  const filter =
    params.filter === "held" || params.filter === "wishlist" || params.filter === "all"
      ? params.filter
      : "personalized";
  const hideEmpty = params.hideEmpty === "1";
  const currencies = NON_COIN_CURRENCIES.filter((currency) => {
    const balance = wallet.balances.get(currency.id);
    const discoverable =
      wallet.balances.has(currency.id) ||
      EARNING_SOURCES.some((source) => source.currencyId === currency.id) ||
      VENDOR_OFFERS.some((offer) =>
        offer.costs.some((cost) => cost.kind === "currency" && cost.currencyId === currency.id),
      );
    if (query && !(currency.name || `Currency ${currency.id}`).toLowerCase().includes(query))
      return false;
    if (filter === "all") return true;
    if (filter === "held") return (balance ?? 0) > 0;
    if (filter === "wishlist") return used.has(currency.id);
    return discoverable;
  }).filter((currency) => !hideEmptyWalletBalance(wallet.balances.get(currency.id), hideEmpty));
  return (
    <div className="mx-auto max-w-5xl py-4 md:py-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl text-paper md:hidden">Wallets</h1>
          <p className="mt-2 text-sm text-mute">
            Account-wide balances ·{" "}
            {wallet.state === "fresh" ? "up to date" : wallet.state.replace("-", " ")}
            {wallet.succeededAt
              ? ` · last sync ${new Date(wallet.succeededAt).toLocaleString()}`
              : ""}
          </p>
        </div>
        <Link href="/marketplace" className="text-sm text-brass underline">
          Browse Marketplace
        </Link>
      </div>
      <form className="mt-5 flex flex-wrap gap-3 rounded-xl border border-line bg-panel p-4">
        <input
          name="q"
          defaultValue={typeof params.q === "string" ? params.q : ""}
          placeholder="Search currencies"
          className="min-w-56 flex-1 rounded-md border border-line bg-ink px-3 py-2 text-paper"
        />
        <select
          name="filter"
          defaultValue={filter}
          className="rounded-md border border-line bg-ink px-3 py-2 text-paper"
        >
          <option value="personalized">Personalized</option>
          <option value="all">Full public catalog</option>
          <option value="held">Held</option>
          <option value="wishlist">Used by Wishlist</option>
        </select>
        <label className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm text-paper">
          <input
            type="checkbox"
            name="hideEmpty"
            value="1"
            defaultChecked={hideEmpty}
            className="h-4 w-4 accent-brass"
          />
          Hide empty balances
        </label>
        <button className="rounded-md bg-brass px-4 py-2 font-semibold text-ink">Apply</button>
      </form>
      <p className="mt-3 text-xs text-mute">
        Showing {currencies.length.toLocaleString()} of{" "}
        {NON_COIN_CURRENCIES.length.toLocaleString()} public non-Coin currencies · catalog refreshed{" "}
        {CATALOG_META.refreshedAt.slice(0, 10)}
      </p>
      {wallet.state === "missing-permission" ? (
        <p className="mt-4 rounded-xl border border-bad/40 p-4 text-sm text-bad">
          Wallet permission is missing from the connected API key. Balances remain unavailable, not
          zero.
        </p>
      ) : null}
      <div className="mt-5 overflow-hidden rounded-xl border border-line bg-panel">
        {currencies.map((currency) => {
          const balance = wallet.balances.get(currency.id);
          const sources = EARNING_SOURCES.filter((source) => source.currencyId === currency.id);
          const wikiFallback = wikiCurrencyFallbackFor(currency.id, EARNING_SOURCES);
          const offers = VENDOR_OFFERS.filter((offer) =>
            offer.costs.some((cost) => cost.kind === "currency" && cost.currencyId === currency.id),
          );
          return (
            <details key={currency.id} className="group border-t border-line first:border-t-0">
              <summary className="flex cursor-pointer list-none items-center gap-4 px-4 py-4 hover:bg-canopy [&::-webkit-details-marker]:hidden">
                <CurrencyIcon currency={currency} />
                <div className="min-w-0 flex-1">
                  <h2 className="font-semibold text-paper">
                    {currency.name || `Currency ${currency.id}`}
                  </h2>
                  <p className="truncate text-sm text-mute">{currency.description}</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-semibold text-paper">{formatWalletBalance(balance)}</p>
                  {used.has(currency.id) ? (
                    <p className="text-xs text-brass">Used by Wishlist</p>
                  ) : null}
                </div>
                <span
                  aria-hidden="true"
                  className="text-xl text-mute transition-transform group-open:rotate-180"
                >
                  <FontAwesomeIcon icon={faCaretDown} className="h-4 w-4" />
                </span>
              </summary>
              <div className="border-t border-line bg-ink/30 px-4 py-5 sm:px-[4.25rem]">
                <div className="grid gap-6 md:grid-cols-2">
                  <section>
                    <h3 className="font-semibold text-paper">Where do I earn it?</h3>
                    <div className="mt-3 grid gap-3">
                      {sources.slice(0, 3).map((source) => (
                        <article key={source.id} className="rounded-lg border border-line p-3">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <h4 className="font-medium text-paper">{source.name}</h4>
                            <a
                              href={source.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs text-brass underline"
                            >
                              Verified source
                            </a>
                          </div>
                          <p className="mt-1 text-sm text-mute">
                            {source.location
                              ? `${source.location.map} · ${source.location.area}`
                              : "Game-mode or account-wide source"}
                          </p>
                          <p className="mt-1 text-sm text-mute">
                            {source.payout
                              ? `${source.payout.min}–${source.payout.max} per completion`
                              : "Reward amount varies."}{" "}
                            {source.repeatability}
                          </p>
                          {source.prerequisite ? (
                            <p className="mt-1 text-sm text-brass">{source.prerequisite}</p>
                          ) : null}
                        </article>
                      ))}
                      {sources.length === 0 ? (
                        wikiFallback && !EARNING_ROUTES_PROVIDED_BY_API ? (
                          <article className="rounded-lg border border-line p-3">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <h4 className="font-medium text-paper">Wiki acquisition guide</h4>
                              <a
                                href={wikiFallback.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-xs text-brass underline"
                              >
                                Guild Wars 2 Wiki
                              </a>
                            </div>
                            <p className="mt-1 text-sm text-mute">{wikiFallback.summary}</p>
                            <p className="mt-2 text-xs text-mute">
                              Wiki fallback · earning locations are not provided by the ArenaNet
                              API.
                            </p>
                          </article>
                        ) : (
                          <p className="text-sm text-mute">
                            {EARNING_ROUTES_PROVIDED_BY_API
                              ? "--"
                              : "Earning routes not provided by API"}
                          </p>
                        )
                      ) : null}
                      {sources.length > 3 ? (
                        <p className="text-xs text-mute">
                          +{sources.length - 3} more verified route
                          {sources.length - 3 === 1 ? "" : "s"}
                        </p>
                      ) : null}
                    </div>
                  </section>
                  <section>
                    <h3 className="font-semibold text-paper">What can I buy?</h3>
                    <p className="mt-3 text-sm text-mute">
                      {offers.length.toLocaleString()} indexed offer
                      {offers.length === 1 ? "" : "s"} use this currency.
                    </p>
                    <Link
                      href={`/marketplace?currency=${currency.id}`}
                      className="mt-3 inline-block text-sm text-brass underline"
                    >
                      Browse matching Marketplace offers
                    </Link>
                  </section>
                </div>
              </div>
            </details>
          );
        })}
        {currencies.length === 0 ? (
          <p className="p-6 text-sm text-mute">
            No currencies match this view. This is an indexed query with no matching results.
          </p>
        ) : null}
      </div>
    </div>
  );
}
