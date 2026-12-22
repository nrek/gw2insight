import { MobilePageTitle } from "@/components/page-title";
import { StepGuide } from "@/components/step-guide";
import Link from "next/link";
import { ownedForProfile } from "@/lib/needs";
import { CollectionReference } from "@/components/collection-reference";
import {
  parseAchievementProgress,
  discoverCollections,
  nearCompleteAchievementIds,
} from "@/lib/collections";
import { getDb } from "@/lib/db";
import {
  fractalProgress,
  loadCollectionDefinitions,
  loadFractalTiers,
  loadMountRoutes,
  unlockedMountIds,
} from "@/lib/progression";
import { getActiveProfile } from "@/lib/session";
import { profileFreshness } from "@/lib/view";

function asRecord(value: unknown) {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function stringRows(value: unknown) {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

export default async function ProgressionPage({
  searchParams,
}: {
  searchParams: Promise<{ completed?: string }>;
}) {
  const showCompleted = (await searchParams).completed === "1";
  const profile = await getActiveProfile();
  const db = getDb();
  const freshness = profile ? profileFreshness(db, profile.id) : null;
  const snapshots = new Map((freshness?.rows ?? []).map((row) => [row.resource, row]));
  const account = asRecord(snapshots.get("account")?.payload);
  const mountRoutes = loadMountRoutes(db);
  const fractalTiers = loadFractalTiers(db);
  const collectionDefinitions = loadCollectionDefinitions(db);
  const collectionById = new Map(
    collectionDefinitions.map((definition) => [definition.id, definition]),
  );
  const fractal = fractalProgress(account?.fractal_level, fractalTiers);
  const mountSnapshot = snapshots.get("mount_types");
  const mountsSynced = !mountSnapshot?.error && Array.isArray(mountSnapshot?.payload);
  const mounts = unlockedMountIds(mountsSynced ? mountSnapshot?.payload : undefined);
  const achievementSnapshot = snapshots.get("achievements");
  const achievementProgress = achievementSnapshot?.error ? null : achievementSnapshot?.payload;
  const credited = new Set(
    parseAchievementProgress(achievementProgress)
      ?.filter((row) => row.done)
      .map((row) => row.id),
  );
  const nearCollections = nearCompleteAchievementIds(achievementProgress).filter((id) =>
    collectionById.has(id),
  );
  const holdings = profile ? ownedForProfile(db, profile.id) : null;
  const collectionCards = discoverCollections({
    progress: achievementProgress,
    definitions: collectionDefinitions,
    itemNames: new Map(
      collectionDefinitions.flatMap((definition) =>
        definition.bits.flatMap((bit) =>
          bit.id !== null && bit.name ? ([[bit.id, bit.name]] as const) : [],
        ),
      ),
    ),
    owned: holdings?.counts ?? new Map(),
    inventory: holdings?.inventory ?? "missing",
  });
  const masteryPayload = snapshots.get("account_masteries")?.payload;
  const masteries = Array.isArray(masteryPayload) ? masteryPayload : null;
  const raidSnapshot = snapshots.get("raid_events");
  const raids = raidSnapshot?.error ? null : raidSnapshot?.payload;
  const dungeonSnapshot = snapshots.get("dungeon_paths");
  const dungeons = dungeonSnapshot?.error ? null : dungeonSnapshot?.payload;
  const pvp = asRecord(snapshots.get("pvp_stats")?.payload);
  const wvwRank = typeof account?.wvw_rank === "number" ? account.wvw_rank : null;

  return (
    <section>
      <MobilePageTitle className="mt-2">Progression</MobilePageTitle>
      <div className="grid gap-4 @min-[60rem]/workspace:grid-cols-3">
        <Summary
          title="Mounts"
          value={mountsSynced ? `${mounts.size} unlocked` : "Unlocks unavailable"}
          action="Compare routes below"
          href="#mounts"
        />
        <Summary
          title="Collections"
          value={
            Array.isArray(achievementProgress)
              ? `${nearCollections.length} nearly complete`
              : "Progress unavailable"
          }
          action="Browse collection goals"
          href="#collections"
        />
        <Summary
          title="Masteries"
          value={masteries ? `${masteries.length} trained entries` : "Training unavailable"}
          action="Find the next point"
          href="/mastery"
        />
      </div>

      <section id="mounts" className="mt-6 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="mt-1 font-display text-3xl text-paper">Mounts</h2>
          </div>
          <p className="text-sm text-mute">
            {mountsSynced
              ? `${mounts.size} of ${mountRoutes.length} unlocked`
              : "Unlocks unavailable"}
          </p>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2 @min-[64rem]/workspace:grid-cols-3">
          {mounts.size > 0 && (
            <a
              className="text-sm text-brass underline"
              href={showCompleted ? "/progression#mounts" : "/progression?completed=1#mounts"}
            >
              {showCompleted ? "Hide unlocked mounts" : "Show unlocked mounts"}
            </a>
          )}
          {mountRoutes
            .filter((m) => showCompleted || !mounts.has(m.id))
            .map((mount) => {
              const unlocked = mounts.has(mount.id);
              const routeCollections = (mount.collectionIds ?? []).flatMap((id) => {
                const collection = collectionById.get(id);
                return collection
                  ? [
                      {
                        id: collection.id,
                        name: collection.name,
                        icon: collection.icon,
                        description: collection.description,
                        requirement: collection.requirement,
                        sourceUrl: collection.sourceUrl,
                        objectiveCount: collection.bits.length,
                      },
                    ]
                  : [];
              });
              return (
                <details
                  id={`mount-${mount.id}`}
                  key={mount.id}
                  className="group app-frame p-4 open:border-brass/60"
                >
                  <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                    <div className="flex items-start gap-3">
                      {mount.icon ? (
                        <img
                          src={mount.icon}
                          alt=""
                          width={56}
                          height={56}
                          className="h-14 w-14 rounded-lg border border-line object-cover"
                        />
                      ) : (
                        <span
                          aria-hidden
                          className="grid h-14 w-14 shrink-0 place-items-center rounded-lg border border-line text-xl text-brass"
                        >
                          ◆
                        </span>
                      )}
                      <div className="min-w-0">
                        <p
                          className={`text-xs tracking-wide uppercase ${unlocked ? "text-good" : "text-brass"}`}
                        >
                          {unlocked
                            ? "Unlocked"
                            : mountsSynced
                              ? "Available route"
                              : "Unlock unknown"}
                        </p>
                        <h3 className="mt-1 font-display text-2xl text-paper">{mount.name}</h3>
                        <p className="mt-1 text-sm text-mute">{mount.use}</p>
                      </div>
                    </div>
                  </summary>
                  {!unlocked ? (
                    <div className="mt-4 grid gap-3 text-sm">
                      {profile && (
                        <StepGuide
                          scope={JSON.stringify([profile.id, "mount", mount.id])}
                          steps={[
                            {
                              id: "gate",
                              title:
                                mount.id === "griffon"
                                  ? "Complete the Path of Fire story."
                                  : mount.firstStep,
                              url: mount.sourceUrl,
                            },
                            ...(mount.id === "roller_beetle"
                              ? mount.branches.map((name) => ({
                                  id: name,
                                  title: "Complete " + name,
                                  url: mount.sourceUrl,
                                }))
                              : []),
                            ...(mount.id === "griffon"
                              ? routeCollections
                                  .filter((c) => !credited.has(c.id))
                                  .map((c) => ({
                                    id: String(c.id),
                                    title: "Complete " + c.name,
                                    url: c.sourceUrl,
                                  }))
                              : []),
                            {
                              id: "unlock",
                              title:
                                "Finish the " + mount.name + " unlock and check your Mounts panel.",
                              url: mount.sourceUrl,
                            },
                          ]}
                          finish="Unlock reported. Sync to verify the mount on your account."
                        />
                      )}
                      <div className="rounded-lg border border-line p-3">
                        <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-brass uppercase">
                          1 · Unlock gate
                        </p>
                        <p className="mt-1 text-paper">
                          {routeCollections.length > 0
                            ? "Complete the Path of Fire story so the Griffon collection route can begin. Story completion is not exposed by the account API; verify this gate in game."
                            : mount.firstStep}
                        </p>
                      </div>
                      {routeCollections.length > 0 ? (
                        <div className="rounded-lg border border-line p-3">
                          <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-brass uppercase">
                            2 · Collection stage
                          </p>
                          <div className="mt-1 text-paper">
                            Complete all six regional{" "}
                            <CollectionReference
                              label="Open Skies collections"
                              collections={routeCollections}
                            />
                            . Open one to see its objective-level requirements and track it.
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="mt-4 border-t border-line pt-3">
                    <p className="text-xs font-semibold tracking-wide text-mute uppercase">
                      Routes
                    </p>
                    <ul className="mt-2 grid gap-1 text-sm text-paper">
                      {mount.branches.map((branch) => (
                        <li key={branch}>• {branch}</li>
                      ))}
                    </ul>
                    <a
                      href={mount.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-block text-sm text-brass underline"
                    >
                      Open verified route details
                    </a>
                  </div>
                </details>
              );
            })}
        </div>
      </section>

      <section id="collections" className="mt-6 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="mt-1 font-display text-3xl text-paper">Collections</h2>
          </div>
        </div>
        {collectionCards.length > 0 ? (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {collectionCards.map((collection) => (
              <article key={collection.facetId} className="app-panel panel-inset p-5">
                <div className="flex items-start gap-3">
                  {collectionById.get(Number(collection.facetId.slice("collection-".length)))
                    ?.icon ? (
                    <img
                      src={
                        collectionById.get(Number(collection.facetId.slice("collection-".length)))!
                          .icon!
                      }
                      alt=""
                      width={48}
                      height={48}
                      className="h-12 w-12 rounded-lg border border-line"
                    />
                  ) : null}
                  <div>
                    <p className="text-xs tracking-wide text-good uppercase">Nearly complete</p>
                    <h3 className="mt-1 font-display text-2xl text-paper">{collection.name}</h3>
                    <p className="mt-2 text-sm text-mute">{collection.remains}</p>
                    {collection.steps[0] ? (
                      <div className="mt-3 rounded-lg border border-line p-3">
                        <p className="text-[0.68rem] font-semibold tracking-[0.12em] text-brass uppercase">
                          {collection.steps[0].group}
                        </p>
                        <p className="mt-1 text-sm font-semibold text-paper">
                          {collection.steps[0].title}
                        </p>
                        <p className="mt-1 text-xs text-mute">{collection.steps[0].detail}</p>
                      </div>
                    ) : null}
                    <Link
                      href={`/explore/${encodeURIComponent(collection.facetId)}`}
                      className="mt-3 inline-block text-sm text-brass underline"
                    >
                      Open collection route
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="mt-4 app-frame panel-inset p-5 text-sm text-mute">
            {Array.isArray(achievementProgress)
              ? "No cached collection is within three recorded objectives."
              : "Sync achievements to see collection progress."}
          </div>
        )}
      </section>

      <section id="modes" className="mt-6 scroll-mt-24">
        <h2 className="mt-1 font-display text-3xl text-paper">Mode milestones</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <ModeCard
            title="Fractals"
            state={
              fractal
                ? `Personal level ${fractal.level} · ${fractal.tierLabel}`
                : "Personal level unavailable"
            }
            next={
              fractal?.nextLevel
                ? `Complete a qualifying scale to work toward level ${fractal.nextLevel}.`
                : fractal
                  ? "At the personal level cap."
                  : "Sync the account snapshot to calculate a qualifying next scale."
            }
          />
          <ModeCard
            title="Raid Wings & Raid Encounters (Strikes)"
            state={
              Array.isArray(raids)
                ? `${stringRows(raids).length} supported events complete this period`
                : "Weekly event evidence unavailable"
            }
            next="Choose a remaining wing or encounter."
            href="/explore/raid-note"
          />
          <ModeCard
            title="Dungeons"
            state={
              Array.isArray(dungeons)
                ? `${stringRows(dungeons).length} current paths recorded`
                : "Current path evidence unavailable"
            }
            next="Check entry requirements for an unfinished path."
            href="/explore/dungeon-note"
          />
          <ModeCard
            title="Structured PvP"
            state={
              typeof pvp?.pvp_rank === "number"
                ? `Lifetime rank ${pvp.pvp_rank}`
                : "Rank unavailable"
            }
            next="Track a rank or current-season objective; lifetime stats do not prove seasonal rating."
            href="/explore/pvp-note"
          />
          <ModeCard
            title="World vs. World"
            state={wvwRank !== null ? `Account rank ${wvwRank}` : "Account rank unavailable"}
            next="Choose a rank, ability, or player-confirmed reward-track checkpoint."
            href="/explore/wvw-note"
          />
          <ModeCard
            title="Hall of Monuments"
            state="Permanent account progress"
            next="Review verified Hall categories and the next missing focus item."
            href="/hall"
          />
        </div>
      </section>
    </section>
  );
}

function Summary({
  title,
  value,
  action,
  href,
}: {
  title: string;
  value: string;
  action: string;
  href: string;
}) {
  return (
    <article className="app-panel panel-inset p-4">
      <p className="text-sm text-mute">{title}</p>
      <p className="mt-1 text-xl text-paper">{value}</p>
      <Link href={href} className="mt-3 inline-block text-sm text-brass underline">
        {action}
      </Link>
    </article>
  );
}

function ModeCard({
  title,
  state,
  next,
  href,
}: {
  title: string;
  state: string;
  next: string;
  href?: string;
}) {
  return (
    <article className="app-panel panel-inset p-5">
      <h3 className="font-display text-2xl text-paper">{title}</h3>
      <p className="mt-2 text-sm text-brass">{state}</p>
      <p className="mt-2 text-sm text-mute">{next}</p>
      {href && (
        <Link href={href} className="mt-3 inline-block text-sm text-brass underline">
          Track this milestone
        </Link>
      )}
    </article>
  );
}
