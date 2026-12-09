export function formatTimeAgo(timestamp: string, now: number): string | null {
  const then = Date.parse(timestamp);
  if (!Number.isFinite(then)) return null;

  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  if (minutes === 0) return "just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const rest = minutes % 60;
    return `${hours}h${rest ? ` ${rest}m` : ""} ago`;
  }

  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return `${days}d${rest ? ` ${rest}h` : ""} ago`;
}
