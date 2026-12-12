import { FeatureDirectory } from "@/components/feature-directory";

export default function ProgressionPage() {
  return (
    <FeatureDirectory
      kicker="Progression"
      title="Progression"
      description="Browse verified account progress where ArenaNet exposes it, and use clearly labeled player-tracked checkpoints where it does not."
      entries={[
        {
          title: "Masteries",
          href: "/mastery",
          description:
            "Mastery-reward achievements, region, points, tiers, and account progress when progression scope is available.",
          evidence: "ArenaNet progression snapshot",
          action: "Open Masteries",
        },
        {
          title: "Mounts",
          href: "/explore/mounts-note",
          description:
            "Choose a mount or mastery milestone and track its next checkpoint. Exact unlock routes remain player-confirmed when the API cannot prove them.",
          evidence: "Player-tracked checkpoint",
          action: "Track a mount",
        },
        {
          title: "Collections & Achievements",
          href: "/explore/achievement-note",
          description:
            "Near-complete achievements can surface from synced progress; broader collection work remains explicit and player tracked.",
          evidence: "Partial progression coverage",
          action: "Browse or track",
        },
        {
          title: "Hall of Monuments",
          href: "/hall",
          description:
            "Review verified Hall categories and focus items without treating unsupported evidence as completion.",
          evidence: "ArenaNet + verified catalog",
          action: "Open Hall",
        },
      ]}
    />
  );
}
