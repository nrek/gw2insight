type PreparationStage = "reading" | "checking" | "assembling" | "failed";

const MILESTONES = [
  {
    id: "reading" as const,
    title: "Reading your account",
    detail: "Loading the available account, character, and Wizard’s Vault evidence.",
  },
  {
    id: "checking" as const,
    title: "Checking what’s left",
    detail: "Comparing verified progress and holdings with the current catalog.",
  },
  {
    id: "assembling" as const,
    title: "Putting Today together",
    detail: "Qualifying and deduplicating useful actions for this account.",
  },
] as const;

const ORDER: Record<Exclude<PreparationStage, "failed">, number> = {
  reading: 0,
  checking: 1,
  assembling: 2,
};

export function FirstTodayPreparation({
  stage,
  error,
  onRetry,
}: {
  stage: PreparationStage;
  error: string | null;
  onRetry: () => void;
}) {
  const current = stage === "failed" ? -1 : ORDER[stage];
  return (
    <section
      className="mx-auto mt-6 max-w-2xl rounded-2xl border border-line bg-panel p-6 sm:p-8"
      aria-labelledby="first-today-title"
      aria-live="polite"
    >
      <p className="text-xs tracking-[0.16em] text-brass uppercase">First edition</p>
      <h2 id="first-today-title" className="mt-2 font-display text-4xl text-paper">
        Preparing your first Today
      </h2>
      <p className="mt-3 text-sm leading-6 text-mute">
        This uses only the account domains your ArenaNet key allows. Slower optional sources can
        continue after the first useful edition opens.
      </p>

      <ol className="mt-6 grid gap-3">
        {MILESTONES.map((milestone, index) => {
          const complete = current > index;
          const active = current === index;
          return (
            <li
              key={milestone.id}
              className={`rounded-xl border p-4 ${active ? "border-brass bg-brass/5" : "border-line bg-ink/30"}`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs ${complete ? "border-teal text-teal" : active ? "border-brass text-brass" : "border-line text-mute"}`}
                  aria-hidden
                >
                  {complete ? "✓" : index + 1}
                </span>
                <div>
                  <h3 className="font-semibold text-paper">{milestone.title}</h3>
                  <p className="mt-1 text-sm text-mute">{milestone.detail}</p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      {stage === "failed" ? (
        <div className="mt-5 rounded-xl border border-bad/40 bg-bad/10 p-4">
          <p className="text-sm text-bad">
            {error ?? "The account refresh did not finish. Your key and inventory were not logged."}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" className="btn-primary" onClick={onRetry}>
              Retry now
            </button>
            <a href="/settings" className="btn-ghost no-underline">
              Review key and permissions
            </a>
          </div>
        </div>
      ) : (
        <p className="mt-5 text-sm text-mute">
          No estimated percentage — each step advances from real sync state.
        </p>
      )}
    </section>
  );
}
