import type { HallFocus } from "@/lib/hom";

export function HallBoard({ focus }: { focus: HallFocus }) {
  return (
    <>
      <section className="app-panel mt-4 p-5">
        <h2 className="font-display text-2xl text-paper">Your Hall progress</h2>
        <p className="mt-2">
          {focus.originalDone === null || !focus.originalTotal
            ? "Original titles unavailable. Sync achievements to check your account."
            : `${focus.originalDone} of ${focus.originalTotal} original titles earned`}
        </p>
        {focus.measurableTotal > 0 && (
          <p>
            {focus.measurableDone} of {focus.measurableTotal} measurable goals complete
          </p>
        )}
        {focus.newerTotal > 0 && (
          <p>
            {focus.newerDone} of {focus.newerTotal} newer achievements complete
          </p>
        )}
        <p className="mt-3 text-sm text-mute">
          GW2 achievement records don’t include every Guild Wars dedication. Enter your original
          Guild Wars character name in the{" "}
          <a
            href="https://hom.guildwars2.com/"
            target="_blank"
            rel="noreferrer"
            className="text-brass underline"
          >
            Hall of Monuments Reward Calculator
          </a>{" "}
          to check rewards.
        </p>
      </section>
      <section className="mt-6">
        <h2 className="text-lg font-semibold text-paper">Short wins</h2>
        {focus.shortWins.length > 0 ? (
          <div className="mt-3 flex flex-col gap-3">
            {focus.shortWins.map((row) => (
              <article key={row.id} className="app-panel p-4">
                <h3 className="font-display text-2xl">{row.title}</h3>
                <p className="mt-1 text-sm text-mute">
                  {row.detail}
                  {row.remaining != null ? ` ${row.remaining} left.` : ""}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-mute">
            {focus.measurableTotal
              ? "All measurable goals are complete."
              : "No goals could be measured. Check character, inventory and achievement access in Settings."}
          </p>
        )}
      </section>
      {focus.unknown.length > 0 ? (
        <section className="mt-6">
          <h2 className="text-lg font-semibold text-paper">Not measurable yet</h2>
          <div className="mt-3 flex flex-col gap-3">
            {focus.unknown.map((row) => (
              <article key={row.id} className="app-panel p-4">
                <h3 className="font-display text-2xl">{row.title}</h3>
                <p className="mt-1 text-sm text-mute">{row.detail}</p>
              </article>
            ))}
          </div>
        </section>
      ) : null}
      <p className="mt-6 text-sm text-mute">{focus.note}</p>
    </>
  );
}
