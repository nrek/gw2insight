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

export function wikiCurrencyFallbackFor(
  currencyId: number,
  detailedSources: readonly { currencyId: number }[],
) {
  if (detailedSources.some((source) => source.currencyId === currencyId)) return null;
  return wikiCurrencySourceFor(currencyId);
}
