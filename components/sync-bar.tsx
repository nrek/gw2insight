export function SyncBar({
  running,
  done,
  total,
}: {
  running: boolean;
  done: number;
  total: number;
}) {
  const ratio = total > 0 ? done / total : 0;
  const width = running ? Math.min(100, Math.max(ratio, 0.08) * 100) : 0;

  return (
    <div
      className="fixed top-0 right-0 left-0 z-50 h-px bg-black"
      role={running ? "progressbar" : undefined}
      aria-valuemin={running ? 0 : undefined}
      aria-valuemax={running ? 100 : undefined}
      aria-valuenow={running ? Math.round(width) : undefined}
      aria-label={running ? "Syncing account data" : undefined}
    >
      <div
        className="h-full"
        style={{ width: `${width}%`, backgroundColor: "var(--color-brass)" }}
      />
    </div>
  );
}
