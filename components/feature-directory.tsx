import Link from "next/link";

export type FeatureDirectoryEntry = {
  title: string;
  href: string;
  description: string;
  evidence: string;
  action: string;
};

export function FeatureDirectory({
  kicker,
  title,
  description,
  entries,
}: {
  kicker: string;
  title: string;
  description: string;
  entries: FeatureDirectoryEntry[];
}) {
  return (
    <section className="mx-auto max-w-6xl">
      <p className="text-xs tracking-[0.18em] text-brass uppercase">{kicker}</p>
      <h1 className="mt-2 font-display text-4xl text-paper">{title}</h1>
      <p className="mt-3 max-w-3xl text-fog">{description}</p>
      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {entries.map((entry) => (
          <article
            key={`${entry.title}-${entry.href}`}
            className="flex flex-col rounded-xl border border-line bg-panel p-5"
          >
            <h2 className="font-display text-2xl text-paper">{entry.title}</h2>
            <p className="mt-2 flex-1 text-sm leading-relaxed text-mute">{entry.description}</p>
            <p className="mt-4 text-xs tracking-wide text-fog uppercase">{entry.evidence}</p>
            <Link
              href={entry.href}
              className="mt-4 self-start rounded-md border border-brass px-3 py-2 text-sm text-brass"
            >
              {entry.action}
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
