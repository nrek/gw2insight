export type InventorySortKey = "name" | "bags" | "bank" | "materials" | "shared" | "value";

export type SortableItem = {
  name: string;
  bags: number | null;
  bank: number | null;
  materials: number | null;
  shared: number | null;
  value: number | null;
};

export function filterByName<T extends { name: string }>(items: T[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((item) => item.name.toLowerCase().includes(needle));
}

export function sortItems<T extends SortableItem>(
  items: T[],
  key: InventorySortKey,
  direction: "asc" | "desc",
) {
  const sign = direction === "asc" ? 1 : -1;
  return [...items].sort((left, right) => {
    if (key === "name") return left.name.localeCompare(right.name) * sign;
    const a = key === "value" ? left.value : left[key];
    const b = key === "value" ? right.value : right[key];
    if (a === null && b === null) return left.name.localeCompare(right.name);
    if (a === null) return 1;
    if (b === null) return -1;
    return (a - b) * sign || left.name.localeCompare(right.name);
  });
}

export function holdingTotal(item: {
  bags: number | null;
  bank: number | null;
  materials: number | null;
  shared: number | null;
}) {
  return [item.bags, item.bank, item.materials, item.shared].reduce<number>(
    (sum, value) => sum + (value ?? 0),
    0,
  );
}
