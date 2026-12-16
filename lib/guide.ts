import { VAULT_COMPLETE_AT, currentPeriodStart, type VaultObjective } from "./vault";
import type { Action } from "./insight/batch";
import type { MaterialProgress } from "./insight/material-progress";
import { wikiPageUrl } from "./wiki";

export type GuideStep = {
  id: string;
  title: string;
  detail?: string;
  url?: string | null;
};

export const syncGrace = 10 * 60_000;

// Only a later successful observation can reopen a reported step.
export function reconcileMarks(ids: string[], marks: Record<string, number>, observed: number) {
  return Object.fromEntries(
    ids.flatMap((id) => {
      const at = marks[id];
      return Number.isFinite(at) && !(observed >= at + syncGrace) ? [[id, at]] : [];
    }),
  ) as Record<string, number>;
}

export function vaultSteps(
  period: "daily" | "weekly",
  now: Date,
  completed: number,
  objectives: VaultObjective[],
) {
  const remaining = Math.max(0, VAULT_COMPLETE_AT[period] - completed);
  const start = currentPeriodStart(period, now).getTime();
  const ready = objectives.filter((o) => o.ready);
  const work = objectives
    .filter((o) => !o.ready)
    .sort(
      (a, b) =>
        b.progressCurrent / Math.max(1, b.progressComplete) -
        a.progressCurrent / Math.max(1, a.progressComplete),
    )
    .slice(0, remaining);
  return [...ready, ...work].map((o) => ({
    id: [start, o.id, o.ready ? "claim" : "complete"].join(":"),
    title: (o.ready ? "Claim " : "") + o.title,
    detail: o.ready
      ? "Collect the reward in the Wizard’s Vault."
      : Math.max(0, o.progressComplete - o.progressCurrent) +
        " remaining · Claim the reward when done.",
  }));
}

export function actionSteps(actions: Action[]): GuideStep[] {
  const occurrences = new Map<string, number>();
  return actions
    .filter((a) => a.tag !== "Owned")
    .map((a) => {
      const key = JSON.stringify([
        a.tag,
        a.itemId,
        a.recipeId,
        a.name,
        a.count,
        a.tag === "Retrieve" ? a.detail : null,
      ]);
      const occurrence = occurrences.get(key) ?? 0;
      occurrences.set(key, occurrence + 1);
      return {
        id: key + ":" + occurrence,
        title: a.tag === "Switch" ? "Switch to " + a.name : a.tag + " " + a.count + " × " + a.name,
        detail: a.detail,
        url: a.itemId ? wikiPageUrl(a.name) : null,
      };
    });
}

export function materialSteps(rows: MaterialProgress[]): GuideStep[] {
  const steps: GuideStep[] = [];
  function visit(row: MaterialProgress, path: string) {
    if (!row.shortfall || row.partial) return;
    const id = path + "/" + row.itemId;
    const { count, sell } = row.shortfall;
    for (const child of row.children) visit(child, id);
    steps.push({
      id: id + ":" + count,
      title: row.recipe
        ? "Make " +
          row.name +
          " · " +
          row.recipe.crafts +
          (row.recipe.crafts === 1 ? " craft" : " crafts")
        : (sell ? "Buy " : "Obtain ") + count + " × " + row.name,
      detail: row.recipe
        ? [row.recipe.note, row.recipe.yield + " per craft"].filter(Boolean).join(" · ")
        : [sell ? "Trading Post · estimated " + sell * count + " copper" : null, row.recipeStatus]
            .filter(Boolean)
            .join(" · "),
      url: row.recipe?.source || wikiPageUrl(row.name),
    });
  }
  rows.forEach((row) => visit(row, ""));
  return steps;
}
