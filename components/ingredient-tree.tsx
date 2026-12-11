import { MaterialRow } from "@/components/craft-progress";
import { toMaterialProgress, type IngredientNode } from "@/lib/ingredient-tree";
import type { CatalogItem } from "@/lib/snapshots";

/**
 * Expandable ingredient breakdown for one craftable card, down to raw leaves.
 * Rows render through the shared MaterialRow drill-down so every crafting
 * surface clicks down the same way as a goal card's material progress.
 */
export function IngredientTree({
  nodes,
  catalog,
}: {
  nodes: IngredientNode[];
  catalog: Map<number, CatalogItem>;
}) {
  if (nodes.length === 0) return null;
  return (
    <details className="mt-3 rounded-lg border border-line/60">
      <summary className="cursor-pointer px-3 py-2 text-sm text-fog">Ingredient breakdown</summary>
      <div className="px-3 pb-2">
        <ul className="text-sm">
          {nodes.map((node) => (
            <MaterialRow key={node.itemId} row={toMaterialProgress(node)} catalog={catalog} />
          ))}
        </ul>
        <p className="mt-2 text-xs text-mute">
          Counts are for one craft. Bars compare stock on hand with each row&apos;s need; a price
          totals what you still need at the lowest trading post sell listing.
        </p>
      </div>
    </details>
  );
}
