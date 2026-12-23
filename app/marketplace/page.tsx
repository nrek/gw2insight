import { balanceAmounts, balanceKey } from "@/lib/item-balances";
import { MarketplaceBrowser } from "@/components/marketplace-browser";
import { readActivityPreferences, type ActivityView } from "@/lib/activities";
import { getDb } from "@/lib/db";
import { currentMarketplace, ALL_BALANCES, currencyById, VENDOR_OFFERS } from "@/lib/marketplace-catalog";
import {
  buildMarketplaceResults,
  MARKETPLACE_CATEGORIES,
  type MarketplaceCategory,
  type MarketplaceFilters,
  type MarketplaceSort,
} from "@/lib/marketplace-view";
import { getActiveProfile } from "@/lib/session";
import { listWishlistGoals, readWalletState } from "@/lib/wishlist";

function stringParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

function numberParam(
  value: string | string[] | undefined,
  fallback: number,
  min: number,
  max: number,
) {
  const parsed = Number(stringParam(value));
  return Number.isSafeInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

export default async function MarketplacePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const profile = await getActiveProfile();
  const db = getDb();
  const selectedActivities = profile ? readActivityPreferences(db, profile.id) : [];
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
  const requestedMode = stringParam(params.mode);
  const canPersonalize = Boolean(profile) && wallet.state === "fresh";
  const mode: MarketplaceFilters["mode"] =
    requestedMode === "all"
      ? "all"
      : requestedMode === "buy" && canPersonalize
        ? "buy"
        : canPersonalize
          ? "buy"
          : "all";
  // Wiki rows frequently lack activity evidence. Keep those discoverable in searches.
  const requestedActivities = stringParam(params.activities);
  const browsing =
    !profile || params.q || params.source || params.coinOnly || params.currency === "1";
  const activities: ActivityView =
    requestedActivities === "mine" || requestedActivities === "all"
      ? requestedActivities
      : browsing
        ? "all"
        : "mine";
  const sortValue = stringParam(params.sort);
  const sort: MarketplaceSort = sortValue === "az" || sortValue === "za" ? sortValue : "random";
  const allowedCategories = new Set<string>(MARKETPLACE_CATEGORIES);
  const categories = stringParam(params.categories)
    .split(",")
    .filter((value): value is MarketplaceCategory => allowedCategories.has(value));
  const source = stringParam(params.source);
  const filters: MarketplaceFilters = {
    source: source === "vendor" || source === "trading-post" ? source : undefined,
    coinOnly: stringParam(params.coinOnly) === "1",
    query: stringParam(params.q).toLowerCase().trim(),
    currencyId: numberParam(params.currency, 0, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER) || null,
    mapSlug: stringParam(params.map),
    categories,
    activities,
    mode,
    sort,
    seed:
      stringParam(params.seed) ||
      `${profile?.id ?? "public"}:${new Date().toISOString().slice(0, 10)}`,
  };
  const catalog = currentMarketplace();
  const results = buildMarketplaceResults(
    catalog.offers,
    filters,
    selectedActivities,
    wallet,
    goals,
  );
  const columns = numberParam(params.columns, 3, 1, 12);
  const pageSize = columns * 5;
  const requestedPage = numberParam(params.page, 1, 1, Number.MAX_SAFE_INTEGER);
  const pageCount = Math.max(1, Math.ceil(results.filteredTotal / pageSize));
  const page = Math.min(pageCount, requestedPage);
  const rewards = results.rewards.slice((page - 1) * pageSize, page * pageSize);
  const amounts = balanceAmounts(wallet);
  const relevantCurrencyIds = [
    ...new Set(
      rewards.flatMap((reward) =>
        reward.offer.costs.flatMap((cost) => {
          const key = balanceKey(cost);
          return key === null ? [] : [key];
        }),
      ),
    ),
  ].slice(0, 8);
  const walletSummary = relevantCurrencyIds.flatMap((id) => {
    const currency = currencyById(id);
    return currency
      ? [{ id, name: currency.name, icon: currency.icon, amount: id < 0 && !wallet.itemsComplete ? null : amounts.get(id) ?? null }]
      : [];
  });
  const fallbackReason =
    mode === "all" && !canPersonalize
      ? !profile
        ? "choose an account profile to evaluate your holdings"
        : wallet.state === "stale"
          ? "the wallet snapshot is stale; sync the account to confirm affordability"
          : wallet.state === "missing-permission"
            ? "the connected API key cannot read the wallet"
            : "current wallet evidence is unavailable"
      : null;

  return (
    <MarketplaceBrowser
      rewards={rewards}
      filters={filters}
      categories={[...MARKETPLACE_CATEGORIES]}
      categoryCounts={results.categoryCounts}
      currencyNames={Object.fromEntries(ALL_BALANCES.map((currency) => [currency.id, currency.name]))}
      wallet={walletSummary}
      walletState={wallet.state}
      fallbackReason={fallbackReason}
      page={page}
      columns={columns}
      total={results.filteredTotal}
      fullCatalogTotal={catalog.rewardCount}
      savedCount={goals.length}
      currencyOptions={ALL_BALANCES.filter(
        (currency) =>
          currency.id === 1 ||
          VENDOR_OFFERS.some((offer) =>
            offer.costs.some((cost) => balanceKey(cost) === currency.id),
          ),
      ).map((currency) => ({ id: currency.id, name: currency.name }))}
      mapOptions={[
        ...new Map(
          VENDOR_OFFERS.flatMap((offer) =>
            offer.location ? [[offer.location.mapSlug, offer.location.map] as const] : [],
          ),
        ),
      ].map(([slug, name]) => ({ slug, name }))}
    />
  );
}
