import Image from "next/image";
import type { HallFocus } from "@/lib/hom";
import { wiki } from "@/lib/hall-guide";
import hero from "../app/hall/art/hall_of_monuments_promo_wide_01.jpg";
import core from "../app/hall/art/core.png";
import pvp from "../app/hall/art/pvp.png";
import wvw from "../app/hall/art/wvw.png";
import box from "../app/hall/art/monument_weapon_selection_box.png";

const banners = new Map([
  [499, core],
  [497, pvp],
  [493, wvw],
]);
const link = "text-brass underline underline-offset-4";
function Milestone({ current, tiers }: { current: number | null; tiers: [number, string][] }) {
  const max = tiers[tiers.length - 1][0];
  const next = tiers.find(([target]) => target > (current ?? 0));
  return (
    <>
      <p className="mt-3 text-sm text-mute">
        {current === null ? "Progress unavailable" : `${current} / ${max}`}
      </p>
      {current !== null && (
        <progress
          className="my-2 block h-1.5 w-full accent-amber-400"
          value={current}
          max={max}
          aria-label="Reward progress"
        />
      )}
      <p className="mt-2 text-sm text-paper">
        {next ? (
          <>
            <span className="text-brass">
              {current === null ? `At ${next[0]}` : `${next[0] - current} more`} ·{" "}
            </span>
            {next[1]}
          </>
        ) : (
          "Final milestone reached"
        )}
      </p>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-brass">All rewards</summary>
        {tiers.map(([at, reward]) => (
          <p key={at} className="mt-2 text-mute">
            {at} · {reward}
          </p>
        ))}
      </details>
    </>
  );
}
function Objectives({ rows }: { rows: HallFocus["guide"]["legacy"] }) {
  return (
    <ul className="mt-3 divide-y divide-white/10">
      {rows.map((row) => (
        <li key={row.key} className="py-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <a className={link} href={row.href} target="_blank" rel="noreferrer">
              {row.title} ↗
            </a>
            {row.status && <span className="text-paper">{row.status}</span>}
          </div>
          {row.goal && <p className="mt-1 text-mute">{row.goal}</p>}
        </li>
      ))}
    </ul>
  );
}
export function HallBoard({ focus }: { focus: HallFocus }) {
  const { intro, tracks, campaigns, mastery, legacy } = focus.guide;
  return (
    <div className="mt-4 space-y-5">
      <header className="app-panel relative isolate overflow-hidden p-6 sm:p-9">
        <Image
          src={hero}
          alt=""
          priority
          fill
          sizes="(max-width: 1024px) 100vw, 1024px"
          className="-z-20 object-cover"
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/95 via-black/75 to-black/30" />
        <div className="max-w-md text-white">
          <p className="text-xs uppercase tracking-widest text-amber-200">Eye of the North</p>
          <h2 className="mt-2 font-display text-4xl">Hall of Monuments</h2>
          <p className="my-3 text-sm">
            {intro === 7
              ? "Introduction complete. Visit a Record Keeper to update Campaigns of the Commander."
              : "Speak with Kimmes the Historian, then meet Chronicler Lily to record your accomplishments."}
          </p>
          <a className={link} href={wiki + "Monuments:_Guild_Wars_2#achievement10122"}>
            Introduction guide{intro !== null && ` · ${intro}/7`} ↗
          </a>
        </div>
      </header>
      <section>
        <h2 className="font-display text-2xl text-paper">Monument rewards</h2>
        <p className="my-2 text-sm text-mute">
          {focus.originalDone === null ? "Sync achievements to see account progress. " : ""}Each
          track uses its own mastery counter. Missing records stay unmarked. Check completed
          objectives in the in-game Hall to claim rewards.
        </p>
        <div className="grid items-start gap-3 md:grid-cols-3">
          {tracks.map((t) => (
            <article key={t.id} className="app-panel min-w-0 p-4">
              <div className="flex items-center gap-3">
                <Image src={banners.get(t.id)!} width={48} height={48} alt="" />
                <h3 className="font-display text-xl text-paper">{t.title}</h3>
              </div>
              <Milestone
                current={t.current}
                tiers={[
                  [t.step, `Monument Banner recipe · ${t.mode}`],
                  [2 * t.step, "Monument Weapon Selection Box"],
                  [3 * t.step, "Hero’s Monument Banner recipe"],
                  [4 * t.step, "Monument Weapon Selection Box"],
                  [5 * t.step, `Legend’s Monument Banner recipe and ${t.spark} Spark`],
                ]}
              />
              <a
                className={link + " mt-3 inline-block text-sm"}
                href={wiki + "Monument_to_" + t.title.replaceAll(" ", "_") + "_Mastery"}
              >
                Mastery guide ↗
              </a>
              {t.rows[0] && t.rows[0].rank < 2 && t.current !== t.step * 5 && (
                <Objectives rows={t.rows.slice(0, 1)} />
              )}
            </article>
          ))}
        </div>
      </section>
      <section className="grid items-start gap-3 sm:grid-cols-2">
        <article className="app-panel p-5">
          <h3 className="font-display text-xl text-paper">
            <a className={link} href={wiki + "Monuments:_Guild_Wars_2#achievement10059"}>
              Campaigns of the Commander ↗
            </a>
          </h3>
          <p className="mt-2 text-sm text-mute">
            Complete qualifying series such as Eventful or World Warden, then speak to a Record
            Keeper.
          </p>
          <Milestone
            current={campaigns}
            tiers={[
              [25, "Wizard’s Ascended Armor Chest"],
              [50, "32-Slot Ancient Hero’s Backpack"],
              [75, "Legendary Weapon Starter Key—Universal"],
              [100, "Monument Builder’s Legacy and Scion Prismatic Spark"],
            ]}
          />
        </article>
        <article className="app-panel p-5">
          <h3 className="font-display text-xl text-paper">Hall of Monuments Mastery</h3>
          <p className="mt-2 text-sm text-mute">
            Complete Monument to Mastery achievements across the Hall.
          </p>
          <Milestone
            current={mastery}
            tiers={[3, 4, 5, 6, 7, 8].map((n) => [
              n,
              n === 8
                ? "Prismatic Banner Bundle and Prism Pink Spark"
                : n % 2
                  ? "Prismatic Champion’s Locked Box"
                  : "Prismatic Banner Bundle",
            ])}
          />
        </article>
      </section>
      <section className="app-panel p-5">
        <div className="flex items-center gap-3">
          <Image src={box} width={44} height={44} alt="" />
          <h2 className="font-display text-2xl text-paper">Find an objective</h2>
        </div>
        <p className="my-3 text-sm text-mute">
          Reward checks and unfinished achievements appear first. Open a title for its wiki guide.
        </p>
        {tracks.map((t) => (
          <details key={t.id} className="border-t border-white/10 py-3">
            <summary className="cursor-pointer text-paper">
              {t.title} · {t.rows.length} objectives
              {t.rows.some((r) => r.rank === 0) && (
                <span className="text-brass">
                  {" "}
                  · {t.rows.filter((r) => r.rank === 0).length} rewards to check
                </span>
              )}
            </summary>
            <Objectives rows={t.rows} />
          </details>
        ))}
      </section>
      <details className="app-panel p-5">
        <summary className="cursor-pointer text-paper">
          Original Guild Wars titles ·{" "}
          {focus.originalDone === null
            ? "Sync to check"
            : `${focus.originalDone} / ${legacy.length}`}
        </summary>
        <p className="mt-3 text-sm text-mute">
          Enter your original Guild Wars character name in the{" "}
          <a className={link} href="https://hom.guildwars2.com/">
            Hall of Monuments Reward Calculator
          </a>{" "}
          to check dedications.
        </p>
        <Objectives rows={legacy} />
      </details>
      <p className="text-sm text-mute">
        Game data and artwork © ArenaNet. Objectives and rewards adapted from the{" "}
        <a className={link} href={wiki + "Hall_of_Monuments"}>
          Guild Wars 2 Wiki ↗
        </a>
        . Check the in-game Hall for Guild Wars 3 unlocks.
      </p>
    </div>
  );
}
