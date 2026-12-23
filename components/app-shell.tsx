"use client";

import { TodaySync, RefreshAccount } from "./today-layout";
import { faBars } from "@fortawesome/free-solid-svg-icons";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useEffect, useRef, useState } from "react";
import { faCaretDown, faCaretUp } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { fieldEnabled, routeScene } from "@/lib/field";
import { FieldIcon, FieldArt } from "@/components/field-art";
import background from "../.assets/background.png";
import { BrandLogo } from "@/components/brand-logo";
import { ActivityControls } from "@/components/activity-controls";
import { SIM_PREFIX, SIM_CHARACTER } from "@/lib/constants";
import { CharacterPicker, type RosterChoice } from "@/components/character-picker";
import { preparationStep } from "@/lib/first-today";
import { scheduleVaultRefresh } from "@/lib/vault-refresh";
import { FirstTodayPreparation } from "@/components/first-today-preparation";
import { ProfileMark, ProfileSelect } from "@/components/profile-select";
import { SyncBar } from "@/components/sync-bar";
import type { ProfilePublic } from "@/lib/profiles";

type NavIconName = "home" | "explore" | "people" | "bag" | "list" | "gear";

type NavItem = {
  href: string;
  label: string;
  icon?: NavIconName;
};

type NavGroup = {
  id: "progression" | "world" | "workshop" | "wallets";
  label: string;
  icon: NavIconName;
  children: readonly NavItem[];
};

const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/", label: "Today", icon: "home" },
  { href: "/lists", label: "Hit List", icon: "list" },
  { href: "/characters", label: "Characters", icon: "people" },
];

const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: "progression",
    label: "Progression",
    icon: "explore",
    children: [
      { href: "/progression", label: "Overview" },
      { href: "/explore", label: "Explore Goals" },
      { href: "/mastery", label: "Masteries" },
      { href: "/hall", label: "Hall of Monuments" },
    ],
  },
  {
    id: "world",
    label: "World",
    icon: "explore",
    children: [
      { href: "/world", label: "Overview" },
      { href: "/events", label: "Events" },
    ],
  },
  {
    id: "workshop",
    label: "Workshop",
    icon: "bag",
    children: [
      { href: "/workshop", label: "Overview" },
      { href: "/inventory", label: "Bags, Bank & Materials" },
      { href: "/disciplines", label: "Disciplines" },
      { href: "/forge", label: "Mystic Forge" },
    ],
  },
  {
    id: "wallets",
    label: "Balances",
    icon: "bag",
    children: [
      { href: "/wallets", label: "Balances" },
      { href: "/marketplace", label: "Marketplace" },
      { href: "/wishlist", label: "Wishlist" },
    ],
  },
] as const;

const SETTINGS_NAV: NavItem = { href: "/settings", label: "Settings", icon: "gear" };

const MOBILE = [
  { href: "/", label: "Today", icon: "today" },
  { href: "/lists", label: "Hit List", icon: "lists" },
  { href: "/characters", label: "Characters", icon: "profile" },
  { href: "/workshop", label: "Workshop", icon: "search" },
] as const;

