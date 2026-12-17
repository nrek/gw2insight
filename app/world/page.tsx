import { FeatureDirectory } from "@/components/feature-directory";
import { VaultBoard } from "@/components/vault-board";
import { WorldHero } from "@/components/world-hero";
import { getDb } from "@/lib/db";
import { getActiveProfile } from "@/lib/session";
import { profileFreshness, vaultView } from "@/lib/view";

export default async function WorldPage() {
  const active = await getActiveProfile();
  const initialNow = Date.now();
  const rows = active ? profileFreshness(getDb(), active.id).rows : [];
  const vault = vaultView(rows, new Date(initialNow));
  return (
    <div className="min-w-0 space-y-4">
      <WorldHero initialNow={initialNow} />
      <FeatureDirectory
        entries={[
          {
            title: "World Events",
            href: "/events",
            description: "See upcoming bosses and event schedules by region.",
            action: "Open timers",
          },
          {
            title: "Time Gates",
            href: "/explore/time-gate-note",
            description: "Track your next gated ingredient or reset.",
            action: "Track a time gate",
          },
        ]}
      />
      <VaultBoard
        columns
        profileId={active?.id}
        {...vault}
        hasApiKey={Boolean(active?.hasApiKey)}
        initialNow={initialNow}
      />
    </div>
  );
}
