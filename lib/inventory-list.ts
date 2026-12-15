export type InventorySortKey =
  "name" | "bags" | "bank" | "materials" | "shared" | "value" | "quantity";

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
    const a = key === "quantity" ? holdingTotal(left) : left[key];
    const b = key === "quantity" ? holdingTotal(right) : right[key];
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

export type InventoryLocation = "all" | "bags" | "bank" | "materials" | "shared";
export type BagOwner = { name: string; count: number };

export function inventoryResults<T extends SortableItem & { owners: BagOwner[] }>(
  items: T[],
  character: string,
  location: InventoryLocation,
  query: string,
  sort: InventorySortKey,
  direction: "asc" | "desc",
) {
  const matches = filterByName(items, query).flatMap((item) => {
    const owners =
      location !== "all" && location !== "bags"
        ? []
        : character
          ? item.owners.filter((owner) => owner.name === character)
          : item.owners;
    const row = {
      ...item,
      owners,
      bags:
        location === "all" || location === "bags"
          ? character
            ? (owners[0]?.count ?? 0)
            : item.bags
          : null,
      bank: location === "all" || location === "bank" ? item.bank : null,
      materials: location === "all" || location === "materials" ? item.materials : null,
      shared: location === "all" || location === "shared" ? item.shared : null,
    };
    return holdingTotal(row) > 0 ? [row] : [];
  });
  return sortItems(matches, sort, direction);
}

export function inventoryPage<T>(matches: T[], requested: number) {
  const size = 25;
  const pages = Math.max(1, Math.ceil(matches.length / size));
  const page = Math.min(Math.max(1, requested), pages);
  const start = (page - 1) * size;
  return { page, pages, start, rows: matches.slice(start, start + size) };
}
