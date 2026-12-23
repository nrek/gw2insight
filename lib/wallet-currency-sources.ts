import sourceSnapshot from "@/lib/generated/wallet-currency-sources.json";

export type WikiCurrencySource = {
  currencyId: number;
  currencyName: string;
  pageTitle: string;
  section: string | null;
  summary: string;
  sourceUrl: string;
};

export const WIKI_CURRENCY_SOURCE_META = {
  refreshedAt: sourceSnapshot.refreshedAt,
};

export const WIKI_CURRENCY_SOURCES = sourceSnapshot.sources as WikiCurrencySource[];

const sourceByCurrencyId = new Map(
  WIKI_CURRENCY_SOURCES.map((source) => [source.currencyId, source] as const),
);

export function wikiCurrencySourceFor(currencyId: number) {
  return sourceByCurrencyId.get(currencyId) ?? null;
}

// The wiki snapshot flattens section headings and their lists into one line.
export function formatAcquisitionSummary(summary: string) {
  return summary
    .replace(/\s+(?=(?:Sold by|Rewarded by|Contained in|Gathered from)\b)/g, "\n")
    .trim()
    .replace(/^Sold by:?[ \t]*$/gm, "Sold by N/A")
    .replace(/^Sold by:?[ \t]+(?=For a (?:full table|cost comparison)\b)/gm, "Sold by N/A\n");
}

export function wikiCurrencyFallbackFor(
  currencyId: number,
  detailedSources: readonly { currencyId: number }[],
) {
  if (detailedSources.some((source) => source.currencyId === currencyId)) return null;
  const source = wikiCurrencySourceFor(currencyId);
  return source ? { ...source, summary: formatAcquisitionSummary(source.summary) } : null;
}
