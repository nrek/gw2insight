"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import background from "../.assets/background.png";
import { BrandLogo } from "@/components/brand-logo";
import { ActivityControls } from "@/components/activity-controls";
import { CharacterPicker, type RosterChoice } from "@/components/character-picker";
import { ProfileMark, ProfileSelect } from "@/components/profile-select";
import { SyncBar } from "@/components/sync-bar";
import type { ProfilePublic } from "@/lib/profiles";

const NAV = [
  { href: "/", label: "Home", short: "Home", icon: "home" },
  { href: "/explore", label: "Explore", short: "Explore", icon: "explore" },
  { href: "/characters", label: "Characters", short: "Chars", icon: "people" },
  { href: "/workshop", label: "Workshop", short: "Work", icon: "bag" },
  { href: "/lists", label: "Hit List", short: "Hit List", icon: "list" },
  { href: "/wallets", label: "Wallets & Wishlist", short: "Wallets", icon: "bag" },
  { href: "/settings", label: "Settings", short: "Setup", icon: "gear" },
] as const;

const EXPLORE_CHILDREN = [
  { href: "/disciplines", label: "Disciplines" },
  { href: "/mastery", label: "Mastery" },
  { href: "/forge", label: "Forge" },
  { href: "/events", label: "Events" },
  { href: "/hall", label: "Hall of Monuments" },
] as const;

const WALLET_CHILDREN = [
  { href: "/wallets", label: "Wallets" },
  { href: "/marketplace", label: "Marketplace" },
  { href: "/wishlist", label: "Wishlist" },
] as const;

const MOBILE = [
  { href: "/", label: "Today", icon: "today" },
  { href: "/explore", label: "Explore", icon: "explore" },
  { href: "/lists", label: "Hit List", icon: "lists" },
  { href: "/workshop", label: "Workshop", icon: "search" },
  { href: "/wallets", label: "Wallets", icon: "profile" },
] as const;

function pageTitle(pathname: string) {
  if (pathname === "/") return "Home";
  if (pathname.startsWith("/explore")) return "Explore";
  if (pathname.startsWith("/characters/")) {
    const name = decodeURIComponent(pathname.slice("/characters/".length).split("/")[0] ?? "");
    return name || "Characters";
  }
  if (pathname.startsWith("/characters")) return "Characters";
  if (pathname.startsWith("/workshop") || pathname.startsWith("/inventory")) return "Workshop";
  if (pathname.startsWith("/lists") || pathname.startsWith("/goals")) return "Hit List";
  if (pathname.startsWith("/wallets")) return "Wallets";
  if (pathname.startsWith("/marketplace")) return "Marketplace";
  if (pathname.startsWith("/wishlist")) return "Wishlist";
  if (pathname.startsWith("/disciplines") || pathname.startsWith("/crafting")) return "Disciplines";
  if (pathname.startsWith("/mastery")) return "Mastery";
  if (pathname.startsWith("/forge")) return "Mystic Forge";
  if (pathname.startsWith("/events")) return "World Events";
  if (pathname.startsWith("/hall")) return "Hall of Monuments";
  if (pathname.startsWith("/settings")) return "Settings";
  return "GW2 Insight";
}

function mobileCurrent(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/lists") return pathname === "/lists" || pathname.startsWith("/goals");
  return pathname === href || pathname.startsWith(`${href}/`);
}

function MobileIcon({ icon }: { icon: (typeof MOBILE)[number]["icon"] }) {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    className: "h-5 w-5",
  };
  if (icon === "explore") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="7.5" />
        <path d="M12 8.5v7M8.5 12h7" />
      </svg>
    );
  }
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

