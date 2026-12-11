import Link from "next/link";
import { IngredientTree } from "@/components/ingredient-tree";
import { ItemChip } from "@/components/item-chip";
import { PinButton } from "@/components/insight-controls";
import { ItemTip } from "@/components/item-tip";
import { WikiLink } from "@/components/wiki-link";
import { getDb } from "@/lib/db";
import { ingredientTrees, treeItemIds, type IngredientNode } from "@/lib/ingredient-tree";
import { FORGE_CATALOG, matchForge, type ForgeMatch } from "@/lib/insight/forge";
import { summarizeHoldings } from "@/lib/holdings";
import { ensureItems } from "@/lib/recipes";
import { rarityFrame, rarityText } from "@/lib/rarity";
import { getActiveProfile } from "@/lib/session";
import type { CatalogItem } from "@/lib/snapshots";
import { profileFreshness } from "@/lib/view";

export default async function ForgePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q = "" } = await searchParams;
  const active = await getActiveProfile();
  const db = getDb();
  const freshness = active ? profileFreshness(db, active.id) : null;
  const usable = holdingsFrom(freshness?.rows ?? []);
  const needle = q.trim().toLowerCase();
  const matches = matchForge(FORGE_CATALOG, usable).filter((match) =>
    needle
      ? `${match.recipe.name} ${match.recipe.outputName ?? ""}`.toLowerCase().includes(needle)
      : true,
  );
  const ready = matches.filter((match) => match.state === "ready");
  const within = matches.filter((match) => match.state !== "ready");
  const trees = await ingredientTrees(
    db,
    matches.map((match) => ({
      recipeId: `forge:${match.recipe.id}`,
      ingredients: match.slots.map((slot) => ({
        itemId: slot.itemId,
        name: slot.name,
        need: slot.count,
      })),
    })),
    usable,
  );
  const catalog = await ensureItems(db, [
    ...matches.flatMap((match) =>
      match.recipe.outputItemId != null ? [match.recipe.outputItemId] : [],
    ),
    ...treeItemIds(trees),
  ]);

  return (
    <section className="mx-auto max-w-3xl">
      <h1 className="font-display text-4xl text-paper md:hidden">Mystic Forge</h1>
      <form action="/forge" className="mt-4">
        <label className="grid gap-1 text-sm">
          Output search
          <input
            name="q"
            defaultValue={q}
            className="rounded-md border border-line bg-ink px-3 py-2"
          />
        </label>
      </form>
      <ForgeGroup
        title="Can make now"
        rows={ready}
        canPin={Boolean(active)}
        trees={trees}
        catalog={catalog}
      />
      <ForgeGroup
        title="Within reach"
        rows={within}
        canPin={Boolean(active)}
        trees={trees}
        catalog={catalog}
      />
      {matches.length === 0 ? (
        <p className="mt-4 text-mute">
          {needle
            ? "No forge recipe matches this search."
            : "The deterministic forge catalog is empty."}
        </p>
      ) : null}
      {!active ? (
        <p className="mt-4 text-mute">
          <Link href="/settings" className="text-brass underline">
            Choose a profile
          </Link>{" "}
          to compare these slots with storage.
        </p>
      ) : null}
    </section>
  );
}

function ForgeGroup({
  title,
  rows,
  canPin,
  trees,
  catalog,
}: {
  title: string;
  rows: ForgeMatch[];
  canPin: boolean;
  trees: Map<number | string, IngredientNode[]>;
  catalog: Map<number, CatalogItem>;
}) {
  if (rows.length === 0) return null;
  return (
    <section className="mt-5">
      <h2 className="text-lg text-paper">{title}</h2>
      <ul className="mt-2 grid gap-3">
        {rows.map((match) => {
          const output =
            match.recipe.outputItemId != null ? catalog.get(match.recipe.outputItemId) : undefined;
          const shortSlots = match.slots.filter((slot) => slot.short > 0);
          return (
            <li key={match.recipe.id} className="rounded-xl border border-line bg-panel px-4 py-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="flex min-w-0 items-center gap-2.5 font-display text-2xl">
                  {match.recipe.outputItemId != null ? (
                    <ItemTip
                      seed={{
                        id: match.recipe.outputItemId,
                        name: match.recipe.outputName ?? match.recipe.name,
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
                          {match.recipe.name}
                        </span>
                      </span>
                    </ItemTip>
                  ) : (
                    <span className="min-w-0">{match.recipe.name}</span>
                  )}
                </h3>
                <p className="shrink-0 pt-1 text-xs tracking-wide text-brass uppercase">
                  Mystic Forge
                </p>
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-1 text-sm text-mute">
                <span>Needs:</span>
                {match.slots.map((slot, index) => (
                  <span key={slot.itemId} className="inline-flex items-center gap-x-1">
                    <ItemChip
                      id={slot.itemId}
                      name={slot.name}
                      catalog={catalog}
                      prefix={`${slot.count} × `}
                      size={16}
                    />
                    {index < match.slots.length - 1 ? <span>,</span> : null}
                  </span>
                ))}
              </p>
              {shortSlots.length > 0 ? (
                <p className="mt-1 flex flex-wrap items-center gap-x-1 text-sm text-fog">
                  <span>Short:</span>
                  {shortSlots.map((slot, index) => (
                    <span key={slot.itemId} className="inline-flex items-center gap-x-1">
                      <ItemChip
                        id={slot.itemId}
                        name={slot.name}
                        catalog={catalog}
                        prefix={`${slot.short} × `}
                        size={16}
                      />
                      {index < shortSlots.length - 1 ? <span>,</span> : null}
                    </span>
                  ))}
                </p>
              ) : null}
              {match.recipe.restriction ? (
                <p className="mt-2 text-sm text-mute">{match.recipe.restriction}</p>
              ) : null}
              <IngredientTree
                nodes={trees.get(`forge:${match.recipe.id}`) ?? []}
                catalog={catalog}
              />
              {canPin ? (
                <div className="mt-3">
                  <PinButton
                    kind="forge"
                    title={match.recipe.name}
                    payload={{ summary: title, href: "/forge" }}
                  />
                </div>
              ) : null}
              <p className="mt-3">
                <WikiLink title={match.recipe.name} />
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function holdingsFrom(rows: { resource: string; payload: unknown | null; error: string | null }[]) {
  const map = new Map<number, number>();
  const byName = Object.fromEntries(rows.map((row) => [row.resource, row]));
  const summary = summarizeHoldings({
    characters: byName.characters?.error ? null : (byName.characters?.payload ?? null),
    bank: byName.bank?.error ? null : (byName.bank?.payload ?? null),
    materials: byName.materials?.error ? null : (byName.materials?.payload ?? null),
    shared: byName.shared?.error ? null : (byName.shared?.payload ?? null),
  });
  for (const row of summary) {
    const parts = [row.bags, row.bank, row.materials, row.shared];
    if (parts.every((part) => part == null)) continue;
    map.set(
      row.id,
      parts.reduce<number>((sum, part) => sum + (part ?? 0), 0),
    );
  }
  return map;
}
