export const WALLET_SHOW_OPTIONS = ["personalized", "full", "held", "wishlist", "tracked"] as const;
export type WalletShow = (typeof WALLET_SHOW_OPTIONS)[number];
export type WalletLocationMode = "earn" | "spend" | "either";

export type WalletFilterRow = {
  id: number;
  balance: number | null;
  personalized: boolean;
  wishlist: boolean;
  tracked: boolean;
  earnLocations: string[];
  spendLocations: string[];
};

export type WalletFilters = {
  show: WalletShow[];
  locations: string[];
  locationMode: WalletLocationMode;
  hideEmpty: boolean;
};

export function normalizeWalletShow(values: readonly string[], fallback: WalletShow) {
  const allowed = new Set<string>(WALLET_SHOW_OPTIONS);
  const selected = [...new Set(values.filter((value): value is WalletShow => allowed.has(value)))];
  if (selected.includes("full")) return ["full"] as WalletShow[];
  return selected.length > 0 ? selected : [fallback];
}

export function walletRowMatches(row: WalletFilterRow, filters: WalletFilters) {
  const shown =
    filters.show.includes("full") ||
    (filters.show.includes("personalized") && row.personalized) ||
    (filters.show.includes("held") && (row.balance ?? 0) > 0) ||
    (filters.show.includes("wishlist") && row.wishlist) ||
    (filters.show.includes("tracked") && row.tracked);
  if (!shown) return false;
  if (filters.hideEmpty && row.balance === 0) return false;
  if (filters.locations.length === 0) return true;
  const candidates =
    filters.locationMode === "earn"
      ? row.earnLocations
      : filters.locationMode === "spend"
        ? row.spendLocations
        : [...row.earnLocations, ...row.spendLocations];
  return filters.locations.some((location) => candidates.includes(location));
}

export function walletLocationKeys(location: { region: string; mapSlug: string } | null) {
  return location ? [`region:${location.region}`, `map:${location.mapSlug}`] : ["unmapped"];
}
