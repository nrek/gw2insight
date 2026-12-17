import { Fragment } from "react";
import type { DatabaseSync } from "node:sqlite";
import { ItemChip } from "@/components/item-chip";
import { Coins } from "@/components/coins";
import { IngredientTree } from "@/components/ingredient-tree";
import { ingredientTrees, treeItemIds } from "@/lib/ingredient-tree";
import { pricesFor, unitWorth, type PriceRow } from "@/lib/prices";
import { ensureItems } from "@/lib/recipes";
import type { CatalogItem } from "@/lib/snapshots";
import { listCraftables, recipeCategory, type Station } from "@/lib/workshop-craftables";
import { unreservedStock, type PlannerInput, type Stock } from "@/lib/insight/batch";
import Link from "next/link";

type Recipe = {
  outputItemId: number;
  outputCount: number;
  name: string;
  ingredients: { itemId: number; name: string; need: number }[];
};

export function billIds(recipe: Recipe) {
  return [recipe.outputItemId, ...recipe.ingredients.map((i) => i.itemId)];
}

export function RecipeBill({
  recipe,
  crafts,
  catalog,
  prices,
  stock,
  children,
}: {
  recipe: Recipe;
  crafts: number;
  catalog: Map<number, CatalogItem>;
  prices: Map<number, PriceRow>;
  stock: Stock[];
  children?: React.ReactNode;
}) {
  const output = catalog.get(recipe.outputItemId);
  const quote = prices.get(recipe.outputItemId);
  const value = unitWorth(quote ?? null, output?.vendorValue ?? null, output?.flags ?? []);
  const quantity = crafts * recipe.outputCount;
  const parts = recipe.ingredients.map((part) => {
    const slots = stock.filter((s) => s.itemId === part.itemId && s.count > 0);
    const have = slots.reduce((sum, s) => sum + s.count, 0);
    const need = part.need * crafts;
    const sell = prices.get(part.itemId)?.sell;
    return { ...part, slots, have, need, cost: sell ? sell * need : null };
  });
  const total = parts.every((p) => p.cost != null)
    ? parts.reduce((sum, p) => sum + (p.cost ?? 0), 0)
    : null;
  return (
    <div className="min-w-0 rounded-xl border border-line bg-ink/30 text-sm">
      <div className="flex items-center justify-between gap-3 p-3">
        <ItemChip
          id={recipe.outputItemId}
          name={recipe.name}
          catalog={catalog}
          size={42}
          className="font-semibold text-base"
        />
        <span className="shrink-0 text-right text-lg font-semibold text-paper tabular-nums">
          × {quantity}
          <span className="block text-xs font-normal text-fog">
            {crafts} {crafts === 1 ? "craft" : "crafts"}
          </span>
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2 border-y border-line bg-panel px-3 py-2">
        <div>
          <span className="block text-xs text-fog">Material cost · TP</span>
          {total == null ? "—" : <Coins copper={total} />}
        </div>
        <div className="text-right">
          <span className="block text-xs text-fog">
            {quote?.buy ? "Sell value · before fees" : "Vendor value"}
          </span>
          {value ? <Coins copper={value * quantity} /> : "—"}
        </div>
      </div>
      <ul className="divide-y divide-line px-3">
        {parts.map((part) => (
          <li key={part.itemId} className="py-2">
            <div className="flex items-center justify-between gap-2">
              <ItemChip id={part.itemId} name={part.name} catalog={catalog} size={24} />
              <span className="shrink-0 font-semibold text-paper tabular-nums">
                {crafts > 1 ? part.need / crafts + " × " + crafts + " = " : ""}
                {part.need}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap justify-between gap-x-3 text-xs text-fog">
              <span>
                {part.slots.map((s) => s.location + " × " + s.count).join(" · ") ||
                  "No stock recorded"}
              </span>
              {part.cost != null && <Coins copper={part.cost} />}
            </div>
            {part.have < part.need && (
              <span className="text-xs text-brass">Source {part.need - part.have} more</span>
            )}
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}

export async function StationRecipes({
  db,
  input,
  station,
  query,
  category,
  page,
}: {
  db: DatabaseSync;
  input: PlannerInput;
  station: Station;
  query: string;
  category: string;
  page: number;
}) {
  const stock = unreservedStock(input).filter((s) => s.count > 0);
  const counts = new Map<number, number>();
  for (const slot of stock) counts.set(slot.itemId, (counts.get(slot.itemId) ?? 0) + slot.count);
  const size = 12;
  const {
    rows,
    coverage,
    truncated,
    categories,
    category: selected,
    total,
  } = listCraftables(db, {
    stations: [station],
    counts,
    known: input.known,
    unlockCoverage: true,
    includeRefinements: true,
    query,
    category,
    limit: size,
    offset: (page - 1) * size,
  });
  const ids = rows.flatMap(billIds);
  const [trees, prices] = await Promise.all([
    ingredientTrees(db, rows, counts),
    pricesFor(db, ids),
  ]);
  const catalog = await ensureItems(db, [...ids, ...treeItemIds(trees)]);
  const href = (n: number, filter = selected, search = query) =>
    "/disciplines?" +
    new URLSearchParams({
      tab: station.discipline,
      character: input.request.actor,
      ...(search ? { q: search } : {}),
      ...(filter ? { category: filter } : {}),
      ...(n > 1 ? { page: String(n) } : {}),
    }) +
    "#ready";
  return (
    <div id="ready" className="scroll-mt-24 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold text-paper">
          {input.active === true
            ? "Ready to craft"
            : input.active === false
              ? "After reactivation"
              : "Check station status"}
        </h3>
        <form key={query} action="/disciplines#ready" className="flex max-w-full gap-2 text-sm">
          <input type="hidden" name="tab" value={station.discipline} />
          <input type="hidden" name="character" value={input.request.actor} />
          {selected && <input type="hidden" name="category" value={selected} />}
          <input
            type="search"
            name="q"
            aria-label="Search recipes"
            placeholder="Search recipes"
            defaultValue={query}
            className="w-44 min-w-0 rounded-md border border-line bg-ink px-2"
          />
          <button className="rounded-md border border-line px-3 text-brass">Find</button>
        </form>
      </div>
      {(categories.length > 0 || query) && (
        <nav aria-label="Recipe categories" className="flex flex-wrap items-center gap-2 text-sm">
          {[["", total] as const, ...categories].map(([label, count]) => (
            <Link
              key={label}
              href={href(1, label)}
              prefetch={false}
              aria-current={selected === label ? "page" : undefined}
              className={`rounded-full border px-3 py-1.5 ${selected === label ? "border-brass bg-brass text-ink" : "border-line text-paper hover:border-brass"}`}
            >
              {label || "All"} <span className="ml-1 text-xs tabular-nums">{count}</span>
            </Link>
          ))}
          {query && (
            <Link href={href(1, selected, "")} className="text-brass underline">
              Clear search
            </Link>
          )}
        </nav>
      )}
      {input.active === false && (
        <p className="text-sm text-brass">Reactivate {station.discipline} at a trainer first.</p>
      )}
      {!input.inventoryComplete && (
        <p className="text-sm text-brass">
          Partial or older inventory · verify quantities in game.
        </p>
      )}
      {coverage !== "ready" && (
        <p className="text-xs text-fog">
          {coverage === "loading" ? "Updating recipe catalog…" : "Limited recipe catalog"}
        </p>
      )}
      {!rows.length ? (
        <p className="rounded-lg border border-line p-4 text-sm text-fog">
          {query
            ? "No matching recipes with available materials."
            : "No confirmed recipes with enough materials."}{" "}
          <Link href="/settings" className="text-brass underline">
            Check sync
          </Link>
        </p>
      ) : (
        <div className="grid items-start gap-3 sm:grid-cols-2">
          {rows.map((row, index) => (
            <Fragment key={row.recipeId}>
              {rows[index - 1]?.minRating !== row.minRating && (
                <h4 className="col-span-full flex items-center gap-3 pt-2 text-sm font-semibold text-brass">
                  Level {row.minRating}
                  <span className="h-px flex-1 bg-line" />
                </h4>
              )}
              <article>
                <RecipeBill recipe={row} crafts={1} catalog={catalog} prices={prices} stock={stock}>
                  <div className="border-t border-line px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fog">
                      <span>{recipeCategory(row)}</span>
                      <span className="text-brass">Can make × {row.crafts * row.outputCount}</span>
                    </div>
                    <IngredientTree nodes={trees.get(row.recipeId) ?? []} catalog={catalog} />
                  </div>
                </RecipeBill>
              </article>
            </Fragment>
          ))}
        </div>
      )}
      <div className="flex justify-between text-sm text-brass">
        {page > 1 && <Link href={href(page - 1)}>← Previous</Link>}
        {truncated && (
          <Link className="ml-auto" href={href(page + 1)}>
            More recipes →
          </Link>
        )}
      </div>
    </div>
  );
}
