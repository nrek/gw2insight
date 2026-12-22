import type { AchievementProgress } from "./collections";
import categories from "./hall-categories.json";
import definitions from "./hall-names.json";

// ArenaNet achievement group A36040F2-3C38-4378-A065-E7D3C96D5194.
// Reward thresholds checked against the API and GW2 Wiki Hall revision 3228853.
// Objective links and condensed in-game requirements from mastery tables
// (Fundamentals 3224680, PvP 3228859, WvW 3228748). Claim and source IDs differ.
export const hallSnapshot = categories;
const byId = new Map(definitions.map((row) => [row.id, row]));
export const wiki = "https://wiki.guildwars2.com/wiki/";
const tracks = [
  { id: 499, mastery: 10076, step: 7, spark: "Core White", mode: "Core" },
  { id: 497, mastery: 9819, step: 4, spark: "Versus Black", mode: "PvP" },
  { id: 493, mastery: 9715, step: 4, spark: "Stonemist Gray", mode: "WvW" },
];
export function buildGuide(
  catalog: typeof categories,
  progress: Map<number, AchievementProgress>,
  names: Map<number, string>,
) {
  function count(id: number, max: number) {
    const row = progress.get(id);
    return row?.done ? max : (row?.current ?? null);
  }
  const groups = catalog.some((c) => c.id === 500) ? catalog : categories;
  function objectives(id: number) {
    return (groups.find((c) => c.id === id)?.achievements ?? [])
      .map((key) => {
        const def = byId.get(key);
        const title = names.get(key) ?? def?.name ?? `Achievement ${key}`;
        const claim = progress.get(key);
        const source = def?.source ? progress.get(def.source) : undefined;
        const status = claim?.done
          ? "Complete"
          : source?.done || (claim?.current === 1 && claim.max === 2)
            ? "Check reward"
            : source?.current && source.max
              ? `${source.current} / ${source.max}`
              : null;
        return {
          key,
          title,
          status,
          goal: def?.goal,
          href: def?.path
            ? "https://wiki.guildwars2.com" + def.path
            : wiki + "Special:Search?search=" + encodeURIComponent(title),
          rank: claim?.done ? 3 : status === "Check reward" ? 0 : status ? 1 : 2,
        };
      })
      .sort((a, b) => a.rank - b.rank || a.title.localeCompare(b.title));
  }
  return {
    intro: count(10122, 7),
    campaigns: count(10059, 100),
    mastery: count(9639, 8),
    tracks: tracks.map((t) => ({
      ...t,
      title: categories.find((c) => c.id === t.id)!.name,
      current: count(t.mastery, t.step * 5),
      rows: objectives(t.id),
    })),
    legacy: objectives(11),
  };
}
