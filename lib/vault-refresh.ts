import { nextVaultReset } from "./vault";

function nextBoundary(at: number) {
  const now = new Date(at);
  return Math.min(nextVaultReset("daily", now).getTime(), nextVaultReset("weekly", now).getTime());
}

// Keep the reset alarm armed even when a pre-reset sync is still in flight.
export function scheduleVaultRefresh(
  checkedAt: number,
  expire: () => void,
  sync: () => Promise<void>,
) {
  const interval = 5 * 60_000;
  let boundary = nextBoundary(Number.isFinite(checkedAt) ? checkedAt : Date.now());
  let due = Number.isFinite(checkedAt) ? checkedAt + interval : Date.now() + 1_000;
  let busy = false;
  let stopped = false;
  let timer: number;

  function wake() {
    if (stopped) return;
    window.clearTimeout(timer);
    if (document.visibilityState === "hidden") return;
    const now = Date.now();
    if (now >= boundary) {
      boundary = nextBoundary(now);
      due = now;
      expire();
    }
    if (!busy && now >= due) {
      busy = true;
      due = Infinity;
      void sync().finally(() => {
        busy = false;
        // A reset while busy has already queued a follow-up.
        due = Math.min(due, Date.now() + interval);
        wake();
      });
    }
    timer = window.setTimeout(wake, (busy ? boundary : Math.min(boundary, due)) - now);
  }

  wake();
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("pageshow", wake);
  return () => {
    stopped = true;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", wake);
    window.removeEventListener("pageshow", wake);
  };
}
