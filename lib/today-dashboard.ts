import type { DatabaseSync } from "node:sqlite";
import { ProfileError } from "@/lib/errors";
import type { TodayCandidateKind, TodayItem } from "@/lib/today-inference";

export const TODAY_SECTIONS = [
  {
    kind: "tracked",
    title: "Your Next Moves",
    description: "Tracked milestones, available actions, and blockers you can resolve.",
  },
  {
    kind: "within-reach",
    title: "Within Reach",
    description: "Account-qualified opportunities that fit your current intent.",
  },
  {
    kind: "while-there",
    title: "While You’re There",
    description: "Grouped work that can share the same map visit.",
  },
  {
    kind: "timely",
    title: "Coming Up",
    description: "Relevant resets and time-sensitive opportunities.",
  },
] as const satisfies readonly {
  kind: TodayCandidateKind;
  title: string;
  description: string;
}[];

export type TodaySection = (typeof TODAY_SECTIONS)[number] & { items: TodayItem[] };
export type TodayMapGroup = {
  key: string;
  map: string;
  mapSlug: string | null;
  items: TodayItem[];
};

export function composeTodaySections(
  items: readonly TodayItem[],
  dismissed: ReadonlySet<string> = new Set(),
): TodaySection[] {
  return TODAY_SECTIONS.map((section) => ({
    ...section,
    items: items.filter(
      (item) =>
        item.kind === section.kind && (item.intent.tracked || !dismissed.has(item.actionId)),
    ),
  })).filter((section) => section.items.length > 0);
}

export function groupTodayMapTasks(items: readonly TodayItem[]): TodayMapGroup[] {
  const groups = new Map<string, TodayMapGroup>();
  for (const item of items) {
    const map = item.destination.map ?? "Other locations";
    const mapSlug = item.destination.mapSlug ?? null;
    const key = mapSlug ?? `map:${map}`;
    const group = groups.get(key) ?? { key, map, mapSlug, items: [] };
    group.items.push(item);
    groups.set(key, group);
  }
  return [...groups.values()];
}

export function readTodayDismissals(db: DatabaseSync, profileId: string) {
  const rows = db
    .prepare("SELECT action_id FROM today_dismissals WHERE profile_id = ?")
    .all(profileId) as { action_id: string }[];
  return new Set(rows.map((row) => row.action_id));
}

export function dismissTodaySuggestion(db: DatabaseSync, profileId: string, actionIdRaw: unknown) {
  if (
    typeof actionIdRaw !== "string" ||
    !actionIdRaw.startsWith("explore-action:") ||
    actionIdRaw.length > 500
  ) {
    throw new ProfileError("That Today suggestion cannot be dismissed.", 400);
  }
  db.prepare(
    `INSERT INTO today_dismissals (profile_id, action_id, dismissed_at)
     VALUES (?, ?, ?)
     ON CONFLICT(profile_id, action_id) DO UPDATE SET dismissed_at = excluded.dismissed_at`,
  ).run(profileId, actionIdRaw, new Date().toISOString());
  return actionIdRaw;
}
