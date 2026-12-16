import { profileFreshness } from "@/lib/view";
import { StepGuide } from "./step-guide";
import { materialSteps } from "@/lib/guide";
import type { DatabaseSync } from "node:sqlite";
import { Coins } from "@/components/coins";
import { MaterialRow } from "@/components/craft-progress";
import { ingredientTrees, toMaterialProgress, treeItemIds } from "@/lib/ingredient-tree";
import type { MaterialProgress } from "@/lib/insight/material-progress";
import { weaponTree } from "@/lib/legendary-weapons";
import { ownedForProfile } from "@/lib/needs";
import { ensureItems } from "@/lib/recipes";

const sources: Record<number, string> = {
  19675: "Check the Wizard’s Vault and reward tracks for Mystic Clovers.",
  19676:
    "Buy Icy Runestones from Rojan the Penitent in Frostgorge Sound after defeating the Claw of Jormag.",
  19677: "Complete the core Tyria world map for two Gifts of Exploration.",
  19678: "Complete the Gift of Battle Item Reward Track in WvW.",
  19721: "Salvage level 68+ rare or exotic gear for a chance at ectoplasm.",
  19925: "Trade karma with Tactician Deathstrider at the Temple of Balthazar in Orr.",
  20797: "Trade 200 Spirit Shards with Miyani or a Mystic Forge Attendant.",
};

export async function weaponMaterials(db: DatabaseSync, profileId: string, facetId: string) {
  const { counts, inventory } = ownedForProfile(db, profileId, true);
  const root = weaponTree(facetId, counts);
  if (!root) return null;
  const limited = inventory !== "known";
  const trees = await ingredientTrees(
    db,
    [root],
    counts,
    limited ? async () => new Map() : undefined,
  );
  const catalog = await ensureItems(db, treeItemIds(trees));
  const rows = (trees.get(facetId) ?? []).map(toMaterialProgress);
  let subtotal = 0;
  const unpriced = new Set<number>();
  const ready: string[] = [];
  const gaps: string[] = [];
  function describe(row: MaterialProgress) {
    if (!row.shortfall) return;
    const { count, sell } = row.shortfall;
    if (limited) {
      row.partial = true;
      if (!row.have) row.have = null;
      delete row.shortfall;
    }
    if (row.recipe) {
      if (row.recipe.suppliedCrafts >= row.recipe.crafts) ready.push(row.name);
      row.children.forEach(describe);
    } else {
      row.recipeStatus = sources[row.itemId];
      gaps.push(`${count} × ${row.name}`);
      if (sell) subtotal += sell * count;
      else unpriced.add(row.itemId);
    }
  }
  rows.forEach(describe);
  const snapshots = profileFreshness(db, profileId).rows;
  const observed = Math.min(
    ...["characters", "bank", "materials", "shared"].map(
      (resource) =>
        Date.parse(
          snapshots.find((row) => row.resource === resource && !row.error)?.succeededAt ?? "",
        ) || 0,
    ),
  );
  const guide = materialSteps(rows);
  if (!limited)
    guide.push({ id: "forge", title: "Combine the four final ingredients in the Mystic Forge." });
  const next = rows.every((row) => !row.shortfall && row.have === row.need)
    ? undefined
    : limited
      ? "Check missing storage before buying materials."
      : ready.length
        ? `Materials ready for ${ready[0]}. Review its recipe below.`
        : gaps.length
          ? `Gather ${gaps[0]}.`
          : undefined;
  return {
    next,
    panel: (
      <section className="mt-5 border-t border-line pt-4">
        {limited && <p className="text-brass">Check missing storage before buying materials.</p>}
        <StepGuide observed={observed} scope={JSON.stringify([profileId, facetId])} steps={guide} />
        <h3 className="font-display text-2xl text-paper">Ingredient breakdown</h3>
        <p className="mb-3 text-sm text-fog">
          {limited ? (
            "Only synced stock is shown. Quantities are provisional."
          ) : gaps.length ? (
            <>
              {subtotal > 0 && (
                <>
                  Estimated cost for priced materials · <Coins copper={subtotal} />.{" "}
                </>
              )}
              {unpriced.size > 0 && (
                <>
                  No sell quote for {unpriced.size} {unpriced.size === 1 ? "item" : "items"}.{" "}
                </>
              )}
              {subtotal > 0 &&
                "Uses the lowest sell listings for missing materials, assuming you craft the components."}
            </>
          ) : (
            "All materials accounted for."
          )}
        </p>
        <ul className="text-sm">
          {rows.map((row) => (
            <MaterialRow key={row.itemId} row={row} catalog={catalog} showWiki />
          ))}
        </ul>
      </section>
    ),
  };
}
