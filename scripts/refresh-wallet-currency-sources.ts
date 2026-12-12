import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import currencySnapshot from "../lib/generated/currencies.json";

const WIKI_API = "https://wiki.guildwars2.com/api.php";
const OUTPUT_PATH = path.resolve(process.cwd(), "lib/generated/wallet-currency-sources.json");
const CONCURRENCY = 6;
const headers = { "User-Agent": "GW2Insight wallet source refresh (+https://gw2insight.com)" };

type Currency = { id: number; name: string };
type WikiSection = { index: string; line: string };
type ParseResponse = {
  error?: { info?: string };
  parse?: { title: string; sections?: WikiSection[]; text?: string };
};

async function getJson(url: URL): Promise<ParseResponse> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(url, { headers });
    if (response.ok) return (await response.json()) as ParseResponse;
    if (![403, 429, 502, 503, 504].includes(response.status) || attempt === 4) {
      throw new Error(`${response.status} ${response.statusText}: ${url}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1_000 * 2 ** attempt));
  }
  throw new Error(`Unreachable retry state: ${url}`);
}

function parseUrl(page: string, prop: "sections" | "text", section?: string) {
  const url = new URL(WIKI_API);
  url.search = new URLSearchParams({
    action: "parse",
    format: "json",
    formatversion: "2",
    redirects: "1",
    page,
    prop,
    ...(section ? { section } : {}),
  }).toString();
  return url;
}

function decodeEntities(value: string) {
  const named: Record<string, string> = {
    amp: "&",
    apos: "'",
    gt: ">",
    hellip: "…",
    lt: "<",
    nbsp: " ",
    quot: '"',
  };
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith("#")) {
      const hex = entity[1]?.toLowerCase() === "x";
      const code = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

function summarizeHtml(html: string) {
  const text = decodeEntities(
    html
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
      .replace(/<table\b[^>]*>[\s\S]*?<\/table>/gi, " ")
      .replace(/<sup\b[^>]*>[\s\S]*?<\/sup>/gi, " ")
      .replace(/<li\b[^>]*>/gi, " • ")
      .replace(/<\/(?:li|p|dd|dt|div|h[1-6])>/gi, " ")
      .replace(/<br\s*\/?\s*>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^Contents\b.*Acquisition\s*\[\s*edit\s*\]\s*/i, "")
    .replace(/\[\s*edit\s*\]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= 420) return text;
  const clipped = text.slice(0, 417);
  const sentence = clipped.lastIndexOf(". ");
  return `${sentence > 180 ? clipped.slice(0, sentence + 1) : clipped.trimEnd()}…`;
}

function wikiUrl(title: string) {
  return `https://wiki.guildwars2.com/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`;
}

async function fetchCurrencySource(currency: Currency) {
  if (!currency.name.trim()) {
    return {
      currencyId: currency.id,
      currencyName: `Currency ${currency.id}`,
      pageTitle: "Currency",
      section: null,
      summary:
        "ArenaNet does not currently provide a name or acquisition location for this currency. See the Guild Wars 2 Wiki currency index for current community documentation.",
      sourceUrl: wikiUrl("Currency"),
    };
  }
  const sectionResponse = await getJson(parseUrl(currency.name, "sections"));
  if (!sectionResponse.parse) {
    throw new Error(`${currency.name}: ${sectionResponse.error?.info ?? "Wiki page not found"}`);
  }
  const acquisition = sectionResponse.parse.sections?.find((section) =>
    /^(acquisition|obtained from|acquisition methods)$/i.test(section.line.trim()),
  );
  const textResponse = await getJson(
    parseUrl(sectionResponse.parse.title, "text", acquisition?.index ?? "0"),
  );
  const summary = summarizeHtml(textResponse.parse?.text ?? "");
  return {
    currencyId: currency.id,
    currencyName: currency.name,
    pageTitle: sectionResponse.parse.title,
    section: acquisition?.line ?? null,
    summary: summary || "See the Guild Wars 2 Wiki for current acquisition methods and locations.",
    sourceUrl: wikiUrl(sectionResponse.parse.title),
  };
}

async function main() {
  const currencies = (currencySnapshot.definitions as Currency[]).filter(
    (currency) => currency.id !== 1,
  );
  const results = new Array<Awaited<ReturnType<typeof fetchCurrencySource>>>(currencies.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (cursor < currencies.length) {
        const index = cursor++;
        const currency = currencies[index];
        results[index] = await fetchCurrencySource(currency);
        console.log(`wiki wallet source ${index + 1}/${currencies.length}: ${currency.name}`);
      }
    }),
  );
  await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  const temporary = `${OUTPUT_PATH}.tmp`;
  await writeFile(
    temporary,
    `${JSON.stringify({ refreshedAt: new Date().toISOString(), sources: results }, null, 2)}\n`,
    "utf8",
  );
  await rename(temporary, OUTPUT_PATH);
  console.log(`wrote ${results.length} Wiki currency sources to ${OUTPUT_PATH}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