function FieldHeader({
  todayMenu,
  title,
  roster,
  characterName,
  profile,
  lastCheckedAt,
  controls,
  scene,
}: {
  todayMenu?: React.ReactNode;
  title: string;
  roster: RosterChoice[];
  characterName: string | null;
  profile: React.ReactNode;
  lastCheckedAt: string | null;
  controls: React.ReactNode;
  scene: ReturnType<typeof routeScene>;
}) {
  const [search, setSearch] = useState(false);
  const [now, setNow] = useState(0);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const timestamp = Date.parse(lastCheckedAt ?? "");
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (search) input.current?.focus();
  }, [search]);
  return (
    <header className="field-header">
      <div className="field-bar">
        {todayMenu}
        <h1>{todayMenu ? "Today in Tyria" : title}</h1>
        <button
          ref={toggle}
          type="button"
          aria-label={search ? "Close inventory search" : "Search inventory"}
          aria-controls="inventory-search"
          className="field-toggle"
          aria-expanded={search}
          onClick={() => setSearch(!search)}
        >
          {search ? (
            <span aria-hidden className="text-2xl">
              ×
            </span>
          ) : (
            <FieldIcon name="search" />
          )}
        </button>
        <form
          id="inventory-search"
          className="field-search"
          data-open={search}
          action={(process.env.NEXT_PUBLIC_BASE_PATH ?? "") + "/inventory"}
          role="search"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setSearch(false);
              toggle.current?.focus();
            }
          }}
        >
          <button aria-label="Search items">
            <FieldIcon name="search" />
          </button>
          <input
            ref={input}
            type="search"
            name="q"
            enterKeyHint="search"
            aria-label="Item search"
            placeholder="Search items…"
          />
        </form>
        <div className="field-character">
          <CharacterPicker detailed roster={roster} characterName={characterName} />
        </div>
        {profile}
      </div>
      <div className="field-tools">
        {scene && <FieldArt name={scene} slot="route" />}
        <div className="field-activities">{controls}</div>
        {todayMenu ? (
          <div className="ty-sync">
            {now > 0 && (
              <span className="ty-date">
                {new Date(now).toLocaleDateString("en-US", { dateStyle: "full" })}
              </span>
            )}
            <RefreshAccount compact />
            {Number.isFinite(timestamp) ? (
              <details>
                <summary>
                  <time dateTime={lastCheckedAt!}>
                    {now - timestamp > 900000 ? "Stale" : "Synced"} ·{" "}
                    {new Date(timestamp).toISOString().slice(11, 16)} UTC
                  </time>
                </summary>
                <p>
                  Last successful sync
                  <br />
                  {new Date(timestamp).toUTCString()}
                </p>
              </details>
            ) : (
              "No sync yet"
            )}
          </div>
        ) : (
          <span className="field-sync" data-stale={now - timestamp > 15 * 60000}>
            {Number.isFinite(timestamp) ? (
              <time dateTime={lastCheckedAt!}>
                {now - timestamp > 15 * 60000 ? "Stale · " : ""}Last sync{" "}
                {new Date(timestamp).toISOString().slice(0, 16).replace("T", " ")} UTC
              </time>
            ) : (
              "No sync yet"
            )}
          </span>
        )}
      </div>
    </header>
  );
}

function pageTitle(pathname: string) {
  if (pathname === "/" || pathname === "/app") return "Today";
  if (pathname.startsWith("/explore")) return "Explore Goals";
  if (pathname.startsWith("/progression")) return "Progression";
  if (pathname.startsWith("/world")) return "World";
  if (pathname.startsWith("/characters/")) {
    const name = decodeURIComponent(pathname.slice("/characters/".length).split("/")[0] ?? "");
    return name || "Characters";
  }
  if (pathname.startsWith("/characters")) return "Characters";
  if (pathname.startsWith("/workshop")) return "Workshop";
  if (pathname.startsWith("/inventory")) return "Bags, Bank & Materials";
  if (pathname.startsWith("/lists") || pathname.startsWith("/goals")) return "Hit List";
  if (pathname.startsWith("/wallets")) return "Balances";
  if (pathname.startsWith("/marketplace")) return "Marketplace";
  if (pathname.startsWith("/wishlist")) return "Wishlist";
  if (pathname.startsWith("/disciplines")) return "Disciplines";
  if (pathname.startsWith("/mastery")) return "Masteries";
  if (pathname.startsWith("/forge")) return "Mystic Forge";
  if (pathname.startsWith("/events")) return "World Events";
  if (pathname.startsWith("/hall")) return "Hall of Monuments";
  if (pathname.startsWith("/settings")) return "Settings";
  return "GW2 Insight";
}

