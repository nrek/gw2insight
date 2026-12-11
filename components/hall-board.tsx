import type { HallFocus } from "@/lib/hom";

export function HallBoard({ focus }: { focus: HallFocus }) {
  return (
    <>
      <section className="mt-6">
        <h2 className="text-lg font-semibold text-paper">Short wins</h2>
        {focus.shortWins.length > 0 ? (
          <div className="mt-3 flex flex-col gap-3">
            {focus.shortWins.map((row) => (
              <article key={row.id} className="rounded-xl border border-line px-4 py-4">
                <h3 className="font-display text-2xl">{row.title}</h3>
                <p className="mt-1 text-sm text-mute">
                  {row.detail}
                  {row.remaining != null ? ` ${row.remaining} left.` : ""}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-3 text-sm text-mute">No measured objective is still open.</p>
        )}
      </section>
      {focus.unknown.length > 0 ? (
        <section className="mt-6">
          <h2 className="text-lg font-semibold text-paper">Not measurable yet</h2>
          <div className="mt-3 flex flex-col gap-3">
            {focus.unknown.map((row) => (
              <article key={row.id} className="rounded-xl border border-line px-4 py-4">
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
