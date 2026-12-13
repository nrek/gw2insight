import Link from "next/link";
import { ownedForProfile } from "@/lib/needs";
import { CollectionReference } from "@/components/collection-reference";
import { discoverCollections, nearCompleteAchievementIds } from "@/lib/collections";
import { getDb } from "@/lib/db";
import {
  fractalProgress,
  loadCollectionDefinitions,
  loadFractalScaleCount,
  loadFractalTiers,
  loadMountRoutes,
  unlockedMountIds,
} from "@/lib/progression";
import { progressionCatalogStates } from "@/lib/progression-catalog";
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

export default async function ProgressionPage() {
  const profile = await getActiveProfile();
  const db = getDb();
  const freshness = profile ? profileFreshness(db, profile.id) : null;
  const snapshots = new Map((freshness?.rows ?? []).map((row) => [row.resource, row]));
  const account = asRecord(snapshots.get("account")?.payload);
  const mountRoutes = loadMountRoutes(db);
  const fractalTiers = loadFractalTiers(db);
  const fractalScaleCount = loadFractalScaleCount(db);
  const collectionDefinitions = loadCollectionDefinitions(db);
  const collectionById = new Map(
    collectionDefinitions.map((definition) => [definition.id, definition]),
  );
  const catalogStates = progressionCatalogStates(db);
  const catalogRefreshedAt = catalogStates
    .map((state) => state.refreshedAt)
    .sort()
    .at(0);
  const fractal = fractalProgress(account?.fractal_level, fractalTiers);
  const mounts = unlockedMountIds(snapshots.get("mount_types")?.payload);
  const achievementSnapshot = snapshots.get("achievements");
  const achievementProgress = achievementSnapshot?.error ? null : achievementSnapshot?.payload;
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
  const raids = stringRows(snapshots.get("raid_events")?.payload);
  const dungeons = stringRows(snapshots.get("dungeon_paths")?.payload);
  const pvp = asRecord(snapshots.get("pvp_stats")?.payload);
  const wvwRank = typeof account?.wvw_rank === "number" ? account.wvw_rank : null;

  return (
    <section>
      <h1 className="mt-2 font-display text-4xl text-paper md:hidden">Progression</h1>
      <p className="mt-3 max-w-3xl text-fog">
        Live account evidence leads. Unknown or unsupported history stays explicit so a missing
        snapshot never becomes a false zero.
      </p>
      <p className="mt-2 text-xs text-mute">
        Public guidance is served from the local progression catalog
        {catalogRefreshedAt
          ? `, refreshed ${new Date(catalogRefreshedAt).toLocaleDateString("en-US")}`
          : ""}
        . Page views do not call ArenaNet or the Wiki.
      </p>

      <div className="mt-6 grid gap-4 @min-[60rem]/workspace:grid-cols-3">
        <Summary
          title="Mounts"
          value={snapshots.has("mount_types") ? `${mounts.size} unlocked` : "Unlocks unavailable"}
          action="Compare routes below"
          href="#mounts"
        />
        <Summary
          title="Collections"
          value={
            snapshots.has("achievements")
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

      <section id="mounts" className="mt-10 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs tracking-[0.15em] text-brass uppercase">Mount catalog</p>
            <h2 className="mt-1 font-display text-3xl text-paper">Permanent unlock routes</h2>
          </div>
          <p className="text-sm text-mute">
            {mounts.size} of {mountRoutes.length} verified unlocked
          </p>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2 @min-[64rem]/workspace:grid-cols-3">
          {mountRoutes.map((mount) => {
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
                className="group rounded-xl border border-line bg-panel p-4 open:border-brass/60"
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
                          : snapshots.has("mount_types")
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
                  <p className="text-xs font-semibold tracking-wide text-mute uppercase">Routes</p>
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

      <section id="collections" className="mt-10 scroll-mt-24">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs tracking-[0.15em] text-brass uppercase">Collections</p>
            <h2 className="mt-1 font-display text-3xl text-paper">Account collection progress</h2>
          </div>
          <p className="text-sm text-mute">
            {collectionDefinitions.length.toLocaleString("en-US")} cached definitions
          </p>
        </div>
        {collectionCards.length > 0 ? (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {collectionCards.map((collection) => (
              <article
                key={collection.facetId}
                className="rounded-xl border border-line bg-panel p-5"
              >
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
          <div className="mt-4 rounded-xl border border-line bg-panel p-5 text-sm text-mute">
            {snapshots.has("achievements")
              ? "No cached collection is within three recorded objectives."
              : "Sync achievement progress to compare this cached catalog with the account."}
          </div>
        )}
      </section>

      <section id="modes" className="mt-10 scroll-mt-24">
        <p className="text-xs tracking-[0.15em] text-brass uppercase">Mode progress</p>
        <h2 className="mt-1 font-display text-3xl text-paper">Current milestones</h2>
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
            href="#fractal-catalog"
          />
          <ModeCard
            title="Raid Wings & Raid Encounters (Strikes)"
            state={
              snapshots.has("raid_events")
                ? `${raids.length} supported events complete this period`
                : "Weekly event evidence unavailable"
            }
            next="Choose a remaining wing or encounter; challenge difficulty remains separate unless verified."
            href="/explore/raid-note"
          />
          <ModeCard
            title="Dungeons"
            state={
              snapshots.has("dungeon_paths")
                ? `${dungeons.length} current paths recorded`
                : "Current path evidence unavailable"
            }
            next="Choose an unfinished story or explorable path and confirm its entrance requirements."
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
        <div
          id="fractal-catalog"
          className="mt-4 scroll-mt-24 rounded-xl border border-line bg-panel p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-2xl text-paper">Fractal tier catalog</h3>
            <p className="text-sm text-mute">{fractalScaleCount} cached scales</p>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {fractalTiers.map((tier) => (
              <div key={tier.tier} className="rounded-lg border border-line/80 bg-ink/30 p-3">
                <p className="text-sm font-semibold text-paper">Tier {tier.tier}</p>
                <p className="mt-1 text-xs text-mute">
                  Personal levels {tier.minLevel}–{tier.maxLevel}
                </p>
              </div>
            ))}
          </div>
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
    <article className="rounded-xl border border-line bg-panel p-4">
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
  href: string;
}) {
  return (
    <article className="rounded-xl border border-line bg-panel p-5">
      <h3 className="font-display text-2xl text-paper">{title}</h3>
      <p className="mt-2 text-sm text-brass">{state}</p>
      <p className="mt-2 text-sm text-mute">{next}</p>
      <Link href={href} className="mt-3 inline-block text-sm text-brass underline">
        Track this milestone
      </Link>
    </article>
  );
}