function MobileIcon({ icon }: { icon: (typeof MOBILE)[number]["icon"] }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    className: "h-5 w-5",
  };
  if (icon === "today") {
    return (
      <svg {...common}>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M8 3.5V7M16 3.5V7M4 10h16" />
      </svg>
    );
  }
  if (icon === "lists") {
    return (
      <svg {...common}>
        <path d="M7 5.5h11a1 1 0 0 1 1 1V19l-3.2-1.8L12 19l-3.8-1.8L5 19V6.5a1 1 0 0 1 1-1z" />
      </svg>
    );
  }
  if (icon === "search") {
    return (
      <svg {...common}>
        <circle cx="11" cy="11" r="5.5" />
        <path d="M15.5 15.5 20 20" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="9" r="3" />
      <path d="M6.5 19.2c.8-2.6 2.8-4 5.5-4s4.7 1.4 5.5 4" />
    </svg>
  );
}

function NavIcon({ icon }: { icon: NavIconName }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    className: "h-4 w-4 shrink-0",
  };
  if (icon === "explore") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="7.5" />
        <path d="M12 8.5v7M8.5 12h7" />
      </svg>
    );
  }
  if (icon === "home") {
    return (
      <svg {...common}>
        <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z" />
      </svg>
    );
  }
  if (icon === "people") {
    return (
      <svg {...common}>
        <circle cx="9" cy="8" r="2.2" />
        <circle cx="16" cy="9" r="1.8" />
        <path d="M4.5 18.5c.6-2.4 2.4-3.7 4.5-3.7s3.9 1.3 4.5 3.7M14 14.8c1.4-.5 2.8-.4 4 .6 1 .8 1.5 1.9 1.7 3.1" />
      </svg>
    );
  }
  if (icon === "bag") {
    return (
      <svg {...common}>
        <path d="M7 8V7a5 5 0 0 1 10 0v1" />
        <path d="M5.5 8h13l-.8 11.2a1 1 0 0 1-1 .8H7.3a1 1 0 0 1-1-.8z" />
      </svg>
    );
  }
  if (icon === "list") {
    return (
      <svg {...common}>
        <path d="M8 7h11M8 12h11M8 17h11" />
        <path d="M4.5 7h.5M4.5 12h.5M4.5 17h.5" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18" />
    </svg>
  );
}

function refreshKeepingScroll(refresh: () => void) {
  const x = window.scrollX;
  const y = window.scrollY;
  let frame = 0;
  const restore = () => {
    frame = 0;
    if (window.scrollX !== x || window.scrollY !== y) window.scrollTo(x, y);
  };
  const schedule = () => {
    if (frame) return;
    frame = window.requestAnimationFrame(restore);
  };
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true });
  window.setTimeout(() => {
    observer.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
  }, 2000);
  refresh();
}

function NavigationCaret({ open }: { open: boolean }) {
  return <FontAwesomeIcon icon={open ? faCaretUp : faCaretDown} className="h-3 w-3" aria-hidden />;
}

