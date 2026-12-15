import { FeatureDirectory } from "@/components/feature-directory";

export default function WorldPage() {
  return (
    <FeatureDirectory
      entries={[
        {
          title: "Regions, maps & vendors",
          href: "/marketplace?mode=all&activities=all",
          description: "Find vendors by map and see where to earn their currencies.",
          action: "Browse maps",
        },
        {
          title: "World Events",
          href: "/events",
          description: "Check upcoming events and boss timers.",
          action: "Open events",
        },
        {
          title: "Wizard’s Vault",
          href: "/",
          description: "Review daily and weekly objectives on Today.",
          action: "Open Today",
        },
        {
          title: "Loose Ends",
          href: "/explore/loose-ends-note",
          description: "Keep a checklist for tasks you track manually.",
          action: "Track a loose end",
        },
        {
          title: "Time Gates",
          href: "/explore/time-gate-note",
          description: "Track your next gated ingredient or reset.",
          action: "Track a time gate",
        },
      ]}
    />
  );
}
