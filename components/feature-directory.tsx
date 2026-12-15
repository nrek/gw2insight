import Link from "next/link";

export type FeatureDirectoryEntry = {
  title: string;
  href: string;
  description: string;
  action: string;
};

export function FeatureDirectory({ entries }: { entries: FeatureDirectoryEntry[] }) {
  return (
    <section aria-label="World activities">
      <div className="grid gap-4 @min-[38rem]/workspace:grid-cols-2 @min-[60rem]/workspace:grid-cols-3">
        {entries.map((entry) => (
          <article
            key={`${entry.title}-${entry.href}`}
            className="flex flex-col rounded-xl border border-line bg-panel p-5"
          >
            <h2 className="font-display text-2xl text-paper">{entry.title}</h2>
            <p className="mt-2 flex-1 text-sm text-mute">{entry.description}</p>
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
