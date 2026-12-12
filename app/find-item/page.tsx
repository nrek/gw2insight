import Link from "next/link";
import { ItemTip } from "@/components/item-tip";
import { findItemLocations, personalCoverage } from "@/lib/find-item-page";
import { rarityFrame, rarityText } from "@/lib/rarity";

export default async function FindItemPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.trim() : "";
  const { profile, rows, results } = await findItemLocations(query);
  const coverage = personalCoverage(rows);
  return (
    <section className="mx-auto max-w-5xl">
      <p className="text-xs tracking-[0.18em] text-brass uppercase">Workshop</p>
      <h1 className="mt-2 font-display text-4xl text-paper">Find Item</h1>
      <p className="mt-3 max-w-3xl text-fog">
        Search the indexed item catalog. With a connected profile, results show every verified bag,
        equipped, bank, material-storage, and shared-inventory location.
      </p>
      <form className="mt-6 flex max-w-2xl gap-2" action="/find-item">
        <input
          name="q"
          defaultValue={query}
          placeholder="Search by item name…"
          aria-label="Find item"
          className="min-w-0 flex-1 rounded-md border border-line bg-ink px-3 py-2 text-paper outline-none focus:border-brass"
        />
        <button className="rounded-md bg-brass px-4 py-2 font-semibold text-ink">Search</button>
      </form>
      {!profile ? (
        <p className="mt-4 rounded-lg border border-line bg-panel p-3 text-sm text-mute">
          Public catalog search is available. Choose an account profile to reveal personal
          locations.
        </p>
      ) : !coverage.complete ? (
        <p className="mt-4 rounded-lg border border-line bg-panel p-3 text-sm text-mute">
          Partial account coverage: {coverage.unavailable.join(", ")} could not be read. Missing
          locations are shown as unavailable, never as zero.
        </p>
      ) : null}
      {query && results.length === 0 ? (
        <p className="mt-6 text-lg text-mute">No indexed items match “{query}”.</p>
      ) : null}
      <div className="mt-6 grid gap-4">
        {results.map(({ item, locations }) => (
          <article key={item.id} className="rounded-xl border border-line bg-panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <ItemTip seed={{ ...item, description: null }}>
                <span className="flex items-center gap-3">
                  {item.icon ? (
                    <img
                      src={item.icon}
                      alt=""
                      width={44}
                      height={44}
                      style={rarityFrame(item.rarity)}
                      className="h-11 w-11 rounded"
                    />
                  ) : null}
                  <span>
                    <span className="block text-lg font-semibold" style={rarityText(item.rarity)}>
                      {item.name}
                    </span>
                    <span className="text-sm text-mute">
                      {item.itemType ?? "Item"} · ID {item.id}
                    </span>
                  </span>
                </span>
              </ItemTip>
              <div className="flex flex-wrap gap-2 text-sm">
                <Link
                  href={`/workshop?view=uses&q=${encodeURIComponent(item.name)}`}
                  className="rounded-md border border-brass px-3 py-2 text-brass"
                >
                  Use in Workshop
                </Link>
                <Link
                  href={`/marketplace?q=${encodeURIComponent(item.name)}&mode=all`}
                  className="rounded-md border border-line px-3 py-2 text-paper"
                >
                  Find acquisition routes
                </Link>
              </div>
            </div>
            {profile ? (
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {locations
                  .filter((location) => location.quantity !== null)
                  .map((location) => (
                    <div key={location.key} className="rounded-lg border border-line px-3 py-2">
                      <p className="text-paper">{location.label}</p>
                      <p className="text-sm text-mute">
                        {location.quantity} verified
                        {location.succeededAt ? ` · synced ${location.succeededAt}` : ""}
                        {location.state === "partial" ? " · last usable data" : ""}
                      </p>
                    </div>
                  ))}
                {locations.every((location) => location.quantity === null) ? (
                  <p className="text-sm text-mute">
                    {coverage.complete
                      ? "No holding was found across the fully available personal locations."
                      : "No confirmed holding was found in the available locations. This is not a confirmed zero while coverage is partial."}
                  </p>
                ) : null}
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
