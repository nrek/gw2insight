// Keep these client helpers independent of the server-side vendor catalog.
export function marketplaceHeading(category: string, type: string) {
  const group = category.trim().toLowerCase();
  const kind = type.trim().toLowerCase();
  return group === kind || group === kind + "s" ? category : `${category} · ${type}`;
}

export function marketplaceColumns(width: number, gap: number) {
  // Leave room for costs and actions. Match the server's columns query limit.
  return Math.min(12, Math.max(1, Math.floor((width + gap) / (216 + gap))));
}

export function marketplacePageForResize(
  previousPage: number,
  previousPageSize: number,
  nextPageSize: number,
  total: number,
) {
  const firstIndex = Math.max(0, previousPage - 1) * Math.max(1, previousPageSize);
  const pageCount = Math.max(1, Math.ceil(total / Math.max(1, nextPageSize)));
  return Math.min(pageCount, Math.floor(firstIndex / Math.max(1, nextPageSize)) + 1);
}
