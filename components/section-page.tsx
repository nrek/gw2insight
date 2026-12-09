export function SectionPage({
  kicker,
  title,
  body,
}: {
  kicker: string;
  title: string;
  body: string;
}) {
  return (
    <section className="mx-auto max-w-3xl">
      <p className="text-xs tracking-[0.18em] text-brass uppercase">{kicker}</p>
      <h1 className="mt-2 font-display text-4xl text-paper">{title}</h1>
      <p className="mt-4 max-w-xl text-lg leading-relaxed text-mute">{body}</p>
    </section>
  );
}
