import { wikiPageUrl } from "@/lib/wiki";

/** Bronze "wiki" pill. Builds the URL from a page title, or takes a full wiki href. */
export function WikiLink({
  title,
  href,
  label = "wiki",
  pill = true,
}: {
  title?: string;
  href?: string;
  label?: string;
  pill?: boolean;
}) {
  const target = href ?? (title ? wikiPageUrl(title) : null);
  if (!target) return null;
  return (
    <a
      href={target}
      target="_blank"
      rel="noopener noreferrer"
      className={
        pill
          ? "inline-block shrink-0 rounded-full bg-bronze-muted px-3 py-1 text-sm font-medium text-ink!"
          : "shrink-0 text-sm text-brass underline underline-offset-4"
      }
    >
      {label}
    </a>
  );
}
