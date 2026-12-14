import Link from "next/link";
import { faCaretDown } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { CurrencyIcon } from "@/components/catalog-ui";
import { PinButton } from "@/components/insight-controls";
import { evaluateActivityRequirement, readActivityPreferences } from "@/lib/activities";
import { PUBLIC_CATALOG_SUPPORT } from "@/lib/data-contracts";
import {
  CATALOG_META,
  EARNING_SOURCES,
  NON_COIN_CURRENCIES,
  VENDOR_OFFERS,
} from "@/lib/marketplace-catalog";
import { getDb } from "@/lib/db";
import { listInsightGoals } from "@/lib/insight/goals";
import { getActiveProfile } from "@/lib/session";
import { formatWalletBalance } from "@/lib/wallet-view";
import { wikiCurrencyFallbackFor } from "@/lib/wallet-currency-sources";
import {
  normalizeWalletShow,
  walletOrder,
  walletLocationKeys,
  walletRowMatches,
  type WalletLocationMode,
} from "@/lib/wallet-filters";
import { listWishlistGoals, readWalletState, wishlistCurrencyIds } from "@/lib/wishlist";

const EARNING_ROUTES_PROVIDED_BY_API = PUBLIC_CATALOG_SUPPORT.some(
  (support) => support.domain === "acquisition-relationships" && support.source === "arenanet",
);

