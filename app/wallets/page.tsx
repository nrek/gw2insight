import Link from "next/link";
import { CurrencyIcon } from "@/components/catalog-ui";
import { CURRENCIES, EARNING_SOURCES, VENDOR_OFFERS } from "@/lib/marketplace-catalog";
import { getDb } from "@/lib/db";
import { getActiveProfile } from "@/lib/session";
import { listWishlistGoals, readWalletState, wishlistCurrencyIds } from "@/lib/wishlist";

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
  const filter = params.filter === "held" || params.filter === "wishlist" ? params.filter : "all";
  const currencies = CURRENCIES.filter((currency) => {
    const discoverable =
      wallet.balances.has(currency.id) ||
      EARNING_SOURCES.some((source) => source.currencyId === currency.id) ||
      VENDOR_OFFERS.some((offer) =>
        offer.costs.some((cost) => cost.kind === "currency" && cost.currencyId === currency.id),
      );
    if (!discoverable || (query && !currency.name.toLowerCase().includes(query))) return false;
    if (filter === "held") return (wallet.balances.get(currency.id) ?? 0) > 0;
    if (filter === "wishlist") return used.has(currency.id);
    return true;
  });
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
          <option value="all">All discoverable</option>
          <option value="held">Held</option>
          <option value="wishlist">Used by Wishlist</option>
        </select>
        <button className="rounded-md bg-brass px-4 py-2 font-semibold text-ink">Apply</button>
      </form>
      {wallet.state === "missing-permission" ? (
        <p className="mt-4 rounded-xl border border-bad/40 p-4 text-sm text-bad">
          Wallet permission is missing from the connected API key. Balances remain unknown, not
          zero.
        </p>
      ) : null}
      <div className="mt-5 overflow-hidden rounded-xl border border-line bg-panel">
        {currencies.map((currency) => (
          <Link
            key={currency.id}
            href={`/wallets/${currency.id}`}
            className="flex items-center gap-4 border-t border-line px-4 py-4 first:border-t-0 hover:bg-canopy"
          >
            <CurrencyIcon currency={currency} />
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-paper">{currency.name}</h2>
              <p className="truncate text-sm text-mute">{currency.description}</p>
            </div>
            <div className="text-right">
              <p className="text-lg font-semibold text-paper">
                {wallet.balances.has(currency.id)
                  ? wallet.balances.get(currency.id)!.toLocaleString()
                  : "Unknown"}
              </p>
              {used.has(currency.id) ? (
                <p className="text-xs text-brass">Used by Wishlist</p>
              ) : null}
            </div>
          </Link>
        ))}
        {currencies.length === 0 ? (
          <p className="p-6 text-sm text-mute">
            No currencies match this view. This is an indexed query with no matching results.
          </p>
        ) : null}
      </div>
    </div>
  );
}
