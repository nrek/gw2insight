import { CharacterSummary } from "@/components/character-summary";
import { characterSheets } from "@/lib/character-sheet";
import { className, loadGuildMark, loadSpecializations } from "@/lib/character-display";
import { getDb } from "@/lib/db";
import { getProfile } from "@/lib/profiles";
import { snapshotMap } from "@/lib/snapshots";
import { getActiveProfile } from "@/lib/session";
import { profileFreshness } from "@/lib/view";

export default async function CharactersPage() {
  const active = await getActiveProfile();
  const db = getDb();
  const freshness = active ? profileFreshness(db, active.id) : null;
  const snapshot = freshness ? snapshotMap(freshness.rows).get("characters") : undefined;
  const sheets = snapshot?.payload ? characterSheets(snapshot.payload) : [];
  const profile = active ? getProfile(db, active.id) : null;
  const specs = await loadSpecializations(
    db,
    sheets.flatMap((sheet) => sheet.specializationIds),
  );
  const now = new Date();
  const guilds = new Map<string, Awaited<ReturnType<typeof loadGuildMark>>>();
  for (const sheet of sheets) {
    if (!sheet.guildId || guilds.has(sheet.guildId)) continue;
    guilds.set(sheet.guildId, await loadGuildMark(db, profile, sheet.guildId));
  }

  return (
    <section className="mx-auto max-w-6xl">
      <p className="text-xs tracking-[0.18em] text-brass uppercase">
        {active?.name ?? "No profile"}
      </p>
      <h1 className="mt-2 font-display text-4xl text-paper md:hidden">Characters</h1>
      {!active ? <p className="mt-4 text-lg text-mute">Create a profile in Settings.</p> : null}
      {active && !active.hasApiKey ? (
        <p className="mt-4 text-lg text-mute">Add an ArenaNet key in Settings before syncing.</p>
      ) : null}
      {active?.hasApiKey && !snapshot?.payload ? (
        <p className="mt-4 text-lg text-mute">
          {snapshot?.error ?? "Characters are still syncing."}
        </p>
      ) : null}
      {snapshot?.payload && snapshot.error ? (
        <p className="mt-4 text-bad">Showing the last successful sync. {snapshot.error}</p>
      ) : null}
      {snapshot?.payload && sheets.length === 0 ? (
        <p className="mt-4 text-lg text-mute">This account has no characters.</p>
      ) : null}
      {sheets.length > 0 ? (
        <div className="mt-6 flex flex-col gap-4">
          {sheets.map((sheet) => {
            const guild = sheet.guildId ? guilds.get(sheet.guildId) : undefined;
            return (
              <CharacterSummary
                key={sheet.name}
                sheet={sheet}
                classLabel={className(sheet.profession, sheet.specializationIds, specs)}
                guild={guild?.mark ?? null}
                guildReason={guild?.reason ?? "This character is not representing a guild."}
                now={now}
              />
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
