import { FeatureDirectory } from "@/components/feature-directory";

export default function GameModesPage() {
  return (
    <FeatureDirectory
      kicker="Game modes"
      title="Game Modes"
      description="Each mode has a usable tracking destination. Where ArenaNet does not expose clear history, milestones remain player-entered instead of being guessed."
      entries={[
        {
          title: "Fractals",
          href: "/explore/fractal-note",
          description:
            "Track the tier or scale you are working on and keep the next clear on the Hit List.",
          evidence: "Player-tracked; vendor rewards indexed",
          action: "Track Fractals",
        },
        {
          title: "Raids",
          href: "/explore/raid-note",
          description:
            "Track one wing, encounter, or reward milestone without claiming clear history the API does not expose.",
          evidence: "Player-tracked; vendor rewards indexed",
          action: "Track Raids",
        },
        {
          title: "Strikes",
          href: "/explore/strike-note",
          description: "Track an encounter or weekly objective and its next blocker.",
          evidence: "Player-tracked; vendor rewards indexed",
          action: "Track Strikes",
        },
        {
          title: "Dungeons",
          href: "/explore/dungeon-note",
          description:
            "Track a story or explorable path and browse matching vendor rewards in Marketplace.",
          evidence: "Player-tracked; vendor rewards indexed",
          action: "Track Dungeons",
        },
        {
          title: "PvP",
          href: "/explore/pvp-note",
          description:
            "Track a league, reward track, or personal milestone. Current match history is not inferred.",
          evidence: "Player-tracked",
          action: "Track PvP",
        },
        {
          title: "WvW",
          href: "/explore/wvw-note",
          description:
            "Track a reward track, rank, or objective while keeping WvW separate from PvP and Gem Store activity.",
          evidence: "Player-tracked",
          action: "Track WvW",
        },
      ]}
    />
  );
}
