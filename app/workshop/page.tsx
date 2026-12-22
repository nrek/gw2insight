import { pursuitMaterials } from "@/lib/pursuit-materials";
import { Suspense } from "react";
import { MobilePageTitle } from "@/components/page-title";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { IngredientTree } from "@/components/ingredient-tree";
import { ItemChip } from "@/components/item-chip";
import { RawMaterialsBoard } from "@/components/raw-materials";
import { WikiLink } from "@/components/wiki-link";
import { ItemTip } from "@/components/item-tip";
import { getDb } from "@/lib/db";
import { ingredientTrees, treeItemIds } from "@/lib/ingredient-tree";
import { goalCatalogDue, refreshGoalCatalog } from "@/lib/insight/discipline-goals";
import { matchForge, FORGE_CATALOG } from "@/lib/insight/forge";
import { listInsightGoals } from "@/lib/insight/goals";
import { rawMaterialRows } from "@/lib/raw-materials";
import { ensureItems, loadRefinements } from "@/lib/recipes";
import type { CatalogItem } from "@/lib/snapshots";
import { readCharacterContext } from "@/lib/character-context";
import { getActiveProfile } from "@/lib/session";
import { inventoryView, profileFreshness } from "@/lib/view";
import {
  buildWorkshopCards,
  eligibleCounts,
  reservePinned,
  sortWorkshop,
  withinReachCards,
  type WorkshopPreference,
} from "@/lib/workshop";
import { Coins } from "@/components/coins";
import { QuerySelect } from "@/components/query-select";
import { pricesFor } from "@/lib/prices";
import { rarityFrame, rarityText } from "@/lib/rarity";
import {
  activeStations,
  listCraftables,
  listDiscoveries,
  pickStation,
  ratingBands,
} from "@/lib/workshop-craftables";

const VIEWS = [
  { id: "make", label: "Useful Now" },
  { id: "uses", label: "Valuable Now" },
  { id: "within", label: "Within Reach" },
  { id: "discover", label: "Discoveries" },
  { id: "pinned", label: "Pinned" },
] as const;

const PREFS = [
  { id: "own", label: "Use what I own" },
  { id: "gold", label: "Fewest missing units" },
  { id: "steps", label: "Fewest steps" },
] as const;

