import { splitCoins } from "@/lib/coins";

const COIN_ICONS = {
  gold: "/coins/gold.png",
  silver: "/coins/silver.png",
  copper: "/coins/copper.png",
} as const;

export function Coins({ copper }: { copper: number }) {
  const coins = splitCoins(copper);
  const parts = [
    coins.gold > 0 ? { label: "gold" as const, value: coins.gold, className: "text-brass" } : null,
    coins.silver > 0 || coins.gold > 0
      ? { label: "silver" as const, value: coins.silver, className: "text-fog" }
      : null,
    { label: "copper" as const, value: coins.copper, className: "text-[#c47a4a]" },
  ].filter(
    (part): part is { label: keyof typeof COIN_ICONS; value: number; className: string } =>
      part !== null,
  );

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      {parts.map((part) => (
        <span key={part.label} className={`inline-flex items-center gap-0.5 ${part.className}`}>
          {part.value}
          <img src={COIN_ICONS[part.label]} alt="" width={16} height={16} className="h-4 w-4" />
          <span className="sr-only"> {part.label}</span>
        </span>
      ))}
    </span>
  );
}
