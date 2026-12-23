"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ACTIVITY_GROUPS,
  ACTIVITY_IDS,
  activityLabel,
  allActivities,
  normalizeActivities,
  type ActivityId,
  type ActivityView,
} from "@/lib/activities";

function GroupCheckbox({
  label,
  activities,
  selected,
  disabled,
  onChange,
}: {
  label: string;
  activities: readonly ActivityId[];
  selected: ActivityId[];
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const count = activities.filter((activity) => selected.includes(activity)).length;
  const checked = count === activities.length;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = count > 0 && !checked;
  }, [checked, count]);
  return (
    <label className="flex min-h-11 items-center gap-3 rounded-md px-2 py-2 text-sm font-semibold text-paper hover:bg-canopy">
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-checked={count > 0 && !checked ? "mixed" : checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 accent-[var(--color-brass)]"
      />
      {label}
    </label>
  );
}

export function ActivityControls({
  today = false,
  activeId,
  entered,
}: {
  today?: boolean;
  activeId: string | null;
  entered: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [view, setView] = useState<ActivityView>("mine");
  const [selected, setSelected] = useState<ActivityId[]>(allActivities());
  const [more, setMore] = useState(false);
  const moreButton = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const storageKey = `gw2insight:activities:${activeId ?? "local"}`;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setView(params.get("activities") === "all" ? "all" : "mine");
    const local = window.localStorage.getItem(storageKey);
    if (local) {
      try {
        setSelected(normalizeActivities(JSON.parse(local), []));
      } catch {
        // Ignore a damaged local preference and use the account/default value.
      }
    }
    if (!entered || !activeId) return;
    let cancelled = false;
    void fetch("/api/activities")
      .then(async (response) => (response.ok ? response.json() : null))
      .then((body: { selected?: unknown } | null) => {
        if (cancelled || !body) return;
        const accountSelection = normalizeActivities(body.selected, []);
        setSelected(accountSelection);
        window.localStorage.setItem(storageKey, JSON.stringify(accountSelection));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [activeId, entered, storageKey]);

  function changeView(next: ActivityView) {
    const params = new URLSearchParams(window.location.search);
    if (next === "all") params.set("activities", "all");
    else params.delete("activities");
    setView(next);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }

  async function save(next: ActivityId[]) {
    const normalized = ACTIVITY_IDS.filter((activity) => next.includes(activity));
    setSelected(normalized);
    window.localStorage.setItem(storageKey, JSON.stringify(normalized));
    setError(null);
    if (!entered || !activeId) return;
    setPending(true);
    try {
      const response = await fetch("/api/activities", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ selected: normalized }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Could not save activities.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not save activities. Please retry.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="relative"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setMore(false);
      }}
      onKeyDown={(event) => {
        if ((open || more) && event.key === "Escape") {
          setMore(false);
          setOpen(false);
          event.currentTarget
            .querySelector<HTMLButtonElement>(
              today && !moreButton.current?.offsetWidth
                ? '[aria-label="Edit Activities"]'
                : "[aria-expanded]",
            )
            ?.focus();
        }
      }}
    >
      <div className="activity-switch flex rounded-full border border-line bg-ink p-1 text-xs">
        {(["mine", "all"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => changeView(value)}
            className={`rounded-full px-3 py-1.5 ${view === value ? "bg-canopy text-selection" : "text-fog"}`}
          >
            {value === "mine" ? "My Activities" : "All Activities"}
          </button>
        ))}
        {today && (
          <button
            className="ty-more"
            type="button"
            ref={moreButton}
            aria-expanded={more || open}
            aria-label="More"
            onClick={() => {
              setOpen(false);
              setMore(!open && !more);
            }}
          >
            •••
          </button>
        )}
        <div className={today ? "ty-options" : "contents"} data-open={more}>
          <button
            type="button"
            className="rounded-full px-3 py-1.5 text-brass"
            aria-label="Edit Activities"
            aria-expanded={open}
            onClick={() => {
              setMore(false);
              setOpen(!open);
              if (today)
                requestAnimationFrame(() =>
                  document.querySelector<HTMLInputElement>(".ty-editor input")?.focus(),
                );
            }}
          >
            Edit<span className="activity-suffix"> Activities</span>
          </button>
          {today && (
            <>
              <Link href="/lists" onClick={() => setMore(false)}>
                Review paused goals
              </Link>
              <a className="ty-shortcut" href="#goal-tools" onClick={() => setMore(false)}>
                Add to Hit List
              </a>
            </>
          )}
        </div>
      </div>
      {open ? (
        <div className="ty-editor absolute right-0 z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] app-frame panel-inset p-4 shadow-2xl">
          <p className="text-sm text-mute">
            These choices shape Wallets, Marketplace, Wishlist, and Hit List suggestions.
          </p>
          {selected.length === 0 ? (
            <p className="mt-3 rounded-md border border-brass/40 p-2 text-sm text-brass">
              No activity types are selected. Use All Activities to browse the full catalog.
            </p>
          ) : null}
          <div className="mt-3 grid gap-2">
            {ACTIVITY_GROUPS.map((group) => (
              <div key={group.id} className="rounded-lg border border-line p-2">
                <GroupCheckbox
                  label={group.label}
                  activities={group.activities}
                  selected={selected}
                  disabled={pending}
                  onChange={(checked) =>
                    void save(
                      checked
                        ? [...new Set([...selected, ...group.activities])]
                        : selected.filter(
                            (activity) => !group.activities.includes(activity as never),
                          ),
                    )
                  }
                />
                {group.activities.length > 1 ? (
                  <div className="grid grid-cols-2 gap-1 pl-4">
                    {group.activities.map((activity) => (
                      <label
                        key={activity}
                        className="flex min-h-11 items-center gap-2 px-2 text-sm text-fog"
                      >
                        <input
                          type="checkbox"
                          checked={selected.includes(activity)}
                          disabled={pending}
                          onChange={(event) =>
                            void save(
                              event.target.checked
                                ? [...selected, activity]
                                : selected.filter((value) => value !== activity),
                            )
                          }
                          className="h-5 w-5 accent-[var(--color-brass)]"
                        />
                        {activityLabel(activity)}
                      </label>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
          {error ? <p className="mt-2 text-sm text-bad">{error}</p> : null}
          <button
            type="button"
            className="mt-3 text-sm text-brass underline"
            onClick={(event) => {
              setOpen(false);
              event.currentTarget.parentElement?.parentElement
                ?.querySelector<HTMLButtonElement>(
                  today && !moreButton.current?.offsetWidth
                    ? '[aria-label="Edit Activities"]'
                    : "[aria-expanded]",
                )
                ?.focus();
            }}
          >
            Done
          </button>
        </div>
      ) : null}
    </div>
  );
}
