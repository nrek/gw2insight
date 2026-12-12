import { FeatureDirectory } from "@/components/feature-directory";

export default function WorldPage() {
  return (
    <FeatureDirectory
      kicker="World"
      title="World"
      description="Move from verified maps and vendors into earning routes, tracked goals, and schedules. Expansion names and maps stay separate from activity classification."
      entries={[
        {
          title: "Regions, maps & vendors",
          href: "/marketplace?mode=all&activities=all",
          description:
            "Search indexed offers, filter by map, then open Earn Here, Buy Here, and Wishlist Progress Here for that map.",
          evidence: "Verified vendor catalog",
          action: "Browse maps",
        },
        {
          title: "World Events",
          href: "/events",
          description:
            "Use verified event schedules and current timers; completion is not inferred from attendance.",
          evidence: "Verified schedules",
          action: "Open events",
        },
        {
          title: "Wizard’s Vault",
          href: "/",
          description:
            "Today shows synced daily and weekly objectives, reset-aware freshness, and account completion when available.",
          evidence: "ArenaNet account snapshot",
          action: "Open Today",
        },
        {
          title: "Loose Ends",
          href: "/explore/loose-ends-note",
          description:
            "Keep an explicit player-tracked list for cleanup tasks that have no reliable account endpoint.",
          evidence: "Player-tracked",
          action: "Track a loose end",
        },
        {
          title: "Time Gates",
          href: "/explore/time-gate-note",
          description:
            "Track the next gated ingredient or reset. The app does not invent a timer when the source has no verified schedule.",
          evidence: "Verified schedule or player input",
          action: "Track a time gate",
        },
      ]}
    />
  );
}
