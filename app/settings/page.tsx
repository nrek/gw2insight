import { SettingsPanel } from "@/components/settings-panel";
import { getActiveProfile } from "@/lib/session";

export default async function SettingsPage() {
  const active = await getActiveProfile();
  if (!active) {
    return <p className="text-lg text-mute">Choose a profile to set its API key.</p>;
  }
  return <SettingsPanel profile={active} initialNow={Date.now()} />;
}
