import Link from "next/link";
import { ActivityBadge, CostList } from "@/components/catalog-ui";
import {
  evaluateActivityRequirement,
  readActivityPreferences,
  type ActivityView,
} from "@/lib/activities";
import { getDb } from "@/lib/db";
import { EARNING_SOURCES, VENDOR_OFFERS, currencyById } from "@/lib/marketplace-catalog";
import { getActiveProfile } from "@/lib/session";
import { listWishlistGoals, wishlistProgress, readWalletState } from "@/lib/wishlist";

export default async function MapPlanningPage({
  params,
  searchParams,
}: {
  params: Promise<{ mapSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { mapSlug } = await params;
  const query = await searchParams;
  const view: ActivityView = query.activities === "all" ? "all" : "mine";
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
  const sources = EARNING_SOURCES.filter(
    (source) =>
      source.location?.mapSlug === mapSlug &&
      evaluateActivityRequirement(source.requirement, selected, view).included,
  );
  const offers = VENDOR_OFFERS.filter(
    (offer) =>
      offer.location?.mapSlug === mapSlug &&
      evaluateActivityRequirement(offer.requirement, selected, view).included,
  );
  const allLocations = [
    ...sources.map((source) => source.location!),
    ...offers.map((offer) => offer.location!),
  ];
  const location = allLocations[0];
  const progress = profile
    ? listWishlistGoals(db, profile.id)
        .map((goal) => wishlistProgress(goal, wallet, selected))
        .filter((entry) => !entry.goal.acquired && entry.offer?.location?.mapSlug === mapSlug)
    : [];
  if (!location)
    return (
      <section className="rounded-xl border border-line p-6">
        <h1 className="text-xl text-paper">Map not indexed</h1>
        <Link href="/marketplace" className="mt-3 inline-block text-brass underline">
          Back to Marketplace
        </Link>
      </section>
    );
  return (
    <div className="mx-auto max-w-6xl py-4 md:py-0">
      <Link href="/marketplace" className="text-sm text-brass underline">
        ← Marketplace
      </Link>
      <h1 className="mt-4 font-display text-4xl text-paper">{location.map}</h1>
      <p className="text-sm text-mute">
        {location.region}
        {location.release ? ` · ${location.release}` : ""}
      </p>
      <div className="mt-6 grid gap-5 lg:grid-cols-3">
        <section>
          <h2 className="font-display text-2xl text-paper">Earn here</h2>
          <div className="mt-3 grid gap-3">
            {sources.map((source) => (
              <article key={source.id} className="rounded-xl border border-line bg-panel p-4">
                <h3 className="font-semibold text-paper">{source.name}</h3>
                <p className="mt-1 text-sm text-mute">
                  Pays {currencyById(source.currencyId)?.name ?? `Currency ${source.currencyId}`};{" "}
                  {source.payout ? `${source.payout.min}–${source.payout.max}` : "amount varies"}.
                </p>
                <div className="mt-2">
                  <ActivityBadge
                    match={evaluateActivityRequirement(source.requirement, selected, view)}
                  />
                </div>
              </article>
            ))}
            {sources.length === 0 ? (
              <p className="text-sm text-mute">No matching verified earning sources here.</p>
            ) : null}
          </div>
        </section>
        <section>
          <h2 className="font-display text-2xl text-paper">Buy here</h2>
          <div className="mt-3 grid gap-3">
            {offers.map((offer) => (
              <article key={offer.id} className="rounded-xl border border-line bg-panel p-4">
                <h3 className="font-semibold text-paper">
                  <Link
                    href={`/marketplace?q=${encodeURIComponent(offer.reward.name)}&mode=all&activities=${view}`}
                    className="text-brass underline underline-offset-4"
                  >
                    {offer.reward.name}
                  </Link>
                </h3>
                <p className="text-sm text-mute">
                  {offer.vendor} · {offer.location?.area}
                </p>
                <CostList costs={offer.costs} />
                <p className="mt-2 text-xs text-mute">
                  Open the reward to compare eligible routes and add the selected offer to Wishlist.
                </p>
              </article>
            ))}
            {offers.length === 0 ? (
              <p className="text-sm text-mute">No matching indexed offers here.</p>
            ) : null}
          </div>
        </section>
        <section>
          <h2 className="font-display text-2xl text-paper">Wishlist progress here</h2>
          <div className="mt-3 grid gap-3">
            {progress.map((entry) => (
              <article key={entry.goal.id} className="rounded-xl border border-line bg-panel p-4">
                <Link
                  href={`/wishlist#goal-${entry.goal.id}`}
                  className="font-semibold text-brass underline"
                >
                  {entry.offer?.reward.name}
                </Link>
                <p className="mt-1 text-sm text-mute">
                  {entry.components
                    .filter((component) => (component.stillNeeded ?? 0) > 0)
                    .map(
                      (component) =>
                        `${component.stillNeeded ?? "?"} ${component.label} still needed`,
                    )
                    .join(" · ") || "Known price components are covered."}
                </p>
              </article>
            ))}
            {progress.length === 0 ? (
              <p className="text-sm text-mute">No saved goals currently point here.</p>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}
