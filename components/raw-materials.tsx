import { ItemChip } from "@/components/item-chip";
import { WikiLink } from "@/components/wiki-link";
import type { ConversionRow } from "@/lib/raw-materials";
import { rarityFrame, rarityText } from "@/lib/rarity";
import type { CatalogItem } from "@/lib/snapshots";

export function RawMaterialsBoard({
  rows,
  pending,
  truncated,
  catalog,
}: {
  rows: ConversionRow[];
  pending: number;
  truncated: boolean;
  catalog: Map<number, CatalogItem>;
}) {
  return (
    <section className="mt-6">
      <h2 className="font-display text-3xl text-paper">Raw Materials</h2>
      {pending > 0 ? (
        <p className="mt-3 text-sm text-mute">
          ArenaNet did not answer for {pending} materials. Reload to retry those.
        </p>
      ) : null}
      {truncated ? (
        <p className="mt-3 text-sm text-mute">Showing the closest 24 conversions in each group.</p>
      ) : null}
      {rows.length === 0 ? (
        <p className="mt-4 text-mute">No verified refinement uses a material you hold.</p>
      ) : (
        <div className="mt-4 flex flex-col gap-4">
          {rows.map((row) => {
            const refined = catalog.get(row.refinedId);
            return (
              <article key={row.recipeId} className="rounded-xl border border-line bg-panel p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    {row.refinedIcon ? (
                      <img
                        src={row.refinedIcon}
                        alt=""
                        style={rarityFrame(refined?.rarity)}
                        className="h-10 w-10 shrink-0"
                      />
                    ) : (
                      <span className="h-10 w-10 shrink-0 rounded bg-ink" />
                    )}
                    <h3 className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-display text-2xl text-paper">
                      {row.inputs.map((input, index) => (
                        <span key={input.id} className="inline-flex items-center gap-x-2">
                          {index > 0 ? <span>+</span> : null}
                          <ItemChip
                            id={input.id}
                            name={input.name}
                            catalog={catalog}
                            prefix={`${input.need} × `}
                            size={22}
                          />
                        </span>
                      ))}
                      <span>
                        → {row.yield} ×{" "}
                        <span style={rarityText(refined?.rarity)}>{row.refinedName}</span>
                      </span>
                    </h3>
                  </div>
                  <WikiLink title={row.refinedName} />
                </div>
                <p className={`mt-2 text-sm ${row.canMake > 0 ? "text-brass" : "text-fog"}`}>
                  {row.canMake > 0
                    ? `Enough on hand for ${row.canMake * row.yield} × ${row.refinedName}.`
                    : row.inputs
                        .filter((input) => input.short > 0)
                        .map((input) => `${input.short} more ${input.name} needed`)
                        .join(" · ")}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-x-1 text-sm text-mute">
                  {row.usedIn === null ? (
                    <span>
                      Downstream recipes are not indexed yet. Open Disciplines to build the index.
                    </span>
                  ) : row.usedIn.items.length === 0 ? (
                    <span>No indexed recipe takes this as an ingredient.</span>
                  ) : (
                    <>
                      <span>Goes into</span>
                      {row.usedIn.items.map((use, index) => (
                        <span
                          key={`${use.outputItemId}:${use.name}`}
                          className="inline-flex items-center gap-x-1"
                        >
                          <ItemChip
                            id={use.outputItemId}
                            name={use.name}
                            catalog={catalog}
                            size={16}
                          />
                          {index < (row.usedIn?.items.length ?? 0) - 1 ? <span>,</span> : null}
                        </span>
                      ))}
                      <span>{row.usedIn.more > 0 ? ` and ${row.usedIn.more} more.` : "."}</span>
                    </>
                  )}
                </p>
              </article>
            );
          })}
        </div>
      )}
      <p className="mt-3 text-sm text-mute">
        A Mystic Forge combination ArenaNet does not publish as a recipe is not listed.
      </p>
    </section>
  );
}
