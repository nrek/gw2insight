"use client";

import { faHashtag } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AddToWishlist } from "@/components/wishlist-actions";
import { ItemTip } from "@/components/item-tip";
import { Coins } from "@/components/coins";
import type {
  MarketplaceCategory,
  MarketplaceFilters,
  MarketplaceReward,
} from "@/lib/marketplace-view";
import {
  marketplaceColumns,
  marketplaceHeading,
  marketplacePageForResize,
} from "@/lib/marketplace-layout";
import { rarityFrame, rarityText } from "@/lib/rarity";

type WalletSummary = { id: number; name: string; amount: number | null; icon: string | null };

function RewardIcon({ icon }: { icon: string | null }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [icon]);

  if (icon && !failed) {
    return (
      <img src={icon} alt="" className="h-16 w-16 object-contain" onError={() => setFailed(true)} />
    );
  }
  return (
    <span
      role="img"
      aria-label="No reward image available"
      className="flex h-16 w-16 items-center justify-center rounded border border-line text-mute"
    >
      <FontAwesomeIcon icon={faHashtag} className="h-7 w-7" />
    </span>
  );
}

function CostList({
  costs,
  names,
}: {
  costs: MarketplaceReward["offer"]["costs"];
  names: Record<number, string>;
}) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-paper">
      {costs.map((cost, index) => (
        <li key={`${cost.kind}-${index}`}>
          {cost.kind === "coin" ? (
            <Coins copper={cost.amount} />
          ) : (
            <>
              {cost.amount.toLocaleString()}{" "}
              {cost.kind === "item"
                ? cost.name
                : (names[cost.currencyId] ?? `Currency ${cost.currencyId}`)}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function MarketplaceBrowser({
  rewards,
  filters,
  categories,
  categoryCounts,
  currencyNames,
  wallet,
  walletState,
  fallbackReason,
  page,
  columns,
  total,
  fullCatalogTotal,
  savedCount,
  currencyOptions,
  mapOptions,
}: {
  rewards: MarketplaceReward[];
  filters: MarketplaceFilters;
  categories: MarketplaceCategory[];
  categoryCounts: Record<MarketplaceCategory, number>;
  currencyNames: Record<number, string>;
  wallet: WalletSummary[];
  walletState: string;
  fallbackReason: string | null;
  page: number;
  columns: number;
  total: number;
  fullCatalogTotal: number;
  savedCount: number;
  currencyOptions: Array<{ id: number; name: string }>;
  mapOptions: Array<{ slug: string; name: string }>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const gridRef = useRef<HTMLDivElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterCount =
    Number(Boolean(filters.source)) +
    Number(Boolean(filters.coinOnly)) +
    filters.categories.length +
    Number(Boolean(filters.currencyId)) +
    Number(Boolean(filters.mapSlug)) +
    Number(filters.activities === "all");
  const [query, setQuery] = useState(filters.query);
  const [details, setDetails] = useState<MarketplaceReward | null>(null);
  const itemId = details?.offers.find((offer) => offer.reward.itemId)?.reward.itemId;
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pageSize = columns * 5;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);

  function navigate(
    changes: Record<string, string | null>,
    options: { replace?: boolean; resetPage?: boolean } = {},
  ) {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, value);
    }
    if (options.resetPage) next.delete("page");
    const href = `${pathname}?${next.toString()}`;
    if (options.replace) router.replace(href, { scroll: false });
    else router.push(href, { scroll: false });
  }

  useEffect(() => {
    if (query === filters.query) return;
    const timeout = window.setTimeout(
      () => navigate({ q: query || null }, { replace: true, resetPage: true }),
      300,
    );
    return () => window.clearTimeout(timeout);
    // `filters.query` is the server-confirmed value; navigation is intentionally derived from it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, filters.query]);

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      if (width <= 0) return;
      const gap = Number.parseFloat(getComputedStyle(grid).columnGap) || 0;
      const nextColumns = marketplaceColumns(width, gap);
      if (nextColumns === columns) return;
      const nextSize = nextColumns * 5;
      const nextPage = marketplacePageForResize(page, pageSize, nextSize, total);
      navigate(
        { columns: String(nextColumns), page: nextPage > 1 ? String(nextPage) : null },
        { replace: true },
      );
    });
    observer.observe(grid);
    return () => observer.disconnect();
    // Query navigation must only happen when the measured capacity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns, page, pageSize, total]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (details && !dialog.open) dialog.showModal();
    if (!details && dialog.open) dialog.close();
  }, [details]);

  const selectedCategories = new Set(filters.categories);

  useEffect(() => {
    setQuery(filters.query);
  }, [filters.query]);

  function toggleCategory(category: MarketplaceCategory) {
    const next = new Set(selectedCategories);
    if (next.has(category)) next.delete(category);
    else next.add(category);
    navigate({ categories: [...next].join(",") || null }, { resetPage: true });
  }

  const visiblePages = Array.from(
    new Set(
      [1, page - 1, page, page + 1, pageCount].filter((value) => value >= 1 && value <= pageCount),
    ),
  );

  return (
    <div className="w-full">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl text-paper md:hidden">Marketplace</h1>
          <p className="text-sm text-mute">{fullCatalogTotal.toLocaleString()} rewards</p>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <button
            type="button"
            className="rounded-md border border-line px-3 py-2 text-brass"
            onClick={() => navigate({ seed: crypto.randomUUID(), sort: "random", page: null })}
          >
            Shuffle
          </button>
          <Link href="/wishlist" className="text-brass underline">
            Wishlist ({savedCount})
          </Link>
        </div>
      </header>

      {fallbackReason ? (
        <p className="mt-4 rounded-lg border border-brass/40 bg-panel p-3 text-sm text-brass">
          Showing all offers · {fallbackReason}
        </p>
      ) : null}

      <div className="mt-4 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 lg:order-first">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="marketplace-results" className="text-lg text-paper" tabIndex={-1}>
                {first.toLocaleString()}–{last.toLocaleString()} of {total.toLocaleString()} rewards
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  navigate({ mode: filters.mode === "buy" ? "all" : "buy" }, { resetPage: true })
                }
                className="rounded-md border border-line px-3 py-2 text-sm text-brass"
              >
                {filters.mode === "buy" ? "Browse all offers" : "Can buy now"}
              </button>
              <select
                aria-label="Sort rewards"
                value={filters.sort}
                onChange={(event) => navigate({ sort: event.target.value }, { resetPage: true })}
                className="rounded-md border border-line bg-ink px-3 py-2 text-sm text-paper"
              >
                <option value="random">Shuffled</option>
                <option value="az">A–Z</option>
                <option value="za">Z–A</option>
              </select>
            </div>
          </div>

          <div
            ref={gridRef}
            className="mt-5 grid justify-start gap-[9px] sm:gap-3 lg:gap-[17px]"
            style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
            aria-live="polite"
          >
            {rewards.map((reward) => (
              <article
                key={reward.key}
                className="flex min-h-[340px] min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-panel"
                style={rarityFrame(reward.rarity)}
              >
                <button
                  type="button"
                  onClick={() => setDetails(reward)}
                  className="flex flex-1 flex-col text-left"
                  aria-label={`View details for ${reward.name}`}
                >
                  <span className="flex h-28 w-full items-center justify-center bg-ink/60">
                    <RewardIcon icon={reward.icon} />
                  </span>
                  <span className="flex flex-1 flex-col p-4">
                    <span className="text-xs tracking-[0.15em] text-brass uppercase">
                      {reward.category}
                    </span>
                    <span
                      className="mt-1 font-display text-xl text-paper"
                      style={rarityText(reward.rarity)}
                    >
                      {reward.name}
                    </span>
                    <span className="mt-1 text-xs text-mute">
                      {reward.offer.quantity > 1 ? `${reward.offer.quantity} received · ` : ""}
                      {reward.offer.source === "trading-post"
                        ? "Trading Post · snapshot"
                        : "Vendor"}
                      {reward.offers.length > 1 && ` · ${reward.offers.length} offers`}
                    </span>
                    <span className="mt-auto pt-4">
                      <CostList costs={reward.offer.costs} names={currencyNames} />
                    </span>
                  </span>
                </button>
                <div className="border-t border-line p-3">
                  {reward.savedGoalId ? (
                    <Link
                      href={`/wishlist#goal-${reward.savedGoalId}`}
                      className="block text-center text-sm text-brass underline"
                    >
                      Saved · manage goal
                    </Link>
                  ) : (
                    <AddToWishlist
                      key={reward.offer.id}
                      offerId={reward.offer.id}
                      rewardName={reward.name}
                    />
                  )}
                </div>
              </article>
            ))}
          </div>

          {rewards.length === 0 ? (
            <section className="mt-5 rounded-xl border border-line p-6">
              <h2 className="text-lg text-paper">No matching rewards</h2>
              <p className="mt-2 text-sm text-mute">Try clearing filters or browsing all offers.</p>
              <button
                type="button"
                onClick={() => router.push(pathname)}
                className="mt-4 text-sm text-brass underline"
              >
                Clear filters
              </button>
            </section>
          ) : null}

          {pageCount > 1 ? (
            <nav
              className="mt-6 flex flex-wrap items-center justify-center gap-2 text-sm"
              aria-label="Marketplace pages"
            >
              <button
                disabled={page === 1}
                onClick={() => navigate({ page: String(page - 1) })}
                className="rounded border border-line px-3 py-2 disabled:opacity-40"
              >
                Previous
              </button>
              {visiblePages.map((value, index) => (
                <span key={value} className="contents">
                  {index > 0 && value - visiblePages[index - 1] > 1 ? (
                    <span aria-hidden>…</span>
                  ) : null}
                  <button
                    aria-current={value === page ? "page" : undefined}
                    onClick={() => navigate({ page: value === 1 ? null : String(value) })}
                    className="min-w-10 rounded border border-line px-3 py-2"
                  >
                    {value}
                  </button>
                </span>
              ))}
              <button
                disabled={page === pageCount}
                onClick={() => navigate({ page: String(page + 1) })}
                className="rounded border border-line px-3 py-2 disabled:opacity-40"
              >
                Next
              </button>
            </nav>
          ) : null}
        </div>

        <aside className="order-first rounded-xl border border-line bg-panel p-4 lg:order-last lg:sticky lg:top-4 lg:max-h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] xl:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
          <div className="flex items-end gap-2">
            <label className="grid min-w-0 flex-1 gap-1 text-sm text-mute">
              Search Marketplace
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Reward, vendor, map, currency"
                className="min-h-11 min-w-0 rounded-md border border-line bg-ink px-3 py-2 text-base text-paper"
              />
            </label>
            <button
              type="button"
              className="min-h-11 rounded-md border border-line px-2 text-sm text-brass lg:hidden"
              aria-expanded={filtersOpen}
              aria-controls="marketplace-filters"
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              {filtersOpen ? "Hide filters" : "Filters"}
              {filterCount ? ` (${filterCount})` : ""}
            </button>
          </div>
          <div id="marketplace-filters" className={filtersOpen ? "block" : "hidden lg:block"}>
            <label className="mt-4 grid gap-2 text-sm font-semibold text-paper">
              Source
              <select
                className="min-h-11 rounded-md border border-line bg-ink px-3 text-sm font-normal text-paper"
                value={filters.source ?? ""}
                onChange={(event) =>
                  navigate(
                    {
                      source: event.target.value || null,
                      ...(event.target.value === "trading-post"
                        ? { map: null, currency: null }
                        : {}),
                    },
                    { resetPage: true },
                  )
                }
              >
                <option value="">All sources</option>
                <option value="vendor">Vendors</option>
                <option value="trading-post">Trading Post</option>
              </select>
            </label>
            <label className="mt-3 flex items-center gap-2 text-sm text-mute">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={!!filters.coinOnly}
                onChange={(event) =>
                  navigate(
                    {
                      coinOnly: event.target.checked ? "1" : null,
                      ...(event.target.checked ? { currency: null } : {}),
                    },
                    { resetPage: true },
                  )
                }
              />
              Coin only
            </label>
            <fieldset className="mt-5">
              <legend className="text-sm font-semibold text-paper">Categories</legend>
              <div className="mt-2 grid gap-2">
                {categories.map((category) => (
                  <label key={category} className="flex items-center gap-2 text-sm text-mute">
                    <input
                      type="checkbox"
                      checked={selectedCategories.has(category)}
                      onChange={() => toggleCategory(category)}
                      className="h-4 w-4"
                    />
                    <span>{category}</span>
                    <span className="ml-auto tabular-nums">
                      {categoryCounts[category].toLocaleString()}
                    </span>
                  </label>
                ))}
              </div>
              <button
                type="button"
                onClick={() => navigate({ categories: null }, { resetPage: true })}
                className="mt-3 text-xs text-brass underline"
              >
                Clear categories
              </button>
            </fieldset>
            <details className="mt-5 border-t border-line pt-4">
              <summary className="text-sm font-semibold text-paper">Advanced filters</summary>
              <div className="mt-3 grid gap-3">
                <label className="grid gap-1 text-xs text-mute">
                  Currency
                  <select
                    disabled={filters.coinOnly || filters.source === "trading-post"}
                    value={filters.currencyId ?? ""}
                    onChange={(event) =>
                      navigate({ currency: event.target.value || null }, { resetPage: true })
                    }
                    className="rounded-md border border-line bg-ink px-3 py-2 text-paper"
                  >
                    <option value="">
                      {filters.coinOnly || filters.source === "trading-post"
                        ? "Coin"
                        : "Any currency"}
                    </option>
                    {currencyOptions.map((currency) => (
                      <option key={currency.id} value={currency.id}>
                        {currency.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs text-mute">
                  Map or mode
                  <select
                    disabled={filters.source === "trading-post"}
                    value={filters.mapSlug}
                    onChange={(event) =>
                      navigate({ map: event.target.value || null }, { resetPage: true })
                    }
                    className="rounded-md border border-line bg-ink px-3 py-2 text-paper"
                  >
                    <option value="">Any map or mode</option>
                    {mapOptions.map((map) => (
                      <option key={map.slug} value={map.slug}>
                        {map.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-xs text-mute">
                  Activity scope
                  <select
                    value={filters.activities}
                    onChange={(event) =>
                      navigate({ activities: event.target.value }, { resetPage: true })
                    }
                    className="rounded-md border border-line bg-ink px-3 py-2 text-paper"
                  >
                    <option value="mine">My Activities</option>
                    <option value="all">All Activities</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() =>
                    navigate(
                      {
                        q: null,
                        source: null,
                        coinOnly: null,
                        categories: null,
                        currency: null,
                        map: null,
                        activities: null,
                        mode: "all",
                      },
                      { resetPage: true },
                    )
                  }
                  className="w-fit text-xs text-brass underline"
                >
                  Clear all filters
                </button>
              </div>
            </details>
            <section className="mt-5 border-t border-line pt-4">
              <h2 className="text-sm font-semibold text-paper">Relevant wallet</h2>
              <p className="mt-1 text-xs text-mute">Snapshot: {walletState}</p>
              <ul className="mt-3 grid gap-2">
                {wallet.map((entry) => (
                  <li key={entry.id} className="flex items-center gap-2 text-sm">
                    {entry.icon ? (
                      <img
                        src={entry.icon}
                        alt=""
                        className="h-5 w-5 rounded-full object-contain"
                      />
                    ) : null}
                    <span className="truncate text-mute">{entry.name}</span>
                    <span className="ml-auto tabular-nums text-paper">
                      {entry.amount === null ? (
                        "--"
                      ) : entry.id === 1 ? (
                        <Coins copper={entry.amount} />
                      ) : (
                        entry.amount.toLocaleString()
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </aside>
      </div>

      <dialog
        ref={dialogRef}
        className="m-auto max-h-[90dvh] w-[min(720px,calc(100%-2rem))] rounded-xl border border-line bg-overlay p-0 text-paper backdrop:bg-black/70"
        style={rarityFrame(details?.rarity)}
        onClose={() => setDetails(null)}
        onClick={(event) => {
          if (event.target === dialogRef.current) setDetails(null);
        }}
      >
        {details ? (
          <div className="p-5 md:p-7">
            <div className="flex items-start gap-4">
              <button
                type="button"
                onClick={() => setDetails(null)}
                aria-label="Close details"
                className="order-last shrink-0 rounded border border-line px-3 py-1 text-xl"
              >
                ×
              </button>
              {itemId ? (
                <ItemTip
                  key={itemId}
                  view="traits"
                  label={`View item details and stats for ${details.name}`}
                  seed={{
                    id: itemId,
                    name: details.name,
                    icon: details.icon,
                    rarity: details.rarity,
                    itemType: details.category,
                  }}
                >
                  <span className="flex flex-col items-center gap-1 text-xs text-brass underline underline-offset-2 hover:text-paper">
                    <RewardIcon icon={details.icon} />
                    Item details
                  </span>
                </ItemTip>
              ) : (
                <RewardIcon icon={details.icon} />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs tracking-[0.15em] text-brass uppercase">
                  {marketplaceHeading(details.category, details.type)}
                </p>
                <h2
                  className="mt-1 font-display text-3xl text-paper"
                  style={rarityText(details.rarity)}
                >
                  {details.name}
                </h2>
              </div>
            </div>
            <div className="mt-6 grid gap-3">
              {details.offers.map((offer) => (
                <section
                  key={offer.id}
                  className={`rounded-lg border p-4 ${offer.id === details.offer.id ? "border-brass" : "border-line"}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-paper">{offer.vendor}</h3>
                      <p className="text-xs text-mute">
                        {offer.source === "trading-post"
                          ? "Lowest sell price per item at refresh"
                          : offer.location
                            ? `${offer.location.map} · ${offer.location.area}`
                            : "Account-wide or game-mode vendor"}
                      </p>
                    </div>
                    {offer.id === details.offer.id ? (
                      <span className="text-xs text-brass">Selected route</span>
                    ) : null}
                  </div>
                  <div className="mt-3">
                    <CostList costs={offer.costs} names={currencyNames} />
                  </div>
                  {offer.unlockRequirement ? (
                    <p className="mt-2 text-sm text-brass">
                      Requirement: {offer.unlockRequirement}
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <a
                      href={offer.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-brass underline"
                    >
                      {offer.source === "trading-post"
                        ? "Price snapshot · " +
                          offer.verifiedAt.slice(0, 16).replace("T", " ") +
                          " UTC"
                        : "Source · verified " + offer.verifiedAt}
                    </a>
                    {details.savedGoalId ? (
                      <Link
                        href={`/wishlist#goal-${details.savedGoalId}`}
                        className="text-sm text-brass underline"
                      >
                        Manage saved goal
                      </Link>
                    ) : (
                      <AddToWishlist key={offer.id} offerId={offer.id} rewardName={details.name} />
                    )}
                  </div>
                </section>
              ))}
            </div>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
