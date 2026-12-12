import type { CSSProperties } from "react";

/**
 * GW2 rarity tier colors (wiki hues, two lightened for the dark theme:
 * Masterwork's #1a9306 and Legendary's #4C139D are unreadable on ink).
 * Unknown rarities return null and keep the theme's paper/line colors.
 */
export function rarityColor(rarity: string | null | undefined): string | null {
  switch (rarity) {
    case "Junk":
      return "#9e9e9e";
    case "Basic":
    case "Common":
      return "#ffffff";
    case "Fine":
      return "#62a4da";
    case "Masterwork":
      return "#2dc50e";
    case "Rare":
      return "#fcd00b";
    case "Exotic":
      return "#ffa405";
    case "Ascended":
      return "#fb3e8d";
    case "Legendary":
      return "#b47af0";
    default:
      return null;
  }
}

/** Inline color style for an item name, or undefined for theme-default tiers. */
export function rarityText(rarity: string | null | undefined): CSSProperties | undefined {
  const color = rarityColor(rarity);
  return color ? { color } : undefined;
}

/** Inline border style for an item icon, or undefined for theme-default tiers. */
export function rarityFrame(
  rarity: string | null | undefined,
  width = 1,
): CSSProperties | undefined {
  const color = rarityColor(rarity);
  return color ? { border: `${width}px solid ${color}` } : undefined;
}
