import catalog from "./legendary-catalog.json";
import type { TreeRoot } from "./ingredient-tree";
import { wikiPageUrl } from "./wiki";
import type { Recommendation } from "./recommendations";

// ArenaNet /v2/legendaryarmory + /v2/items, 2026-12-14. Recipe alternatives
// from wiki.guildwars2.com/wiki/<weapon name> (Ancora uses Aetheric Anchor).
// A recipe represents one whole four-slot combination. Never mix alternatives.
const names: Record<number, string> = catalog.items;
type Ingredient = { id: number; count: number };
const components: Record<number, Ingredient[][]> = catalog.components;
const weapons = catalog.weapons;
const key = (name: string) => name.toLowerCase().replace(/[’']/g, "").replace(/\s+/g, " ").trim();
export function weaponFacet(prompt: string) {
  const needle = key(prompt).replace(/^(?:craft|make|finish|track) (?:the )?/, "");
  const weapon = weapons.find(
    (w) => key(w.name) === key(prompt) || key(w.name) === needle || key(w.name) === "the " + needle,
  );
  return weapon ? "weapon-" + weapon.id : null;
}

// A shared gift or an old precursor alone says nothing about intent.
const uses = new Map<number, Set<number>>();
for (const weapon of weapons)
  for (const { id } of weapon.recipes.flat()) {
    const projects = uses.get(id) ?? new Set<number>();
    projects.add(weapon.container ?? weapon.id);
    uses.set(id, projects);
  }
export const weaponInputs = new Set(uses.keys());

function bestRoute(routes: Ingredient[][], covered: (part: Ingredient) => boolean) {
  return routes.reduce((a, b) => (b.filter(covered).length > a.filter(covered).length ? b : a));
}

export function weaponTree(facetId: string, counts: Map<number, number>): TreeRoot | null {
  const weapon = weapons.find((w) => facetId === "weapon-" + w.id);
  if (!weapon) return null;
  const covered = (part: Ingredient) => (counts.get(part.id) ?? 0) >= part.count;
  return {
    recipeId: facetId,
    ingredients: bestRoute(weapon.recipes, covered).map(({ id, count }) => ({
      itemId: id,
      name: names[id],
      need: count,
    })),
    plan(itemId) {
      const routes = components[itemId];
      if (!routes) return null;
      return {
        id: "weapon-" + itemId,
        minRating: 0,
        outputCount: 1,
        source: wikiPageUrl(names[itemId])!,
        ingredients: bestRoute(routes, covered).map(({ id, count }) => ({
          itemId: id,
          name: names[id],
          count,
        })),
      };
    },
  };
}

export function weaponCards(
  owned: { counts: Map<number, number>; inventory: "known" | "partial" | "missing" },
  armory: unknown,
): Recommendation[] {
  const unlocked = new Set(
    Array.isArray(armory) ? armory.filter((row) => row?.count !== 0).map((row) => row?.id) : [],
  );
  const have = (id: number) => owned.counts.get(id) ?? 0;
  const covered = (part: Ingredient) => have(part.id) >= part.count;
  const best = (routes: Ingredient[][]) => bestRoute(routes, covered);
  const limited = owned.inventory !== "known";
  const describe = (p: Ingredient) =>
    names[p.id] +
    " (" +
    (limited && !have(p.id) ? "?" : Math.min(have(p.id), p.count)) +
    "/" +
    p.count +
    ")";
  return weapons.map((w) => {
    const done = unlocked.has(w.id);
    const held = have(w.id) > 0;
    const container = w.container && have(w.container) > 0;
    const recipe = best(w.recipes);
    const missing = recipe.filter((p) => !covered(p));
    const count = recipe.length - missing.length;
    const specific = recipe.some(
      (p) => covered(p) && uses.get(p.id)?.size === 1 && names[p.id].startsWith("Gift of "),
    );
    const steps = recipe.map((p) => {
      const sub = components[p.id];
      const detail = covered(p)
        ? "In storage"
        : sub
          ? best(sub).map(describe).join(" · ")
          : limited
            ? "Check your remaining storage."
            : "Still needed";
      return {
        group: covered(p) ? "Covered" : "Check ingredient",
        title: names[p.id],
        detail: describe(p) + " · " + detail,
      };
    });
    const ready = held || container || !missing.length;
    const action = held
      ? "Bind " + w.name + " if you want to add it to your Armory."
      : container
        ? "Open the Aetheric Anchor."
        : !missing.length
          ? "Combine the four ingredients in the Mystic Forge."
          : "Check " + names[missing[0].id] + " for " + w.name + ".";
    const caveat = [
      limited ? "Inventory is incomplete. Unseen ingredients are unconfirmed." : "",
      !Array.isArray(armory) ? "Armory status unavailable." : "",
    ]
      .filter(Boolean)
      .join(" ");
    return {
      facetId: "weapon-" + w.id,
      name: w.name,
      scope: "account",
      checked: true,
      blocked: false,
      rank: null,
      progress: done ? "done" : specific || ready ? "partial" : "zero",
      browseOnly: !Array.isArray(armory) || limited || !specific || !!w.container,
      remainingWork: done ? 0 : ready ? 1 : limited ? null : missing.length,
      effortUnit: ready ? "actions" : "forge ingredients",
      why: done
        ? "Unlocked in your Legendary Armory."
        : held
          ? "Weapon in storage. " + caveat
          : container
            ? "Aetheric Anchor in storage. " + caveat
            : `${count} of 4 final ingredients found. ${caveat}`.trim(),
      remains: done
        ? "Already unlocked."
        : ready
          ? action
          : missing.map(describe).join(", ") +
            (w.recipes.length > 1
              ? " · Showing the best matching full recipe. See the wiki for alternatives."
              : ""),
      next: done ? "Complete" : action,
      benefits:
        "Legendary weapon · " +
        w.type +
        (w.container
          ? " · Both Ancora weapons come from the Aetheric Anchor."
          : " · Account-wide unlock."),
      steps: done || held || container ? [] : steps,
    };
  });
}
