import type { CraftRequest } from "./insight/batch";

export function hitListHref(id: string) {
  const goal = encodeURIComponent(id);
  return `/lists?goal=${goal}#goal-${goal}`;
}

export type SavedTarget = {
  id: string;
  discipline: string | null;
  targetRating: number | null;
  characterName: string | null;
};

// Membership follows the goal. Batch confirmation still requires the exact plan.
export function craftHitListHref(
  request: CraftRequest,
  goals: readonly SavedTarget[],
  pins: readonly CraftRequest[],
) {
  if (request.intent === "level") {
    const saved = goals.find(
      (g) =>
        g.discipline === request.discipline &&
        g.targetRating === request.target &&
        (!g.characterName || g.characterName === request.actor),
    );
    if (saved) return hitListHref(saved.id);
  }
  return pins.some(
    (pin) =>
      pin.actor === request.actor &&
      pin.discipline === request.discipline &&
      pin.intent === request.intent &&
      (request.intent === "level"
        ? pin.target === request.target
        : pin.recipeId === request.recipeId && pin.quantity === request.quantity),
  )
    ? "/lists"
    : null;
}

export function promptKey(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/^(?:(?:get|level|raise) )?([a-z]+) (?:to )?(\d{1,4})$/, "$1 to $2");
}

export function savedGoalLinks(
  goals: readonly { id: string; title: string; prompt: string }[],
  pins: readonly { title: string }[],
) {
  return Object.fromEntries([
    ...pins.map((pin) => [promptKey(pin.title), "/lists"]),
    ...goals.flatMap((goal) =>
      [goal.title, goal.prompt].map((text) => [promptKey(text), hitListHref(goal.id)]),
    ),
  ]);
}
