import type { GoalView } from "./goals";

// listGoals already orders active goals by pursuit position.
export function todayStories<
  T extends Pick<GoalView, "id" | "profileId" | "characterName" | "isActive" | "pauseReason">,
>(goals: T[]) {
  const seen = new Set<string>();
  return goals.filter((goal) => {
    if (!goal.isActive || (goal.pauseReason && !goal.pauseReason.startsWith("Refresh ")))
      return false;
    const key = JSON.stringify([goal.profileId, goal.characterName, goal.id]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function pursuitAction({
  connected,
  simulated,
  permission,
  stale,
}: {
  connected: boolean;
  simulated: boolean;
  permission: boolean;
  stale: boolean;
}) {
  if (simulated) return "guide";
  if (!connected || permission) return "connect";
  return stale ? "refresh" : "guide";
}
