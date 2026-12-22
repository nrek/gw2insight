const SKIP = new Set([
  "unknown",
  "use materials you already own",
  "buy missing materials",
  "craft in order",
  "entries are not listed",
  "vault chests are complete",
  "nothing further is open",
  "confirm it is still open",
  "note what is still missing",
  "finish the next contribution",
]);

export function wikiPageUrl(title: string): string | null {
  const cleaned = title.trim().replace(/\.$/, "");
  if (cleaned.length < 3) return null;
  const key = cleaned.toLowerCase();
  if (SKIP.has(key) || key.startsWith("name the ") || key.startsWith("finish the open"))
    return null;
  return `https://wiki.guildwars2.com/wiki/${encodeURI(cleaned.replace(/ /g, "_"))}`;
}

export function achievementWiki(name: string, source?: string | null) {
  if (source?.startsWith("https://wiki.guildwars2.com/wiki/")) return source;
  return (
    "https://wiki.guildwars2.com/wiki/Special:Search?search=" +
    encodeURIComponent(name.trim() + " achievement")
  );
}