function paramList(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value : typeof value === "string" ? [value] : []).flatMap(
    (entry) => entry.split(","),
  );
}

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
  const selectedActivities = profile ? readActivityPreferences(db, profile.id) : [];
  const trackedGoals = profile ? listInsightGoals(db, profile.id) : [];
  const tracked = new Set(
    trackedGoals.flatMap((goal) => {
      if (goal.kind !== "currency") return [];
      const currencyId = (goal.payload as { currencyId?: unknown } | null)?.currencyId;
      return typeof currencyId === "number" ? [currencyId] : [];
    }),
  );
  const legacyShow =
    params.filter === "held"
      ? ["held"]
      : params.filter === "wishlist"
        ? ["wishlist"]
        : params.filter === "all"
          ? ["full"]
          : [];
  const sort = params.sort === "amount" || params.sort === "name" ? params.sort : "relevance";
  const show = normalizeWalletShow([...legacyShow, ...paramList(params.show)], "full");
  const locations = [...new Set(paramList(params.location))];
  const locationMode: WalletLocationMode =
    params.locationMode === "spend" || params.locationMode === "either"
      ? params.locationMode
      : "earn";
  const hideEmpty = params.hideEmpty === "1";
  const earningByCurrency = new Map<number, typeof EARNING_SOURCES>();
  for (const source of EARNING_SOURCES) {
    const rows = earningByCurrency.get(source.currencyId) ?? [];
    rows.push(source);
    earningByCurrency.set(source.currencyId, rows);
  }
  const offersByCurrency = new Map<number, typeof VENDOR_OFFERS>();
  for (const offer of VENDOR_OFFERS) {
    for (const cost of offer.costs) {
      if (cost.kind !== "currency") continue;
      const rows = offersByCurrency.get(cost.currencyId) ?? [];
      rows.push(offer);
      offersByCurrency.set(cost.currencyId, rows);
    }
  }
  const locationLabels = new Map<string, string>([["unmapped", "Account-wide or unmapped"]]);
  for (const location of [
    ...EARNING_SOURCES.map((source) => source.location),
    ...VENDOR_OFFERS.map((offer) => offer.location),
  ]) {
    if (!location) continue;
    locationLabels.set(`region:${location.region}`, location.region);
    locationLabels.set(`map:${location.mapSlug}`, `${location.map} — ${location.region}`);
  }
  const currencies = NON_COIN_CURRENCIES.filter((currency) => {
    const sources = earningByCurrency.get(currency.id) ?? [];
    const offers = offersByCurrency.get(currency.id) ?? [];
    const balance = wallet.balances.has(currency.id)
      ? (wallet.balances.get(currency.id) ?? 0)
      : null;
    const personalized = [...sources, ...offers].some(
      (entry) =>
        evaluateActivityRequirement(entry.requirement, selectedActivities, "mine").included,
    );
    return walletRowMatches(
      {
        id: currency.id,
        balance,
        personalized,
        wishlist: used.has(currency.id),
        tracked: tracked.has(currency.id),
        earnLocations: sources.flatMap((source) => walletLocationKeys(source.location)),
        spendLocations: offers.flatMap((offer) => walletLocationKeys(offer.location)),
      },
      { show, locations, locationMode, hideEmpty },
    );
  }).sort(walletOrder(wallet.balances, sort));
  return (
    <div className="mx-auto w-full max-w-screen-2xl py-4 md:py-0">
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
      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <form className="grid min-w-0 gap-4 rounded-xl border border-line bg-panel p-4 lg:col-start-2 lg:row-start-1">
          <label className="grid gap-2 text-sm font-semibold">
            Sort balances
            <select
              name="sort"
              defaultValue={sort}
              className="rounded-md border border-line bg-ink px-3 py-2 font-normal text-paper"
            >
              <option value="relevance">Relevance · common first</option>
              <option value="amount">Amount · highest first</option>
              <option value="name">Name · A–Z</option>
            </select>
          </label>
          <div className="grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <fieldset className="rounded-lg border border-line p-3">
              <legend className="px-1 text-sm font-semibold text-paper">Show</legend>
              <p className="mb-2 text-xs text-mute">Leave unchecked for the full catalog.</p>
              <div className="mt-1 grid gap-2 text-sm text-paper">
                {[
                  ["personalized", "Personalized"],

                  ["held", "Held"],
                  ["wishlist", "Used by Wishlist"],
                  ["tracked", "Tracked"],
                ].map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      name="show"
                      value={value}
                      defaultChecked={show.includes(value as (typeof show)[number])}
                      className="h-4 w-4 accent-brass"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="rounded-lg border border-line p-3">
              <legend className="px-1 text-sm font-semibold text-paper">Locations</legend>
              <div className="flex flex-wrap gap-3 text-xs text-mute">
                {[
                  ["earn", "Earn here"],
                  ["spend", "Spend here"],
                  ["either", "Either"],
                ].map(([value, label]) => (
                  <label key={value} className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="locationMode"
                      value={value}
                      defaultChecked={locationMode === value}
                      className="accent-brass"
                    />
                    {label}
                  </label>
                ))}
              </div>
              <div className="mt-3 max-h-44 overflow-y-auto pr-2 text-sm text-paper">
                {[...locationLabels]
                  .sort(
                    ([aKey, a], [bKey, b]) =>
                      Number(bKey.startsWith("region:")) - Number(aKey.startsWith("region:")) ||
                      a.localeCompare(b),
                  )
                  .map(([value, label]) => (
                    <label key={value} className="flex items-center gap-2 py-1">
                      <input
                        type="checkbox"
                        name="location"
                        value={value}
                        defaultChecked={locations.includes(value)}
                        className="h-4 w-4 accent-brass"
                      />
                      {label}
                    </label>
                  ))}
              </div>
            </fieldset>
          </div>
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
          <div className="flex flex-wrap items-center gap-3">
            <button className="rounded-md bg-brass px-4 py-2 font-semibold text-ink">Apply</button>
            <Link href="/wallets" className="text-sm text-brass underline">
              Clear filters
            </Link>
            <span className="text-xs text-mute">
              {show.includes("full") ? "Full catalog" : show.length + " selected"} ·{" "}
              {locations.length} location
              {locations.length === 1 ? "" : "s"} selected
            </span>
          </div>
        </form>
        <section aria-label="Currency balances" className="min-w-0 lg:col-start-1 lg:row-start-1">
          <p className="text-xs text-mute">
            Held currencies first · Showing {currencies.length.toLocaleString()} of{" "}
            {NON_COIN_CURRENCIES.length.toLocaleString()} public non-Coin currencies · catalog
            refreshed {CATALOG_META.refreshedAt.slice(0, 10)}
          </p>
          {wallet.state === "missing-permission" ? (
            <p className="mt-4 rounded-xl border border-bad/40 p-4 text-sm text-bad">
              Wallet permission is missing from the connected API key. Balances remain unavailable,
              not zero.
            </p>
          ) : null}
          <div className="mt-5 overflow-hidden rounded-xl border border-line bg-panel">
            {currencies.map((currency) => {
              const balance = wallet.balances.get(currency.id);
              const sources = earningByCurrency.get(currency.id) ?? [];
              const wikiFallback = wikiCurrencyFallbackFor(currency.id, EARNING_SOURCES);
              const offers = offersByCurrency.get(currency.id) ?? [];
              return (
                <details key={currency.id} className="group border-t border-line first:border-t-0">
                  <summary className="flex cursor-pointer list-none items-center gap-4 px-4 py-4 hover:bg-canopy [&::-webkit-details-marker]:hidden">
                    <CurrencyIcon currency={currency} />
                    <div className="min-w-0 flex-1">
                      <h2 className="font-semibold text-paper">
                        {currency.name || `Currency ${currency.id}`}
                      </h2>
                      <p className="truncate text-sm text-mute">
                        {currency.description?.replace(/<[^>]+>/g, "")}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-lg font-semibold text-paper">
                        {formatWalletBalance(balance)}
                      </p>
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
                        {profile ? (
                          <div className="mt-4">
                            <PinButton
                              kind="currency"
                              title={`Earn ${currency.name || `Currency ${currency.id}`}`}
                              profileId={profile.id}
                              payload={{
                                currencyId: currency.id,
                                summary:
                                  sources[0]?.name ??
                                  `Open the earning routes for ${currency.name || `Currency ${currency.id}`}.`,
                                href: `/wallets/${currency.id}`,
                              }}
                            />
                          </div>
                        ) : null}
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
        </section>
      </div>
    </div>
  );
}
