"use client";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faRotate } from "@fortawesome/free-solid-svg-icons";
import "./today.css";

export const TodaySync = createContext<{
  running: boolean;
  error: string | null;
  refresh: () => void;
  available: boolean;
}>({ running: false, error: null, refresh: () => {}, available: false });

export function RefreshAccount({ compact = false }: { compact?: boolean }) {
  const { running, error, refresh, available } = useContext(TodaySync);
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const trigger = button.current;
    return () => {
      // When fresh evidence replaces the action, keep keyboard focus on the guide.
      if (!compact && trigger && document.activeElement === trigger) {
        const guide = trigger.parentElement?.querySelector("a");
        queueMicrotask(() => {
          if (guide?.isConnected && document.activeElement === document.body)
            guide.focus({ preventScroll: true });
        });
      }
    };
  }, [compact]);
  if (!available) return null;
  const label = running
    ? "Refreshing account…"
    : error
      ? "Retry account refresh"
      : "Refresh account data";
  return (
    <button
      ref={button}
      type="button"
      aria-disabled={running}
      aria-label={label}
      title={label}
      className={compact ? "ty-refresh" : "ty-primary"}
      onClick={() => {
        if (!running) refresh();
      }}
    >
      {!compact && label}
      <FontAwesomeIcon icon={faRotate} aria-hidden="true" />
    </button>
  );
}

// Keyed siblings keep native disclosure state when the reading order changes.
export function TodayColumns({ stories, vault }: { stories: ReactNode; vault: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  const focused = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const root = host.current!;
    const observer = new ResizeObserver(([entry]) => {
      const next = entry.contentRect.width >= 960;
      if (next === wide) return;
      focused.current = root.contains(document.activeElement)
        ? (document.activeElement as HTMLElement)
        : null;
      setWide(next);
    });
    observer.observe(root);
    focused.current?.focus({ preventScroll: true });
    focused.current = null;
    return () => observer.disconnect();
  }, [wide]);
  const columns = [
    <div key="vault" className="ty-vault">
      {vault}
    </div>,
    stories ? (
      <div key="stories" className="ty-stories">
        {stories}
      </div>
    ) : null,
  ];
  return (
    <div ref={host} className="ty-columns">
      {wide ? columns.reverse() : columns}
    </div>
  );
}