export default async function WorkshopPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    q?: string;
    pref?: string;
    discipline?: string;
    rating?: string;
  }>;
}) {
  const {
    view: viewQuery = "make",
    q = "",
    pref: prefQuery = "own",
    discipline: disciplineQuery,
    rating: ratingQuery,
  } = await searchParams;
  if (viewQuery === "bags") {
    redirect(q ? `/inventory?q=${encodeURIComponent(q)}` : "/inventory");
  }
  const view = VIEWS.some((entry) => entry.id === viewQuery) ? viewQuery : "make";
  const pref: WorkshopPreference =
    prefQuery === "gold" || prefQuery === "steps" ? prefQuery : "own";
  return (
    <>
      <MobilePageTitle>Workshop</MobilePageTitle>
      <nav aria-label="Workshop views" className="mt-4 flex flex-wrap gap-2">
        {VIEWS.map((entry) => (
          <Link
            prefetch={false}
            key={entry.id}
            href={hrefFor(entry.id, q, pref, disciplineQuery, ratingQuery)}
            className={`rounded-md border px-3 py-2 text-sm ${view === entry.id ? "border-brass bg-canopy text-brass" : "border-line text-paper"}`}
            aria-current={view === entry.id ? "page" : undefined}
          >
            {entry.label}
          </Link>
        ))}
      </nav>

      <Suspense
        key={JSON.stringify([view, q, pref, disciplineQuery, ratingQuery])}
        fallback={
          <p role="status" className="mt-5 text-fog">
            Checking recipes and materials…
          </p>
        }
      >
        {WorkshopResults({ view, q, pref, disciplineQuery, ratingQuery }).catch((error) => {
          console.error("Workshop view failed", view, error);
          return (
            <div role="alert" className="mt-4 app-panel p-4">
              Couldn’t load these recipes. Try another tab or{" "}
              <a className="underline" href={hrefFor(view, q, pref, disciplineQuery, ratingQuery)}>
                retry this view
              </a>
              .
            </div>
          );
        })}
      </Suspense>
    </>
  );
}
async function WorkshopResults({
  view,
  q,
  pref,
  disciplineQuery,
  ratingQuery,
}: {
  view: string;
  q: string;
  pref: WorkshopPreference;
  disciplineQuery?: string;
  ratingQuery?: string;
}) {
  const active = await getActiveProfile();
  const db = getDb();
  if (goalCatalogDue(db))
    after(async () => {
      try {
        await refreshGoalCatalog(db);
      } catch (error) {
        console.warn(
          "Public recipe catalog refresh failed:",
          error instanceof Error ? error.message : "Unavailable.",
        );
      }
    });
  const freshness = active ? profileFreshness(db, active.id) : null;
  const rows = freshness?.rows ?? [];
  const snapshot = Object.fromEntries(rows.map((row) => [row.resource, row]));
  const context = active ? readCharacterContext(db, active.id) : null;
  const eligible = eligibleCounts({
    characters: snapshot.characters?.payload ?? null,
    bank: snapshot.bank?.payload ?? null,
    materials: snapshot.materials?.payload ?? null,
    shared: snapshot.shared?.payload ?? null,
    characterName: context?.characterName ?? null,
  });
  const priorityItems =
    active && view === "make"
      ? await pursuitMaterials(db, active.id, eligible.counts)
      : new Map<number, string>();
  const inventory =
    active && view !== "make" && view !== "discover" ? inventoryView(db, rows, "") : null;
  const refinements =
    ["uses", "within", "pinned"].includes(view) && inventory && inventory.items.length > 0
      ? await loadRefinements(db, inventory.items, eligible.counts)
      : null;
  if (inventory && refinements?.pending)
    after(async () => {
      try {
        await loadRefinements(db, inventory.items, eligible.counts, refinements.pending);
      } catch (error) {
        console.warn("Background recipe refresh failed", error);
      }
    });
  const coverageComplete = inventory
    ? inventory.unavailable.length === 0 && inventory.errors.length === 0
    : false;
  const places = new Map(
    (inventory?.items ?? []).map((item) => [
      item.id,
      { bags: item.bags, bank: item.bank, materials: item.materials, shared: item.shared },
    ]),
  );
  const forge =
    view === "within" || view === "pinned" ? matchForge(FORGE_CATALOG, eligible.counts) : [];
  const cards = sortWorkshop(
    buildWorkshopCards({
      refinements: refinements?.rows ?? [],
      forge,
      places,
      coverageComplete,
    }),
    pref,
  );
  const reserved = reservePinned(
    cards.filter((card) => card.status === "ready"),
    eligible.counts,
  );
  const needle = q.trim().toLowerCase();
  const withinVisible = withinReachCards(cards).filter(
    (card) => !needle || `${card.title} ${card.next}`.toLowerCase().includes(needle),
  );
  const pinned =
    active && view === "pinned"
      ? listInsightGoals(db, active.id).filter((goal) => goal.pinned)
      : [];
  const recipes = snapshot.recipes;
  const accountRecipes = Array.isArray(recipes?.payload)
    ? recipes.payload.filter((id): id is number => typeof id === "number")
    : null;
  const recipeCount = Array.isArray(recipes?.payload) ? recipes.payload.length : null;
  const crafting = context?.character?.crafting ?? null;
  const stations = activeStations(crafting);
  const station = pickStation(stations, disciplineQuery);
  const visibleStations = station ? [station] : stations;
  const bands = visibleStations.length
    ? ratingBands(Math.max(...visibleStations.map((s) => s.rating)))
    : [];
  const band =
    ratingQuery != null && /^\d+$/.test(ratingQuery) && bands.includes(Number(ratingQuery))
      ? Number(ratingQuery)
      : null;
  const craftables =
    view === "make"
      ? listCraftables(db, {
          priorityItems,
          stations: visibleStations,
          counts: eligible.counts,
          known: new Set([...(accountRecipes ?? []), ...(context?.recipeIds ?? [])]),
          unlockCoverage: accountRecipes !== null,
          query: q,
          ...(band !== null ? { minRatingMin: band, minRatingMaxExclusive: band + 50 } : {}),
        })
      : null;
  const discoveries =
    view === "discover"
      ? listDiscoveries(db, {
          station,
          stations,
          counts: eligible.counts,
          known: new Set([...(accountRecipes ?? []), ...(context?.recipeIds ?? [])]),
          query: q,
          ...(band !== null ? { minRatingMin: band, minRatingMaxExclusive: band + 50 } : {}),
        })
      : null;
  const discoveryTrees = discoveries
    ? await ingredientTrees(
        db,
        discoveries.rows.map((row) => ({
          recipeId: row.recipeId,
          ingredients: [...row.owned, ...row.missing].map(({ itemId, name, need }) => ({
            itemId,
            name,
            need,
          })),
        })),
        eligible.counts,
      )
    : null;
  const discoveryCatalog = discoveries
    ? await ensureItems(db, [
        ...discoveries.rows.flatMap((row) => [
          row.outputItemId,
          ...row.owned.map((piece) => piece.itemId),
          ...row.missing.map((piece) => piece.itemId),
        ]),
        ...(discoveryTrees ? treeItemIds(discoveryTrees) : []),
      ])
    : new Map<number, CatalogItem>();
  const discoveryPrices = discoveries
    ? await pricesFor(
        db,
        discoveries.rows.flatMap((row) => row.missing.map((piece) => piece.itemId)),
      )
    : new Map<number, { buy: number | null; sell: number | null }>();
  const conversions = view === "uses" ? rawMaterialRows(db, refinements?.rows ?? [], q) : null;
  const trees = craftables ? await ingredientTrees(db, craftables.rows, eligible.counts) : null;
  const catalog =
    craftables && trees
      ? await ensureItems(db, [
          ...craftables.rows.map((row) => row.outputItemId),
          ...treeItemIds(trees),
        ])
      : new Map<number, CatalogItem>();
  const usesCatalog = conversions
    ? await ensureItems(
        db,
        conversions.flatMap((row) => [
          row.refinedId,
          ...row.inputs.map((input) => input.id),
          ...(row.usedIn?.items.map((use) => use.outputItemId) ?? []),
        ]),
      )
    : new Map<number, CatalogItem>();
  const withinTrees =
    view === "within"
      ? await ingredientTrees(
          db,
          withinVisible
            .filter((card) => card.ingredients.length > 0)
            .map((card) => ({
              recipeId: card.id,
              ingredients: card.ingredients.map(({ itemId, name, need }) => ({
                itemId,
                name,
                need,
              })),
            })),
          eligible.counts,
        )
      : null;
  const cardCatalog =
    view === "within" || view === "pinned"
      ? await ensureItems(db, [
          ...(view === "within" ? withinVisible : reserved).flatMap((card) => [
            ...(card.outputItemId != null ? [card.outputItemId] : []),
            ...card.ingredients.map((entry) => entry.itemId),
          ]),
          ...(withinTrees ? treeItemIds(withinTrees) : []),
        ])
      : new Map<number, CatalogItem>();

  const stationFilters = stations.length ? (
    <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
      <QuerySelect
        name="discipline"
        label="Discipline"
        value={station?.discipline ?? ""}
        options={[
          { value: "", label: "All active disciplines" },
          ...stations.map((entry) => ({
            value: entry.discipline,
            label: `${entry.discipline} (${entry.rating})`,
          })),
        ]}
      />
      <QuerySelect
        name="rating"
        label="Rating"
        value={band !== null ? String(band) : ""}
        options={[
          { value: "", label: "All ratings" },
          ...bands.map((floor) => ({ value: String(floor), label: `${floor}–${floor + 49}` })),
        ]}
      />
    </div>
  ) : null;

  return (
    <section className="mt-4">
      {!!refinements?.pending && (
        <p role="status" className="text-sm text-mute">
          Showing cached recipes while checking {refinements.pending} materials.{" "}
          <a className="underline" href={hrefFor(view, q, pref, disciplineQuery, ratingQuery)}>
            Refresh results
          </a>
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-fog">Recipes{recipeCount != null ? ` (${recipeCount})` : ""}</p>
        <Link href="/inventory" className="text-sm text-brass underline">
          Bags, Bank &amp; Materials
        </Link>
      </div>
      {view === "within" ? (
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          {PREFS.map((entry) => (
            <Link
              key={entry.id}
              href={hrefFor(view, q, entry.id, disciplineQuery, ratingQuery)}
              aria-current={pref === entry.id ? "true" : undefined}
              className={pref === entry.id ? "text-brass underline" : "text-fog underline"}
            >
              {entry.label}
            </Link>
          ))}
        </div>
      ) : null}
      <form action="/workshop" className="mt-4">
        <input type="hidden" name="view" value={view} />
        <input type="hidden" name="pref" value={pref} />
        {disciplineQuery ? <input type="hidden" name="discipline" value={disciplineQuery} /> : null}
        {ratingQuery ? <input type="hidden" name="rating" value={ratingQuery} /> : null}
        <label className="grid gap-1 text-sm">
          Search by name
          <input name="q" defaultValue={q} className="app-control" />
        </label>
      </form>
      {view === "uses" ? (
        <RawMaterialsBoard
          rows={conversions ?? []}
          pending={refinements?.pending ?? 0}
          truncated={refinements?.truncated ?? false}
          catalog={usesCatalog}
        />
      ) : null}
      {view === "pinned" ? (
        <div className="mt-4 grid items-start gap-4 @min-[52rem]/workspace:grid-cols-2 [&>:not(article)]:col-span-full">
          {pinned.length === 0 ? (
            <p className="text-mute">
              Nothing is pinned. Pin a step from Disciplines, Forge, or Events.
            </p>
          ) : null}
          {pinned.map((goal) => {
            const payload = goal.payload as { href?: string; summary?: string } | null;
            return (
              <article key={goal.id} className="app-panel p-4">
                <h2 className="font-display text-2xl">{goal.title}</h2>
                {payload?.summary ? (
                  <p className="mt-1 text-sm text-mute">{payload.summary}</p>
                ) : null}
                <Link
                  href={payload?.href || "/lists"}
                  className="mt-3 inline-block text-sm underline"
                >
                  Open
                </Link>
              </article>
            );
          })}
          <h2 className="mt-4 text-lg font-semibold text-paper">Shared stock</h2>
          {reserved.filter((card) => card.next.includes("already uses this stock")).length === 0 ? (
            <p className="text-sm text-mute">No ready recipe loses its stock to an earlier one.</p>
          ) : (
            reserved
              .filter((card) => card.next.includes("already uses this stock"))
              .map((card) => (
                <article key={card.id} className="app-panel p-4">
                  <h3 className="font-display text-2xl">
                    {card.outputItemId != null ? (
                      <ItemChip
                        id={card.outputItemId}
                        name={card.title}
                        catalog={cardCatalog}
                        size={28}
                      />
                    ) : (
                      card.title
                    )}
                  </h3>
                  <p className="mt-1 text-sm text-mute">{card.next}</p>
                </article>
              ))
          )}
          <Link href="/lists" className="text-sm underline">
            Open Hit List
          </Link>
        </div>
      ) : null}
      {view === "within" ? (
        <div className="mt-4 grid items-start gap-4 @min-[52rem]/workspace:grid-cols-2 [&>:not(article)]:col-span-full">
          {withinVisible.length === 0 ? (
            <p className="text-mute">Nothing in this view has a verified next step.</p>
          ) : null}
          {withinVisible.map((card) => (
            <article key={card.id} className="app-panel p-4">
              <div className="flex items-start justify-between gap-3">
                <h2 className="flex min-w-0 items-center gap-2.5 font-display text-2xl">
                  {card.outputItemId != null ? (
                    <ItemChip
                      id={card.outputItemId}
                      name={card.title}
                      catalog={cardCatalog}
                      size={36}
                    />
                  ) : (
                    card.title
                  )}
                </h2>
                <p className="shrink-0 pt-1 text-xs tracking-wide text-brass uppercase">
                  {labelStatus(card.status)}
                </p>
              </div>
              {card.ingredients.length > 0 ? (
                <p className="mt-1 flex flex-wrap items-center gap-x-1 text-sm text-mute">
                  <span>Needs:</span>
                  {card.ingredients.map((entry, index) => (
                    <span
                      key={`${entry.itemId}-${index}`}
                      className="inline-flex items-center gap-x-1"
                    >
                      <ItemChip
                        id={entry.itemId}
                        name={entry.name}
                        catalog={cardCatalog}
                        prefix={`${entry.need} × `}
                        size={16}
                      />
                      {index < card.ingredients.length - 1 ? <span>,</span> : null}
                    </span>
                  ))}
                </p>
              ) : null}
              <p className="mt-2 text-sm text-paper">{card.next}</p>
              {card.note ? <p className="mt-2 text-sm text-mute">{card.note}</p> : null}
              <IngredientTree nodes={withinTrees?.get(card.id) ?? []} catalog={cardCatalog} />
              {card.wikiTitle ? (
                <p className="mt-3">
                  <WikiLink title={card.wikiTitle} />
                </p>
              ) : null}
            </article>
          ))}
        </div>
      ) : null}
      {view === "make" && craftables ? (
        <div className="mt-4 grid items-start gap-4 @min-[52rem]/workspace:grid-cols-2 [&>:not(article)]:col-span-full">
          {stationFilters}
          {craftables.stations.length === 0 ? (
            <p className="text-mute">
              {context?.characterName
                ? `${context.characterName} has no active crafting discipline in this snapshot.`
                : "Select a character on Home to see craftable recipes."}
            </p>
          ) : null}
          {craftables.coverage === "loading" ? (
            <p className="text-sm text-mute">
              The public recipe index is still building, so only verified starter recipes appear for
              now.
            </p>
          ) : craftables.coverage === "unavailable" ? (
            <p className="text-sm text-mute">
              The public recipe index could not be refreshed. Showing the verified built-in set
              only.
            </p>
          ) : null}
          {craftables.stations.length > 0 && craftables.rows.length === 0 ? (
            <p className="text-mute">
              {needle
                ? "No craftable recipe matches this search."
                : band !== null
                  ? `Nothing in the ${band}–${band + 49} band is fully covered by eligible stock.`
                  : "Nothing is fully covered by eligible stock yet."}
            </p>
          ) : null}
          {craftables.rows.map((row) => {
            const output = catalog.get(row.outputItemId);
            return (
              <article key={`${row.discipline}-${row.recipeId}`} className="app-panel p-4">
                {priorityItems.has(row.outputItemId) && (
                  <p className="mb-2 text-sm text-brass">
                    For {priorityItems.get(row.outputItemId)}
                  </p>
                )}
                <div className="flex items-start justify-between gap-3">
                  <h2 className="flex min-w-0 items-center gap-2.5 font-display text-2xl">
                    <ItemTip
                      seed={{
                        id: row.outputItemId,
                        name: row.name,
                        icon: output?.icon ?? null,
                        rarity: output?.rarity ?? null,
                        description: output?.description ?? null,
                        itemType: output?.itemType ?? null,
                      }}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        {output?.icon ? (
                          <img
                            src={output.icon}
                            alt=""
                            width={36}
                            height={36}
                            style={rarityFrame(output?.rarity)}
                            className="h-9 w-9 shrink-0 rounded"
                          />
                        ) : null}
                        <span className="min-w-0" style={rarityText(output?.rarity)}>
                          {row.name} ({row.crafts * row.outputCount})
                        </span>
                      </span>
                    </ItemTip>
                  </h2>
                  <p className="shrink-0 pt-1 text-xs tracking-wide text-brass uppercase">
                    {row.discipline} · rating {row.minRating}
                  </p>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-1 text-sm text-mute">
                  <span>Needs:</span>
                  {row.ingredients.map((entry, index) => (
                    <span key={entry.itemId} className="inline-flex items-center gap-x-1">
                      <ItemChip
                        id={entry.itemId}
                        name={entry.name}
                        catalog={catalog}
                        prefix={`${entry.need} × `}
                        size={16}
                      />
                      {index < row.ingredients.length - 1 ? <span>,</span> : null}
                    </span>
                  ))}
                  {row.outputCount > 1 ? <span>— makes {row.outputCount} per craft</span> : null}
                </p>
                {!row.unlockConfirmed ? (
                  <p className="mt-2 text-sm text-mute">
                    The unlock list for this account is not stored, so confirm this recipe is known
                    in game.
                  </p>
                ) : null}
                <IngredientTree nodes={trees?.get(row.recipeId) ?? []} catalog={catalog} />
                <p className="mt-3">
                  <WikiLink title={row.name} />
                </p>
              </article>
            );
          })}
          {craftables.truncated ? (
            <p className="text-sm text-mute">
              Showing the first {craftables.rows.length} by rating. Search by name to narrow the
              list.
            </p>
          ) : null}
        </div>
      ) : null}
      {view === "discover" && discoveries ? (
        <div className="mt-4 grid items-start gap-4 @min-[52rem]/workspace:grid-cols-2 [&>:not(article)]:col-span-full">
          {stationFilters}
          {discoveries.stations.length === 0 ? (
            <p className="text-mute">
              {context?.characterName
                ? `${context.characterName} has no active crafting discipline in this snapshot.`
                : "Select a character on Home to see discoverable recipes."}
            </p>
          ) : null}
          {accountRecipes === null && discoveries.stations.length > 0 ? (
            <p className="text-sm text-mute">
              Recipe unlocks have not synced; some of these may already be discovered.
            </p>
          ) : null}
          {discoveries.coverage === "loading" ? (
            <p className="text-sm text-mute">
              The public recipe index is still building, so only verified starter recipes appear for
              now.
            </p>
          ) : discoveries.coverage === "unavailable" ? (
            <p className="text-sm text-mute">
              The public recipe index could not be refreshed. Showing the verified built-in set
              only.
            </p>
          ) : null}
          {discoveries.stations.length > 0 && discoveries.rows.length === 0 ? (
            <p className="text-mute">
              {needle
                ? "No discoverable recipe matches this search by output or ingredient name."
                : band !== null
                  ? `No discovery in the ${band}–${band + 49} band has enough parts in eligible stock.`
                  : "No undiscovered recipe in this selection has most of its parts in eligible stock yet."}
            </p>
          ) : null}
          {discoveries.rows.map((row) => {
            const output = discoveryCatalog.get(row.outputItemId);
            return (
              <article key={`${row.discipline}-${row.recipeId}`} className="app-panel p-4">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="flex min-w-0 items-center gap-2.5 font-display text-2xl">
                    <ItemTip
                      seed={{
                        id: row.outputItemId,
                        name: row.name,
                        icon: output?.icon ?? null,
                        rarity: output?.rarity ?? null,
                        description: output?.description ?? null,
                        itemType: output?.itemType ?? null,
                      }}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        {output?.icon ? (
                          <img
                            src={output.icon}
                            alt=""
                            width={36}
                            height={36}
                            style={rarityFrame(output?.rarity)}
                            className="h-9 w-9 shrink-0 rounded"
                          />
                        ) : null}
                        <span className="min-w-0" style={rarityText(output?.rarity)}>
                          {row.name}
                        </span>
                      </span>
                    </ItemTip>
                  </h2>
                  <p className="shrink-0 pt-1 text-xs tracking-wide text-brass uppercase">
                    {row.discipline} · rating {row.minRating}
                  </p>
                </div>
                <p className="mt-1 text-sm text-paper">
                  {row.ownedPieces} of {row.totalPieces} parts owned.
                  {row.missing.length === 0 ? (
                    <span className="text-brass"> [Discovery]</span>
                  ) : null}
                </p>
                {row.owned.length > 0 ? (
                  <p className="mt-1 flex flex-wrap items-center gap-x-1 text-sm text-mute">
                    <span>Owned:</span>
                    {row.owned.map((piece, index) => (
                      <span key={piece.itemId} className="inline-flex items-center gap-x-1">
                        <ItemChip
                          id={piece.itemId}
                          name={piece.name}
                          catalog={discoveryCatalog}
                          prefix={`${piece.need} × `}
                          size={16}
                        />
                        {index < row.owned.length - 1 ? <span>,</span> : null}
                      </span>
                    ))}
                  </p>
                ) : null}
                {row.missing.length > 0 ? (
                  <ul className="mt-2 grid gap-1 text-sm">
                    {row.missing.map((piece) => {
                      const quote = discoveryPrices.get(piece.itemId);
                      const price =
                        quote?.sell && quote.sell > 0
                          ? quote.sell
                          : quote?.buy && quote.buy > 0
                            ? quote.buy
                            : null;
                      return (
                        <li key={piece.itemId} className="flex flex-wrap items-center gap-x-1">
                          <span className="text-mute">Missing:</span>
                          <ItemChip
                            id={piece.itemId}
                            name={piece.name}
                            catalog={discoveryCatalog}
                            prefix={`${piece.need} × `}
                            size={16}
                          />
                          <span className="text-mute">
                            — {piece.have} on hand, {piece.short} short ·{" "}
                            {piece.producer ? (
                              `craft at ${piece.producer.discipline} ${piece.producer.minRating}`
                            ) : price != null ? (
                              <>
                                about <Coins copper={price} /> each on the Trading Post
                              </>
                            ) : (
                              "not on the Trading Post — hover the item for sources"
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                <IngredientTree
                  nodes={discoveryTrees?.get(row.recipeId) ?? []}
                  catalog={discoveryCatalog}
                />
                <p className="mt-3">
                  <WikiLink title={row.name} />
                </p>
              </article>
            );
          })}
          {discoveries.truncated ? (
            <p className="text-sm text-mute">
              Showing the first {discoveries.rows.length} by fewest missing parts. Search by name to
              narrow the list.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function hrefFor(view: string, q: string, pref: string, discipline?: string, rating?: string) {
  const params = new URLSearchParams({ view, pref });
  if (q) params.set("q", q);
  if (discipline) params.set("discipline", discipline);
  if (rating) params.set("rating", rating);
  return `/workshop?${params.toString()}`;
}

function labelStatus(status: string) {
  if (status === "ready") return "Ready from what you own";
  if (status === "within") return "Within reach";
  if (status === "missing") return "Missing materials";
  if (status === "check") return "Check in game";
  return "Chance-based option";
}
