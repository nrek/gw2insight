import { splitCoins } from "@/lib/coins";

const COIN_ICONS = {
  gold: "/coins/gold.png",
  silver: "/coins/silver.png",
  copper: "/coins/copper.png",
} as const;

export function Coins({ copper }: { copper: number }) {
  const coins = splitCoins(copper);
  const sign = copper < 0 ? "−" : "";
  const parts = [
    coins.gold > 0 ? { label: "gold" as const, value: coins.gold, className: "text-brass" } : null,
    coins.silver > 0
      ? { label: "silver" as const, value: coins.silver, className: "text-fog" }
      : null,
    coins.copper > 0 || (coins.gold === 0 && coins.silver === 0)
      ? { label: "copper" as const, value: coins.copper, className: "text-[#c47a4a]" }
      : null,
  ].filter(
    (part): part is { label: keyof typeof COIN_ICONS; value: number; className: string } =>
      part !== null,
  );
  const spoken = `${copper < 0 ? "negative " : ""}${parts
    .map((part) => `${part.value.toLocaleString()} ${part.label}`)
    .join(", ")}`;

  return (
    <span
      className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums"
      aria-label={spoken}
    >
      {sign ? <span aria-hidden="true">{sign}</span> : null}
      {parts.map((part) => (
        <span
          key={part.label}
          aria-hidden="true"
          className={`inline-flex items-center gap-0.5 whitespace-nowrap ${part.className}`}
        >
          {part.value}
          <img src={COIN_ICONS[part.label]} alt="" width={16} height={16} className="h-4 w-4" />
        </span>
      ))}
    </span>
  );
}
