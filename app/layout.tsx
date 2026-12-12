import type { Metadata } from "next";
import { Cormorant_Garamond, Instrument_Sans } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import { readCharacterContext } from "@/lib/character-context";
import { getDb } from "@/lib/db";
import { firstTodaySnapshotState } from "@/lib/first-today";
import { concealForeignProfile } from "@/lib/profiles";
import { getActiveProfile, listProfilesForSession, profileIsReady } from "@/lib/session";
import { readSnapshots } from "@/lib/snapshots";
import "./globals.css";

const display = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["600", "700"],
  variable: "--font-cormorant",
  display: "swap",
  fallback: ["Georgia", "Times New Roman", "serif"],
  adjustFontFallback: true,
});

const sans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-instrument",
  display: "swap",
  fallback: ["Segoe UI", "sans-serif"],
  adjustFontFallback: true,
});

export const metadata: Metadata = {
  title: "GW2 Insight",
  description: "Local second screen for Guild Wars 2. Personalized next steps, read only.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ready = await profileIsReady();
  const active = await getActiveProfile();
  const profiles = listProfilesForSession().map((profile) =>
    ready && profile.id === active?.id ? profile : concealForeignProfile(profile),
  );
  const character = active ? readCharacterContext(getDb(), active.id) : null;
  const firstToday = active
    ? firstTodaySnapshotState(readSnapshots(getDb(), active.id), active.hasApiKey)
    : firstTodaySnapshotState([], false);

  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body>
        <AppShell
          profiles={profiles}
          activeId={active?.id ?? null}
          entered={ready}
          hasApiKey={Boolean(active?.hasApiKey)}
          roster={character?.roster ?? []}
          characterName={character?.characterName ?? null}
          needsFirstToday={firstToday.needsPreparation}
          lastCheckedAt={firstToday.lastCheckedAt}
        >
          {children}
        </AppShell>
      </body>
    </html>
  );
}
