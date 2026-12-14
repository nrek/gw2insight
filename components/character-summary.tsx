import {
  LAST_LOGIN_REASON,
  formatBirthdate,
  formatCharacterAge,
  formatDailyPlaytime,
  formatPlaytime,
  type CharacterSheet,
} from "@/lib/character-sheet";
import type { GuildMark } from "@/lib/character-display";
import { GuildBadge } from "@/components/guild-mark";

export function CharacterSummary({
  sheet,
  classLabel,
  guild,
  guildReason,
  now,
}: {
  sheet: CharacterSheet;
  classLabel: string;
  guild: GuildMark | null;
  guildReason: string | null;
  now: Date;
}) {
  const identity = [sheet.level === null ? null : `Lvl ${sheet.level}`, sheet.race, classLabel]
    .filter(Boolean)
    .join(" ");
  const age = sheet.created ? formatCharacterAge(sheet.created, now) : null;
  const birthdate = sheet.created ? formatBirthdate(sheet.created) : null;
  const daily =
    sheet.ageSeconds !== null && sheet.created
      ? formatDailyPlaytime(sheet.ageSeconds, sheet.created, now)
      : null;

  return (
    <article className="rounded-xl border border-line bg-black px-4 py-4">
      <a
        href={`/characters/${encodeURIComponent(sheet.name)}`}
        className="font-display text-3xl text-paper underline decoration-brass/70 underline-offset-4"
      >
        {sheet.name}
      </a>
      <p className="mt-1 text-sm text-fog">{identity}</p>
      <div className="mt-2">
        <GuildBadge mark={guild} reason={guildReason} />
      </div>
      <dl className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div>
          <dt className="text-xs tracking-[0.14em] text-brass uppercase">Disciplines</dt>
          {sheet.crafting === null ? (
            <dd className="mt-1 text-sm text-mute">Crafting was not in this character snapshot.</dd>
          ) : sheet.crafting.length === 0 ? (
            <dd className="mt-1 text-sm text-mute">No crafting disciplines.</dd>
          ) : (
            <dd className="mt-1 text-sm text-paper">
              {sheet.crafting.map((row) => (
                <span key={row.discipline} className="block">
                  {row.discipline}: {row.rating}
                  {row.active ? " · Active" : ""}
                </span>
              ))}
            </dd>
          )}
        </div>
        <div>
          <dt className="text-xs tracking-[0.14em] text-brass uppercase">Playtime</dt>
          <dd className="mt-1 text-sm text-paper">
            {sheet.ageSeconds === null
              ? "Playtime was not in this character snapshot."
              : formatPlaytime(sheet.ageSeconds)}
          </dd>
          {daily ? <dd className="text-sm text-mute">{daily}</dd> : null}
        </div>
        <div>
          <dt className="text-xs tracking-[0.14em] text-brass uppercase">Last login</dt>
          <dd className="mt-1 text-sm text-mute">{LAST_LOGIN_REASON}</dd>
        </div>
        <div>
          <dt className="text-xs tracking-[0.14em] text-brass uppercase">Character age</dt>
          <dd className="mt-1 text-sm text-paper">
            {age ?? "Character age was not in this snapshot."}
          </dd>
        </div>
        <div>
          <dt className="text-xs tracking-[0.14em] text-brass uppercase">Birthdate</dt>
          <dd className="mt-1 text-sm text-paper">
            {birthdate ?? "Birthdate was not in this snapshot."}
          </dd>
        </div>
      </dl>
    </article>
  );
}