function NavIcon({ icon }: { icon: (typeof NAV)[number]["icon"] }) {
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

function exploreToggleLabel(open: boolean) {
  const names = EXPLORE_CHILDREN.map((item) => item.label);
  const list = `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
  return `${open ? "Hide" : "Show"} ${list}`;
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 12 8" className={`h-3 w-3 ${open ? "rotate-180" : ""}`} aria-hidden>
      <path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function ExploreChildren({ pathname }: { pathname: string }) {
  return (
    <div className="mt-1 grid gap-1 pl-7">
      {EXPLORE_CHILDREN.map((item) => {
        const current = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            className={`rounded-md px-3 py-1.5 text-sm ${current ? "bg-canopy text-selection" : "text-fog hover:bg-canopy hover:text-paper"}`}
            aria-current={current ? "page" : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </div>
  );
}

export function AppShell({
  profiles,
  activeId,
  entered,
  hasApiKey,
  roster,
  characterName,
  children,
}: {
  profiles: ProfilePublic[];
  activeId: string | null;
  entered: boolean;
  hasApiKey: boolean;
  roster: RosterChoice[];
  characterName: string | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const refreshPage = useRef(router.refresh);
  refreshPage.current = router.refresh;
  // Current roster, readable from the sync effect without re-arming it.
  const rosterRef = useRef(roster);
  rosterRef.current = roster;
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [sync, setSync] = useState({ running: false, done: 0, total: 1 });
  const active = profiles.find((profile) => profile.id === activeId) ?? null;

  useEffect(() => {
    if (!entered || !hasApiKey) return;
    let cancelled = false;
    let timer = 0;
    let poll = 0;
    let syncing = false;
    let shellPainted = false;

    async function readProgress() {
      if (!syncing || cancelled) return;
      try {
        const response = await fetch("/api/sync");
        if (!response.ok || !syncing || cancelled) return;
        const body = (await response.json()) as {
          done?: number;
          total?: number;
          shellReady?: boolean;
        };
        if (!syncing || cancelled) return;
        setSync({
          running: true,
          done: typeof body.done === "number" ? body.done : 0,
          total: typeof body.total === "number" && body.total > 0 ? body.total : 1,
        });
        // First-screen snapshots (account/characters/vault) are committed
        // mid-sync — repaint once so the roster and Today appear without
        // waiting for the whole sync. Only needed while nothing is painted.
        if (body.shellReady === true && !shellPainted && rosterRef.current.length === 0) {
          shellPainted = true;
          refreshKeepingScroll(() => refreshPage.current());
        }
      } catch {
        // The bar keeps the last reading until this sync ends.
      }
    }

    async function tick() {
      if (cancelled || syncing || document.visibilityState === "hidden") return;
      syncing = true;
      shellPainted = false;
      setSync((current) => ({ ...current, running: true, done: 0 }));
      window.clearInterval(poll);
      poll = window.setInterval(() => void readProgress(), 400);
      try {
        await fetch("/api/sync", { method: "POST" });
        if (!cancelled) refreshKeepingScroll(() => refreshPage.current());
      } catch {
        // A missed tick retries on the next interval.
      } finally {
        syncing = false;
        window.clearInterval(poll);
        if (!cancelled) setSync({ running: false, done: 0, total: 1 });
      }
    }

    function arm() {
      timer = window.setTimeout(async () => {
        await tick();
        if (!cancelled) arm();
      }, 15_000);
    }

    function onVisibility() {
      if (document.visibilityState === "visible") void tick();
    }

    void tick();
    arm();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [entered, hasApiKey, activeId]);

  async function leaveProfile() {
    setPendingId("switch");
    try {
      await fetch("/api/profiles/release", { method: "POST" });
      router.refresh();
    } finally {
      setPendingId(null);
    }
  }

  if (!entered) {
    return (
      <>
        <SyncBar running={false} done={0} total={1} />
        <ProfileSelect profiles={profiles} />
      </>
    );
  }

  const profileButton = active ? (
    <button
      type="button"
      disabled={pendingId !== null}
      onClick={() => void leaveProfile()}
      className="flex items-center gap-3 rounded-full border border-line bg-ink py-1 pr-4 pl-1 text-sm text-paper disabled:opacity-60"
    >
      <ProfileMark name={active.name} className="h-9 w-9" />
      <span>{active.name.toUpperCase()}</span>
    </button>
  ) : null;

  return (
    <div className="min-h-dvh bg-ink pt-px text-paper md:flex">
      <SyncBar running={sync.running} done={sync.done} total={sync.total} />
      <aside className="hidden w-56 shrink-0 flex-col border-r border-line bg-sidebar px-3 py-6 md:flex">
        <Link href="/" prefetch={false} className="flex justify-center px-3">
          <BrandLogo className="h-44 w-auto" />
        </Link>
        <nav className="mt-8 flex flex-col gap-1">
          {NAV.map((item) => {
            const current = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            if (item.href === "/explore") {
              return (
                <div key={item.href}>
                  <div
                    className={`flex items-center rounded-md border-l-2 ${
                      current
                        ? "border-selection bg-canopy text-selection"
                        : "border-transparent text-fog"
                    }`}
                  >
                    <Link
                      href="/explore"
                      prefetch={false}
                      className="flex flex-1 items-center gap-3 px-3 py-2 text-sm hover:text-paper"
                      aria-current={current ? "page" : undefined}
                    >
                      <NavIcon icon="explore" />
                      Explore
                    </Link>
                    <button
                      type="button"
                      className="px-3 py-2"
                      aria-expanded={exploreOpen}
                      aria-label={exploreToggleLabel(exploreOpen)}
                      onClick={() => setExploreOpen((open) => !open)}
                    >
                      <Chevron open={exploreOpen} />
                    </button>
                  </div>
                  {exploreOpen ? <ExploreChildren pathname={pathname} /> : null}
                </div>
              );
            }
            if (item.href === "/wallets") {
              const walletCurrent = WALLET_CHILDREN.some(
                (child) => pathname === child.href || pathname.startsWith(`${child.href}/`),
              );
              return (
                <div key={item.href}>
                  <div
                    className={`flex items-center rounded-md border-l-2 ${walletCurrent ? "border-selection bg-canopy text-selection" : "border-transparent text-fog"}`}
                  >
                    <Link
                      href="/wallets"
                      prefetch={false}
                      className="flex flex-1 items-center gap-3 px-3 py-2 text-sm hover:text-paper"
                      aria-current={walletCurrent ? "page" : undefined}
                    >
                      <NavIcon icon="bag" />
                      Wallets & Wishlist
                    </Link>
                    <button
                      type="button"
                      className="px-3 py-2"
                      aria-expanded={walletOpen}
                      aria-label={`${walletOpen ? "Hide" : "Show"} Wallets, Marketplace, and Wishlist`}
                      onClick={() => setWalletOpen((value) => !value)}
                    >
                      <Chevron open={walletOpen} />
                    </button>
                  </div>
                  {walletOpen || walletCurrent ? (
                    <div className="mt-1 grid gap-1 pl-7">
                      {WALLET_CHILDREN.map((child) => (
                        <Link
                          key={child.href}
                          href={child.href}
                          prefetch={false}
                          className={`rounded-md px-3 py-1.5 text-sm ${pathname === child.href || pathname.startsWith(`${child.href}/`) ? "bg-canopy text-selection" : "text-fog hover:bg-canopy hover:text-paper"}`}
                        >
                          {child.label}
                        </Link>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            }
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
                <NavIcon icon={item.icon} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="relative isolate flex min-w-0 flex-1 flex-col">
        <div className="scene scene-fixed" aria-hidden>
          <img src={background.src} alt="" decoding="async" fetchPriority="low" />
          <div className="scene-scrim" />
        </div>
        <div className="relative flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 items-center justify-between px-4 md:hidden">
            <Link href="/" prefetch={false} className="flex w-[42%] min-w-0 shrink-0 items-center">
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
          <div className="relative z-0 md:hidden">
            <div className="flex items-center justify-between px-4 py-2 text-sm">
              <Link href="/explore" prefetch={false} className="text-paper">
                Explore
              </Link>
              <button
                type="button"
                className="px-2 py-1"
                aria-expanded={exploreOpen}
                aria-label={exploreToggleLabel(exploreOpen)}
                onClick={() => setExploreOpen((open) => !open)}
              >
                <Chevron open={exploreOpen} />
              </button>
            </div>
            {exploreOpen ? (
              <nav className="flex gap-2 overflow-x-auto px-4 pb-2 text-sm">
                {EXPLORE_CHILDREN.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={false}
                    className="shrink-0 rounded-full border border-line px-3 py-1"
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            ) : null}
          </div>
          <header className="hidden flex-wrap items-center justify-between gap-3 px-4 py-4 md:flex md:px-8 md:py-5">
            <h1 className="font-display text-4xl leading-tight">{pageTitle(pathname)}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <ActivityControls activeId={activeId} entered={entered} />
              <CharacterPicker roster={roster} characterName={characterName} />
              {profileButton}
            </div>
          </header>
          <main className="flex-1 px-4 pb-24 md:px-8 md:pb-10">{children}</main>
        </div>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-ink pb-[env(safe-area-inset-bottom)] md:hidden">
        <div className="flex">
          {MOBILE.map((item) => {
            const current = mobileCurrent(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                className={`flex flex-1 flex-col items-center gap-1 border-t-2 py-2 text-[11px] ${
                  current ? "border-selection text-selection" : "border-transparent text-fog"
                }`}
                aria-current={current ? "page" : undefined}
              >
                <MobileIcon icon={item.icon} />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
