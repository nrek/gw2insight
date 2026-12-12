export function currencyLabelForAmount(name: string, amount: number) {
  if (name === "Gem" && amount !== 1) return "Gems";
  return name;
}
