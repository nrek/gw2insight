import Link from "next/link";
import { Coins } from "@/components/coins";
import { ItemTip } from "@/components/item-tip";
import { getDb } from "@/lib/db";
import { rarityFrame, rarityText } from "@/lib/rarity";
import { searchTradingPost } from "@/lib/trading-post";

export default async function TradingPostPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const quotes = searchTradingPost(getDb(), query);
  return (
    <section className="mx-auto max-w-5xl">
      <p className="text-xs tracking-[0.18em] text-brass uppercase">Wallets</p>
      <h1 className="mt-2 font-display text-4xl text-paper">Trading Post</h1>
      <p className="mt-3 max-w-3xl text-fog">
        Search observed buy and sell prices. ArenaNet does not expose account orders or sales to
        this app, so this view never claims order status or purchase availability.
      </p>
      <form className="mt-6 flex max-w-2xl gap-2" action="/trading-post">
        <input
          name="q"
          defaultValue={query}
          placeholder="Search priced items…"
          aria-label="Trading Post item search"
          className="min-w-0 flex-1 rounded-md border border-line bg-ink px-3 py-2 text-paper outline-none focus:border-brass"
        />
        <button className="rounded-md bg-brass px-4 py-2 font-semibold text-ink">Search</button>
      </form>
      {query && quotes.length === 0 ? (
        <p className="mt-6 text-mute">No cached Trading Post quote matches “{query}”.</p>
      ) : null}
      <div className="mt-6 grid gap-3">
        {quotes.map((quote) => (
          <article
            key={quote.id}
            className="grid gap-4 rounded-xl border border-line bg-panel p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto] sm:items-center"
          >
            <ItemTip seed={{ ...quote, description: null }}>
              <span className="flex items-center gap-3">
                {quote.icon ? (
                  <img
                    src={quote.icon}
                    alt=""
                    width={36}
                    height={36}
                    style={rarityFrame(quote.rarity)}
                    className="h-9 w-9 rounded"
                  />
                ) : null}
                <span>
                  <span className="block font-semibold" style={rarityText(quote.rarity)}>
                    {quote.name}
                  </span>
                  <span className="text-xs text-mute">
                    {quote.itemType ?? "Item"} · quote {quote.fetchedAt}
                  </span>
                </span>
              </span>
            </ItemTip>
            <p className="text-sm">
              <span className="text-mute">Highest buy</span>
              <br />
              {quote.buy === null ? "—" : <Coins copper={quote.buy} />}
            </p>
            <p className="text-sm">
              <span className="text-mute">Lowest sell</span>
              <br />
              {quote.sell === null ? "—" : <Coins copper={quote.sell} />}
            </p>
            <Link
              href={`/find-item?q=${encodeURIComponent(quote.name)}`}
              className="text-sm text-brass underline"
            >
              Find holdings
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
