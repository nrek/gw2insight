import Link from "next/link";
import { ActivityBadge, CostList, OfferLocation } from "@/components/catalog-ui";
import { WishlistGoalActions } from "@/components/wishlist-actions";
import { readActivityPreferences } from "@/lib/activities";
import { getDb } from "@/lib/db";
import { getActiveProfile } from "@/lib/session";
import { listWishlistGoals, readWalletState, wishlistProgress } from "@/lib/wishlist";

export default async function WishlistPage() {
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
  const goals = profile ? listWishlistGoals(db, profile.id) : [];
  const rows = goals.map((goal) => wishlistProgress(goal, wallet, selected));
  const totals = new Map<string, number>();
  for (const row of rows.filter((entry) => !entry.goal.acquired))
    for (const component of row.components)
      totals.set(component.label, (totals.get(component.label) ?? 0) + component.required);
  return (
    <div className="mx-auto max-w-6xl py-4 md:py-0">
      <h1 className="font-display text-4xl text-paper md:hidden">Wishlist</h1>
      <p className="mt-2 text-sm text-mute">
        Saved rewards stay visible when activity preferences change. Tracking guides Hit List; it
        never reserves or spends currency.
      </p>
      {rows.some((row) =>
        row.components.some(
          (component) =>
            component.held !== null && (totals.get(component.label) ?? 0) > component.held!,
        ),
      ) ? (
        <p className="mt-4 rounded-xl border border-brass/40 p-4 text-sm text-brass">
          Shared-balance conflict: combined selected costs exceed at least one known balance.
          Individual affordability still uses the full balance.
        </p>
      ) : null}
      <div className="mt-5 grid gap-5">
        {rows.map((row) => {
          const offer = row.offer;
          return (
            <article
              id={`goal-${row.goal.id}`}
              key={row.goal.id}
              className={`rounded-xl border bg-panel p-5 ${row.goal.acquired ? "border-good/40 opacity-70" : "border-line"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs tracking-[0.16em] text-brass uppercase">
                    {row.goal.acquired
                      ? "Acquired"
                      : row.goal.tracked
                        ? "Tracked on Hit List"
                        : "Saved"}
                  </p>
                  <h2 className="mt-1 font-display text-2xl text-paper">
                    {offer?.reward.name ?? row.goal.rewardId}
                  </h2>
                  {offer ? (
                    <p className="mt-1 text-sm text-mute">
                      {offer.vendor} · <OfferLocation offer={offer} />
                    </p>
                  ) : null}
                </div>
                {row.activity ? <ActivityBadge match={row.activity} /> : null}
              </div>
              {offer ? (
                <>
                  <div className="mt-4">
                    <p className="text-xs text-mute">
                      Selected offer · {row.purchases} purchase{row.purchases === 1 ? "" : "s"}
                    </p>
                    <CostList costs={offer.costs} multiplier={row.purchases ?? 1} />
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {row.components.map((component, index) => (
                      <div
                        key={`${component.label}-${index}`}
                        className="rounded-lg border border-line p-3"
                      >
                        <p className="font-medium text-paper">{component.label}</p>
                        <p className="text-sm text-mute">
                          Have{" "}
                          {component.held === null ? "unknown" : component.held.toLocaleString()} /
                          Need {component.required.toLocaleString()}
                        </p>
                        <p className="text-sm text-brass">
                          Still needed:{" "}
                          {component.stillNeeded === null
                            ? "unknown"
                            : component.stillNeeded.toLocaleString()}
                          {(component.surplus ?? 0) > 0 ? ` · surplus ${component.surplus}` : ""}
                        </p>
                        {component.kind === "item" ? (
                          <Link
                            href={`/inventory?q=${encodeURIComponent(component.label)}`}
                            className="mt-2 inline-block text-sm text-brass underline underline-offset-4"
                          >
                            Find this item
                          </Link>
                        ) : null}
                      </div>
                    ))}
                  </div>
                  {offer.purchaseLimit ? (
                    <p className="mt-3 text-sm text-mute">Limit: {offer.purchaseLimit}</p>
                  ) : null}
                  {row.changed ? (
                    <p className="mt-3 text-sm text-bad">
                      The selected offer changed or retired. Choose a verified alternative.
                    </p>
                  ) : null}
                  <WishlistGoalActions
                    goalId={row.goal.id}
                    desiredQuantity={row.goal.desiredQuantity}
                    tracked={row.goal.tracked}
                    acquired={row.goal.acquired}
                    offerId={offer.id}
                    alternatives={[offer, ...row.alternatives].map((candidate) => ({
                      id: candidate.id,
                      label: `${candidate.vendor} · ${candidate.location?.map ?? "Game mode"}`,
                    }))}
                  />
                </>
              ) : (
                <p className="mt-4 text-sm text-bad">
                  The selected offer is no longer in the catalog. Keep this goal until a replacement
                  is verified.
                </p>
              )}
            </article>
          );
        })}
        {rows.length === 0 ? (
          <section className="rounded-xl border border-line bg-panel p-6">
            <h2 className="font-display text-2xl text-paper">Nothing saved yet</h2>
            <p className="mt-2 text-sm text-mute">
              Browse Marketplace and add a verified vendor offer.
            </p>
            <a href="/marketplace" className="mt-3 inline-block text-brass underline">
              Open Marketplace
            </a>
          </section>
        ) : null}
      </div>
    </div>
  );
}
