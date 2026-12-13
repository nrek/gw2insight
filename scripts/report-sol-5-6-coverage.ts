import { writeFile } from "node:fs/promises";
import path from "node:path";
import progressionCatalog from "../lib/generated/progression-catalog.json";
import { EARNING_SOURCES, NON_COIN_CURRENCIES, VENDOR_OFFERS } from "../lib/marketplace-catalog";

const earnCurrencies = new Set(EARNING_SOURCES.map((source) => source.currencyId));
const spendCurrencies = new Set(
  VENDOR_OFFERS.flatMap((offer) =>
    offer.costs.flatMap((cost) => (cost.kind === "currency" ? [cost.currencyId] : [])),
  ),
);
const marketplaceRewards = new Set(VENDOR_OFFERS.map((offer) => offer.reward.id));
const mounts = progressionCatalog.families.mounts.entries;
const collections = progressionCatalog.families.collections.entries;
const fractalScales = progressionCatalog.families["fractal-scales"].entries;

const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  workOrder: "GW2-Insight-Sol-5.6-Detail-Pass",
  families: {
    mountBranches: {
      upstreamCount: mounts.length,
      importedDistinctCount: mounts.length,
      renderedCountWithFiltersCleared: mounts.length,
      fullyGuidedCount: 0,
      partialCount: mounts.length,
      unresolvedIds: mounts.map((mount) => mount.id),
      reasons: [
        "Route choices and first actions are sourced, but step-level achievement, cost, NPC, and reset records are not yet imported.",
      ],
    },
    marketplaceRewards: {
      upstreamCount: null,
      importedDistinctCount: marketplaceRewards.size,
      renderedCountWithFiltersCleared: marketplaceRewards.size,
      fullyGuidedCount: marketplaceRewards.size,
      partialCount: 0,
      unresolvedIds: [],
      reasons: [
        "Upstream total is not asserted because the generated catalog combines multiple source families.",
      ],
    },
    currencies: {
      upstreamCount: NON_COIN_CURRENCIES.length,
      importedDistinctCount: NON_COIN_CURRENCIES.length,
      renderedCountWithFiltersCleared: NON_COIN_CURRENCIES.length,
      fullyGuidedCount: [...new Set([...earnCurrencies].filter((id) => spendCurrencies.has(id)))]
        .length,
      partialCount: NON_COIN_CURRENCIES.filter(
        (currency) => !earnCurrencies.has(currency.id) || !spendCurrencies.has(currency.id),
      ).length,
      unresolvedIds: NON_COIN_CURRENCIES.filter((currency) => !earnCurrencies.has(currency.id)).map(
        (currency) => currency.id,
      ),
      reasons: [
        "Currencies without curated earning rows use the versioned Guild Wars 2 Wiki fallback.",
      ],
    },
    achievements: {
      upstreamCount: collections.length,
      importedDistinctCount: collections.length,
      renderedCountWithFiltersCleared: null,
      fullyGuidedCount: 0,
      partialCount: collections.length,
      unresolvedIds: [],
      reasons: [
        "Collection definitions and objectives are cached; rendered near-complete results depend on the signed-in account snapshot.",
      ],
    },
    fractalScales: {
      upstreamCount: 100,
      importedDistinctCount: fractalScales.length,
      renderedCountWithFiltersCleared: fractalScales.length,
      fullyGuidedCount: fractalScales.length,
      partialCount: 0,
      unresolvedIds: [],
      reasons: [
        "Static tier and scale progression is cached from the versioned Wiki source; rotating instabilities are intentionally separate.",
      ],
    },
    supportedRecipes: {
      upstreamCount: null,
      importedDistinctCount: null,
      renderedCountWithFiltersCleared: null,
      fullyGuidedCount: null,
      partialCount: null,
      unresolvedIds: [],
      reasons: [
        "Recipe counts depend on the active versioned local catalog and were not opened by this offline report.",
      ],
    },
  },
};

async function main() {
  const destination = path.join(process.cwd(), "lib", "generated", "sol-5-6-coverage.json");
  await writeFile(destination, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`Wrote ${destination}`);
}

void main();
