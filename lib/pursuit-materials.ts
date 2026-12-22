import type { DatabaseSync } from "node:sqlite";
import { weaponTree } from "./legendary-weapons";
import { ingredientTrees, type IngredientNode } from "./ingredient-tree";
import { readSnapshots } from "./snapshots";

// Only explicit, active plans can change the ordering of other pages.
export async function pursuitMaterials(
  db: DatabaseSync,
  profileId: string,
  counts: Map<number, number>,
) {
  const result = new Map<number, string>();
  const goals = db
    .prepare(
      "SELECT facet_id,title FROM goals WHERE profile_id=? AND is_active>0 AND facet_id LIKE 'weapon-%' ORDER BY is_active",
    )
    .all(profileId);
  if (!goals.length) return result;
  const armory = readSnapshots(db, profileId).find(
    (s) => s.resource === "legendaryarmory",
  )?.payload;
  const unlocked = new Set(
    Array.isArray(armory) ? armory.filter((r) => r?.count > 0).map((r) => r.id) : [],
  );
  const roots = goals.flatMap((g) => {
    const id = Number(String(g.facet_id).slice(7));
    if (unlocked.has(id) || counts.get(id)) return [];
    const tree = weaponTree(String(g.facet_id), counts);
    return tree ? [tree] : [];
  });
  const trees = await ingredientTrees(db, roots, counts, async () => new Map());
  function visit(nodes: IngredientNode[], title: string) {
    for (const node of nodes) {
      if (node.short && !result.has(node.itemId)) result.set(node.itemId, title);
      visit(node.children, title);
    }
  }
  for (const goal of goals) visit(trees.get(String(goal.facet_id)) ?? [], String(goal.title));
  return result;
}
