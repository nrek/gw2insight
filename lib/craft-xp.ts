export type XpKind = "refinement" | "part" | "item" | "exotic";

const SPAN: Record<XpKind, number> = {
  refinement: 25,
  part: 25,
  item: 40,
  exotic: 250,
};

const MULTIPLIER: Record<XpKind, number> = {
  refinement: 0.3,
  part: 0.6,
  item: 1.4,
  exotic: 1.85,
};

export function xpRequired(level: number) {
  if (level <= 0) return 0;
  if (level > 400) return 24028;
  let value = 500;
  for (let current = 2; current <= level; current += 1) value = Math.floor(value * 1.01);
  return value;
}

export function nextMilestone(rating: number, target: number, checkpoint?: number | null) {
  return Math.min(
    target,
    checkpoint != null && checkpoint > rating ? checkpoint : (Math.floor(rating / 25) + 1) * 25,
  );
}

// The API reports the rating, but not partial progress inside it.
export function milestoneXp(rating: number, milestone: number) {
  let total = 0;
  for (let level = rating + 1; level <= milestone; level++) total += xpRequired(level);
  return total;
}

export function xpKind(type: string, rarity: string | null): XpKind {
  if (type === "Refinement") return "refinement";
  if (type === "Component" || type === "Insignia" || type === "Inscription") return "part";
  if (rarity === "Exotic") return "exotic";
  return "item";
}

export function rarityBonus(kind: XpKind, rarity: string | null, discover: boolean) {
  if (kind === "exotic") return discover ? 2 : 1;
  if (rarity === "Rare") return discover ? 4.25 : 3.25;
  if (rarity === "Masterwork") return discover ? 3 : 2;
  return discover ? 2 : 1;
}

export function craftExperience(rating: number, minRating: number, kind: XpKind, bonus: number) {
  if (rating < minRating || rating >= 500) return 0;
  const over = rating - minRating;
  const progress = 1 - over / SPAN[kind];
  if (progress <= 0) return 0;
  return Math.round(xpRequired(rating + 1) * MULTIPLIER[kind] * progress * bonus);
}

export function applyCraftXp(rating: number, bank: number, gain: number) {
  let next = rating;
  let pool = bank + gain;
  while (next < 500 && pool >= xpRequired(next + 1)) {
    pool -= xpRequired(next + 1);
    next += 1;
  }
  return { rating: next, bank: pool };
}