function navCurrent(pathname: string, href: string) {
  if (href === "/") return pathname === "/" || pathname === "/app";
  if (href === "/lists") return pathname === "/lists" || pathname.startsWith("/goals/");
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavChildren({
  hash,
  children,
  pathname,
  onNavigate,
}: {
  hash: string;
  children: readonly NavItem[];
  pathname: string;
  onNavigate?: () => void;
}) {
  return (
    <div className="mt-1 grid gap-1 xl:pl-7">
      {children.map((item) => {
        const current =
          children.some((c) => c.href === pathname + hash) && hash
            ? item.href === pathname + hash
            : navCurrent(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            onClick={onNavigate}
            className={`flex min-h-11 items-center rounded-md px-3 py-1.5 text-sm xl:min-h-0 ${current ? "bg-canopy text-selection" : "text-fog hover:bg-canopy hover:text-paper"}`}
            aria-current={current ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}

export function AppShell(props: Parameters<typeof ProfileShell>[0]) {
  return (
    <ProfileShell
      key={JSON.stringify([props.activeId, props.entered, props.hasApiKey])}
      {...props}
    />
  );
}

function ProfileShell({
  profiles,
  activeId,
  entered,
  hasApiKey,
  roster,
  characterName,
  needsFirstToday = false,
  lastSuccess = null,
  lastCheckedAt = null,
  children,
}: {
  profiles: ProfilePublic[];
  activeId: string | null;
  entered: boolean;
  hasApiKey: boolean;
  roster: RosterChoice[];
  characterName: string | null;
  needsFirstToday?: boolean;
  lastSuccess?: string | null;
  lastCheckedAt?: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const today = fieldEnabled && (pathname === "/" || pathname === "/app");
  const manualSync = useRef<(() => Promise<void>) | null>(null);
  const currentCharacter = useRef(characterName);
  currentCharacter.current = characterName;
  const [syncNotice, setSyncNotice] = useState("");
  const refreshPage = useRef(router.refresh);
  refreshPage.current = router.refresh;
  // Current roster, readable from the sync effect without re-arming it.
  const rosterRef = useRef(roster);
  rosterRef.current = roster;
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Partial<Record<NavGroup["id"], boolean>>>({});
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const [hash, setHash] = useState("");
  useEffect(() => {
    const update = () => setHash(window.location.hash);
    const onLink = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("a[href*='#']"))
        window.setTimeout(update, 0);
    };
    document.addEventListener("click", onLink);
    update();
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    return () => {
      document.removeEventListener("click", onLink);
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
    };
  }, [pathname]);
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const opener = document.activeElement;
    const menu = drawer.current;
    if (menu && !menu.open) menu.showModal();
    const wide = window.matchMedia(fieldEnabled ? "(min-width:1100px)" : "(min-width:1280px)");
    const resize = () => {
      if (wide.matches) setMobileMenuOpen(false);
    };
    resize();
    wide.addEventListener("change", resize);
    return () => {
      wide.removeEventListener("change", resize);
      menu?.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [mobileMenuOpen, fieldEnabled]);
  useEffect(() => {
    if (!fieldEnabled) return;
    try {
      const prefs = JSON.parse(localStorage.getItem("gw2-nav-groups") ?? "{}") ?? {};
      const group = NAV_GROUPS.find((g) => g.children.some((c) => navCurrent(pathname, c.href)));
      setOpenGroups(group ? { ...prefs, [group.id]: true } : prefs);
    } catch {
      setOpenGroups({});
    }
  }, [pathname]);
  const [sync, setSync] = useState({
    running: false,
    done: 0,
    total: 1,
    shellReady: false,
    currentResource: null as string | null,
  });
  const [firstTodayError, setFirstTodayError] = useState<string | null>(null);
  // The core snapshot refresh must not cancel the in-flight full sync or dismiss the picker.
  const [firstRun, setFirstRun] = useState(needsFirstToday);
  const [finished, setFinished] = useState(false);
  const [choice, setChoice] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const preparing = firstRun || needsFirstToday;
  const scheduleTime = preparing ? null : lastCheckedAt;
  const [retryNonce, setRetryNonce] = useState(0);
  const simulated = activeId?.startsWith(SIM_PREFIX);
  const active =
    profiles.find(
      (profile) => profile.id === (simulated ? activeId?.slice(SIM_PREFIX.length) : activeId),
    ) ?? null;

  useEffect(() => {
    if (!entered || !hasApiKey) return;
    setFirstTodayError(null);
    setSync({
      running: false,
      done: 0,
      total: 1,
      shellReady: false,
      currentResource: null,
    });
    let cancelled = false;
    let poll = 0;
    let syncing = false;
    let shellPainted = false;
    const checkedAt = scheduleTime ? Date.parse(scheduleTime) : Number.NaN;

    async function readProgress() {
      if (!syncing || cancelled) return;
      try {
        const response = await fetch("/api/sync");
        if (!response.ok || !syncing || cancelled) return;
        const body = (await response.json()) as {
          done?: number;
          total?: number;
          shellReady?: boolean;
          currentResource?: string | null;
        };
        if (!syncing || cancelled) return;
        setSync({
          running: true,
          done: typeof body.done === "number" ? body.done : 0,
          total: typeof body.total === "number" && body.total > 0 ? body.total : 1,
          shellReady: body.shellReady === true,
          currentResource: typeof body.currentResource === "string" ? body.currentResource : null,
        });
        // First-screen snapshots (account/characters/vault) are committed
        // mid-sync — repaint once so the roster and Today appear without
        // waiting for the whole sync. Only needed while nothing is painted.
        if (
          body.shellReady === true &&
          !shellPainted &&
          (preparing || rosterRef.current.length === 0)
        ) {
          shellPainted = true;
          refreshPage.current();
        }
      } catch {
        // The bar keeps the last reading until this sync ends.
      }
    }

    async function tick() {
      if (cancelled || syncing || document.visibilityState === "hidden") return;
      const actor = currentCharacter.current;
      syncing = true;
      setSyncNotice("");
      shellPainted = false;
      setFirstTodayError(null);
      setSync((current) => ({
        ...current,
        running: true,
        done: 0,
        shellReady: false,
        currentResource: "account",
      }));
      window.clearInterval(poll);
      poll = window.setInterval(() => void readProgress(), 400);
      try {
        const response = await fetch("/api/sync", {
          method: "POST",
          signal: preparing ? AbortSignal.timeout(90000) : undefined,
          headers: activeId ? { "x-expected-profile": activeId } : undefined,
        });
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        if (cancelled || (!preparing && actor !== currentCharacter.current)) return;
        if (!response.ok) {
          if (!cancelled)
            setFirstTodayError(body?.error ?? "The account refresh could not finish.");
          return;
        }
        if (!cancelled) {
          setSync((current) => ({ ...current, currentResource: null, shellReady: true }));
          if (preparing) {
            startTransition(() => {
              refreshPage.current();
              setFinished(true);
            });
          } else {
            setSyncNotice("Account refresh finished.");
            refreshKeepingScroll(() => refreshPage.current());
          }
        }
      } catch {
        if (!cancelled && actor === currentCharacter.current)
          setFirstTodayError("The account refresh could not reach the server.");
      } finally {
        syncing = false;
        window.clearInterval(poll);
        if (!cancelled)
          setSync((current) => ({ ...current, running: false, currentResource: null }));
      }
    }

    manualSync.current = tick;
    const stop = scheduleVaultRefresh(checkedAt, () => refreshPage.current(), tick);
    return () => {
      cancelled = true;
      manualSync.current = null;
      stop();
      window.clearInterval(poll);
    };
  }, [entered, hasApiKey, activeId, preparing, scheduleTime, retryNonce]);

  const step = preparationStep(!needsFirstToday, roster.length, choice, finished);
  useEffect(() => {
    if (preparing && step === "ready") setFirstRun(false);
  }, [preparing, step]);

  async function selectCharacter(name: string) {
    if (saving || !activeId) return;
    setSaving(name);
    setSaveError(false);
    try {
      const res = await fetch("/api/character", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-expected-profile": activeId },
        body: JSON.stringify({ name }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error();
      startTransition(() => {
        router.refresh();
        setChoice(name);
        setSaving(null);
      });
    } catch {
      setSaveError(true);
      setSaving(null);
    }
  }

  const [exitFailed, setExitFailed] = useState(false);
  async function exitSimulation() {
    setExitFailed(false);
    setPendingId("exit");
    try {
      const result = await fetch("/api/character", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-expected-profile": activeId ?? "" },
        body: JSON.stringify({ exitSimulation: true }),
      });
      if (!result.ok) throw new Error();
      window.location.assign("/");
    } catch {
      setExitFailed(true);
      setPendingId(null);
    }
  }
  async function leaveProfile() {
    setPendingId("switch");
    try {
      await fetch("/api/profiles/release", { method: "POST" });
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  if (process.env.NODE_ENV === "development" && pathname === "/onboarding-preview") return children;
  if (!entered) {
    return (
      <>
        <SyncBar running={false} done={0} total={1} />
        <ProfileSelect profiles={profiles} />
      </>
    );
  }

  if (preparing && (pathname === "/" || pathname === "/app") && step !== "ready") {
    return (
      <FirstTodayPreparation
        step={saving ? "building" : step}
        roster={needsFirstToday ? [] : roster}
        selected={saving ?? choice}
        progress={sync}
        error={
          firstTodayError ||
          (finished && needsFirstToday ? "Your account data isn’t ready yet." : null)
        }
        saveError={saveError}
        onPick={selectCharacter}
        onContinue={() => setFirstRun(false)}
        onRetry={() => {
          setFinished(false);
          setRetryNonce((n) => n + 1);
        }}
      />
    );
  }
  const profileButton = active ? (
    <button
      type="button"
      aria-label={`Switch profile, current profile ${active.name}`}
      disabled={pendingId !== null}
      onClick={() => void leaveProfile()}
      className="flex items-center gap-3 rounded-full border border-line bg-ink py-1 pr-1 pl-1 sm:pr-4 text-sm text-paper disabled:opacity-60"
    >
      <ProfileMark name={active.name} className="h-9 w-9" />
      <span className="hidden max-w-36 truncate sm:block">{active.name.toUpperCase()}</span>
    </button>
  ) : null;
  const mobileMenuCurrent =
    !MOBILE.some((item) => navCurrent(pathname, item.href)) &&
    (NAV_GROUPS.some((group) => group.children.some((item) => navCurrent(pathname, item.href))) ||
      navCurrent(pathname, SETTINGS_NAV.href));

  return (
    <TodaySync.Provider
      value={{
        running: sync.running,
        available: hasApiKey && !simulated,
        error: firstTodayError,
        refresh: () => void manualSync.current?.(),
      }}
    >
      <div className="field-shell min-h-dvh bg-ink pt-px text-paper xl:flex">
        <SyncBar running={sync.running} done={sync.done} total={sync.total} />
        <aside className="hidden w-56 shrink-0 flex-col border-r border-line bg-sidebar px-3 py-6 xl:flex">
          <Link href="/" prefetch={false} className="flex justify-center px-3">
            <BrandLogo className="h-44 w-auto" />
          </Link>
          <nav className="mt-8 flex flex-col gap-1" aria-label="Primary navigation">
            {PRIMARY_NAV.map((item) => {
              const current = navCurrent(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  className={`flex items-center gap-3 rounded-md border-l-2 px-3 py-2 text-sm ${
                    current
                      ? "border-selection bg-canopy text-selection"
                      : "border-transparent text-fog hover:bg-canopy hover:text-paper"
                  }`}
                  aria-current={current ? "page" : undefined}
                >
                  {fieldEnabled ? (
                    <FieldIcon
                      name={
                        item.href === "/"
                          ? "today"
                          : item.href === "/lists"
                            ? "hit-list"
                            : "characters"
                      }
                    />
                  ) : (
                    <NavIcon icon={item.icon ?? "home"} />
                  )}
                  {item.label}
                </Link>
              );
            })}
            {NAV_GROUPS.map((group) => {
              const current = group.children.some((item) => navCurrent(pathname, item.href));
              const open = openGroups[group.id] ?? current;
              return (
                <div key={group.id}>
                  <button
                    type="button"
                    className={`flex w-full items-center gap-3 rounded-md border-l-2 px-3 py-2 text-left text-sm ${current ? "border-selection bg-canopy text-selection" : "border-transparent text-fog hover:bg-canopy hover:text-paper"}`}
                    aria-expanded={open}
                    aria-controls={`desktop-nav-${group.id}`}
                    onClick={() => {
                      const next = { ...openGroups, [group.id]: !open };
                      setOpenGroups(next);
                      if (fieldEnabled) {
                        try {
                          localStorage.setItem("gw2-nav-groups", JSON.stringify(next));
                        } catch {
                          /* Session-only navigation */
                        }
                      }
                    }}
                  >
                    {fieldEnabled ? <FieldIcon name={group.id} /> : <NavIcon icon={group.icon} />}
                    <span className="flex-1">{group.label}</span>
                    <NavigationCaret open={open} />
                  </button>
                  {open ? (
                    <div id={`desktop-nav-${group.id}`}>
                      <NavChildren hash={hash} children={group.children} pathname={pathname} />
                    </div>
                  ) : null}
                </div>
              );
            })}
            <Link
              href={SETTINGS_NAV.href}
              prefetch={false}
              className={`flex items-center gap-3 rounded-md border-l-2 px-3 py-2 text-sm ${navCurrent(pathname, SETTINGS_NAV.href) ? "border-selection bg-canopy text-selection" : "border-transparent text-fog hover:bg-canopy hover:text-paper"}`}
              aria-current={navCurrent(pathname, SETTINGS_NAV.href) ? "page" : undefined}
            >
              {fieldEnabled ? <FieldIcon name="settings" /> : <NavIcon icon="gear" />}
              Settings
            </Link>
          </nav>
        </aside>

        <div className="relative isolate flex min-w-0 flex-1 flex-col">
          {!fieldEnabled && (
            <div className="scene scene-fixed" aria-hidden>
              <img src={background.src} alt="" decoding="async" fetchPriority="low" />
              <div className="scene-scrim" />
            </div>
          )}
          <div
            data-today={today || undefined}
            className="relative mx-auto flex w-full min-w-0 flex-1 flex-col"
            style={{
              maxWidth:
                !fieldEnabled &&
                (pathname === "/marketplace" || pathname === "/events" || pathname === "/inventory")
                  ? "114rem"
                  : "94rem",
            }}
          >
            {fieldEnabled ? (
              <FieldHeader
                todayMenu={
                  today ? (
                    <button
                      type="button"
                      className="ty-menu"
                      aria-label="Open navigation"
                      aria-expanded={mobileMenuOpen}
                      aria-controls="mobile-navigation-menu"
                      onClick={() => setMobileMenuOpen(true)}
                    >
                      <FontAwesomeIcon icon={faBars} />
                    </button>
                  ) : null
                }
                key={activeId}
                title={pageTitle(pathname)}
                scene={needsFirstToday ? undefined : routeScene(pathname, hash)}
                roster={roster}
                characterName={characterName}
                lastCheckedAt={lastSuccess}
                profile={profileButton}
                controls={<ActivityControls today={today} activeId={activeId} entered={entered} />}
              />
            ) : (
              <>
                <header className="flex min-h-16 items-center justify-between px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2 md:hidden">
                  <Link
                    href="/"
                    prefetch={false}
                    className="flex w-[42%] min-w-0 shrink-0 items-center"
                  >
                    <BrandLogo className="h-auto max-h-14 w-full object-contain object-left" />
                  </Link>
                  <div className="flex min-w-0 items-center gap-2 [&>button]:shrink-0">
                    <CharacterPicker roster={roster} characterName={characterName} />
                    {profileButton}
                  </div>
                </header>
                <div className="relative z-20 px-4 pb-2 md:hidden">
                  <ActivityControls activeId={activeId} entered={entered} />
                </div>
                <header className="hidden flex-wrap items-center justify-between gap-3 px-4 py-4 md:flex xl:px-8 xl:py-5">
                  <h1 className="font-display text-4xl leading-tight">{pageTitle(pathname)}</h1>
                  <div className="flex flex-wrap items-center gap-2">
                    <ActivityControls activeId={activeId} entered={entered} />
                    <CharacterPicker roster={roster} characterName={characterName} />
                    {profileButton}
                  </div>
                </header>
              </>
            )}
            <main className="@container/workspace isolate flex-1 px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] xl:px-8 xl:pb-10">
              {simulated && (
                <div
                  role="status"
                  className="app-panel mb-4 flex flex-wrap items-center justify-between gap-3 border border-brass p-4 text-sm"
                >
                  <div>
                    <strong className="text-brass">{SIM_CHARACTER}</strong>
                    <p className="text-fog">
                      Level 80 Guardian · 12,452 hours · All 9 disciplines active
                    </p>
                    <p className="text-mute">Sample progress and inventory. Live sync is paused.</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <Link
                      className="text-brass underline"
                      href={"/characters/" + encodeURIComponent(SIM_CHARACTER)}
                    >
                      Inspect gear
                    </Link>
                    <button
                      type="button"
                      disabled={pendingId === "exit"}
                      className="app-action"
                      onClick={() => void exitSimulation()}
                    >
                      Exit simulation
                    </button>
                    {exitFailed && <span role="alert">Couldn’t exit. Try again.</span>}
                  </div>
                </div>
              )}
              {today && (
                <div role="status" className={firstTodayError ? "ty-error" : "sr-only"}>
                  {sync.running ? "Refreshing account data…" : firstTodayError || syncNotice}
                  {firstTodayError && <RefreshAccount />}
                </div>
              )}
              {children}
            </main>
          </div>
        </div>

        {mobileMenuOpen ? (
          <dialog
            ref={drawer}
            aria-label="Navigation"
            onClose={(e) => {
              if (!e.currentTarget.open) setMobileMenuOpen(false);
            }}
            onCancel={() => setMobileMenuOpen(false)}
            onClick={(e) => {
              if (e.target !== e.currentTarget) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (
                e.clientX < rect.left ||
                e.clientX > rect.right ||
                e.clientY < rect.top ||
                e.clientY > rect.bottom
              )
                setMobileMenuOpen(false);
            }}
            id="mobile-navigation-menu"
            className="fixed top-auto text-paper m-auto w-[calc(100%-1.5rem)] inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 max-h-[min(80dvh,calc(100dvh-6rem-env(safe-area-inset-bottom)))] overflow-y-auto overscroll-contain rounded-xl border border-line bg-panel px-4 pb-4 shadow-2xl xl:hidden"
          >
            <div className="sticky top-0 z-10 mb-3 flex items-center justify-between border-b border-line bg-panel">
              <span className="font-display text-2xl">Menu</span>
              <button
                className="min-h-11 px-3"
                type="button"
                onClick={() => setMobileMenuOpen(false)}
              >
                Close
              </button>
            </div>
            {NAV_GROUPS.map((group) => (
              <section key={group.id} className="mb-4 last:mb-0">
                <h2 className="px-2 text-xs font-semibold tracking-[0.16em] text-brass uppercase">
                  {group.label}
                </h2>
                <NavChildren
                  hash={hash}
                  children={group.children}
                  pathname={pathname}
                  onNavigate={() => setMobileMenuOpen(false)}
                />
              </section>
            ))}
            <Link
              href="/settings"
              prefetch={false}
              onClick={() => setMobileMenuOpen(false)}
              className={`mt-2 flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm ${navCurrent(pathname, "/settings") ? "bg-canopy text-selection" : "text-paper"}`}
            >
              <NavIcon icon="gear" />
              Settings
            </Link>
          </dialog>
        ) : null}

        <nav
          className="fixed inset-x-0 bottom-0 z-50 border-t border-line bg-ink pb-[env(safe-area-inset-bottom)] xl:hidden"
          aria-label="Mobile navigation"
        >
          <div className="flex">
            {MOBILE.map((item) => {
              const current = navCurrent(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex flex-1 flex-col items-center gap-1 border-t-2 py-2 text-[11px] ${
                    current ? "border-selection text-selection" : "border-transparent text-fog"
                  }`}
                  aria-current={current ? "page" : undefined}
                >
                  {fieldEnabled ? (
                    <FieldIcon
                      name={
                        item.icon === "profile"
                          ? "characters"
                          : item.icon === "lists"
                            ? "hit-list"
                            : item.icon === "search"
                              ? "workshop"
                              : "today"
                      }
                    />
                  ) : (
                    <MobileIcon icon={item.icon} />
                  )}
                  {item.label}
                </Link>
              );
            })}
            <button
              type="button"
              className={`flex flex-1 flex-col items-center gap-1 border-t-2 py-2 text-[11px] ${mobileMenuOpen || mobileMenuCurrent ? "border-selection text-selection" : "border-transparent text-fog"}`}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-navigation-menu"
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                className="h-5 w-5"
                aria-hidden
              >
                <path d="M5 7h14M5 12h14M5 17h14" />
              </svg>
              Menu
            </button>
          </div>
        </nav>
      </div>
    </TodaySync.Provider>
  );
}
