import { Suspense } from "react";
import Link from "next/link";
import { after } from "next/server";
import { CraftBatchCard } from "@/components/craft-batch";
import { DisciplineGoalFields } from "@/components/discipline-goal-fields";
import { CRAFTING_DISCIPLINES } from "@/lib/insight/catalog";
import { craftRequest } from "@/lib/insight/batch";
import { craftHref, craftHistory, issueBatch, readCraftPin } from "@/lib/insight/craft-goals";
import {
  disciplineGoalId,
  disciplineRecipe,
  findGoalRecipes,
  goalCatalogDue,
  goalRecipe,
  isDiscipline,
  refreshGoalCatalog,
} from "@/lib/insight/discipline-goals";
import { listInsightGoals } from "@/lib/insight/goals";
import { planForProfile } from "@/lib/insight/source";
import { readCharacterContext } from "@/lib/character-context";
import { getDb } from "@/lib/db";
import { getActiveProfile } from "@/lib/session";
import { profileFreshness } from "@/lib/view";

type Query = {
  discipline?: string;
  rating?: string;
  checkpoint?: string;
  item?: string;
  quantity?: string;
  mode?: string;
  character?: string;
  stations?: string;
  protect?: string;
  focus?: string;
};

export default async function DisciplinesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const showAll = query.stations === "all";
  const plannerOpen = (
    ["discipline", "rating", "checkpoint", "item", "quantity", "mode", "protect", "focus"] as const
  ).some((key) => typeof query[key] === "string" && query[key]);
  const active = await getActiveProfile();

  const db = getDb();
  if (goalCatalogDue(db))
    after(async () => {
      try {
        await refreshGoalCatalog(db);
      } catch (error) {
        console.warn(
          "Public recipe catalog refresh failed:",
          error instanceof Error ? error.message : "Unavailable.",
        );
      }
    });
  const context = active ? readCharacterContext(db, active.id) : null;
  const character =
    (typeof query.character === "string" ? query.character : context?.characterName) || "";

  const quantity = Number(query.quantity || 6);
  const item = disciplineGoalId(query.item);
  const freshness = active ? profileFreshness(db, active.id) : null;
  const combined = freshness?.rows.find((row) => row.resource === "characters")?.payload;
  const learned = learnedDisciplines(
    Array.isArray(combined) ? combined.find((c) => c?.name === character)?.crafting : null,
  );
  const trained =
    learned.find((row) => row.active === true && isDiscipline(row.name)) ??
    learned.find((row) => row.active === null && isDiscipline(row.name));
  const discipline =
    typeof query.discipline === "string" && isDiscipline(query.discipline)
      ? query.discipline
      : trained && isDiscipline(trained.name)
        ? trained.name
        : CRAFTING_DISCIPLINES[0];
  const targetRating = Number(
    query.rating ||
      (discipline !== "Jeweler" &&
      discipline !== "Scribe" &&
      learned.some(
        (row) => row.name === discipline && typeof row.rating === "number" && row.rating >= 400,
      )
        ? 500
        : 400),
  );
  const pins = active
    ? listInsightGoals(db, active.id)
        .filter((goal) => goal.pinned)
        .flatMap((goal) => {
          const pin = readCraftPin(goal);
          return pin && pin.request.actor === character ? [pin.request] : [];
        })
    : [];
  const request =
    !plannerOpen || item === null
      ? null
      : craftRequest({
          actor: character,
          discipline,
          target: targetRating,
          intent: item ? "item" : "level",
          checkpoint: query.checkpoint ? Number(query.checkpoint) : null,
          recipeId: item || null,
          focusRecipeId: query.focus ? Number(query.focus) : null,
          quantity: item ? quantity : 1,
          preference:
            query.mode === "fast" || query.mode === "xp"
              ? "fast"
              : query.mode === "gold"
                ? "gold"
                : "owned",
          protected:
            typeof query.protect === "string" && query.protect
              ? query.protect.split(",").map((pair) => pair.split(":").map(Number))
              : [],
        });
  const view = request && active ? await planForProfile(db, active.id, request) : null;
  const saved =
    view && request && active
      ? listInsightGoals(db, active.id).find((goal) => {
          const pin = readCraftPin(goal);
          return (
            pin?.generation === view.accountGeneration &&
            JSON.stringify(pin.request) === JSON.stringify(request)
          );
        })
      : null;
  const history = view && active ? craftHistory(db, active.id, saved?.id ?? "", view) : undefined;
  if (saved && view) issueBatch(db, saved.id, view);

  const ratings = Array.isArray(combined)
    ? combined.flatMap((c) =>
        typeof c?.name === "string"
          ? learnedDisciplines(c.crafting).flatMap((d) =>
              typeof d.rating === "number"
                ? [
                    {
                      character: c.name as string,
                      discipline: d.name,
                      rating: d.rating,
                      active: d.active,
                    },
                  ]
                : [],
            )
          : [],
      )
    : [];
  const currentRating =
    view?.input.rating ??
    ratings.find((r) => r.character === character && r.discipline === discipline)?.rating;
  if (view?.input.rating != null) {
    ratings.unshift({
      character,
      discipline,
      rating: view.input.rating,
      active: view.input.active,
    });
  }
  const selectedRecipe = item
    ? (view?.input.recipes.find(
        (recipe) => recipe.id === item && recipe.discipline === discipline,
      ) ?? disciplineRecipe(db, discipline, item))
    : null;

  return (
    <section className="mx-auto max-w-3xl">
      <h1 className="font-display text-4xl text-paper md:hidden">Disciplines</h1>
      <div className="mt-4">
        {view && active ? (
          <CraftBatchCard
            db={db}
            view={view}
            profileId={active.id}
            history={history}
            goalId={saved?.id}
            pin={!saved && (!item || !!selectedRecipe)}
          />
        ) : (
          <p className="text-sm text-mute">
            {!plannerOpen && character
              ? null
              : item === null
                ? "Choose a valid recipe in Goal."
                : character
                  ? "Check the target rating, checkpoint, and quantity."
                  : "Choose a profile and sync your characters to plan a batch."}
          </p>
        )}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <Link
          href={stationHref(query, false)}
          className={
            showAll
              ? "rounded-full border border-line px-3 py-1 text-fog"
              : "rounded-full bg-bronze-muted px-3 py-1 font-medium text-ink"
          }
          aria-current={showAll ? undefined : "page"}
        >
          Active
        </Link>
        <Link
          href={stationHref(query, true)}
          className={
            showAll
              ? "rounded-full bg-bronze-muted px-3 py-1 font-medium text-ink"
              : "rounded-full border border-line px-3 py-1 text-fog"
          }
          aria-current={showAll ? "page" : undefined}
        >
          All
        </Link>
      </div>
      <DisciplineList
        db={db}
        profileId={active?.id}
        view={view}
        character={character}
        pins={pins}
        rows={showAll ? learned : learned.filter((row) => row.active === true)}
      />
      <details className="mt-4" open={plannerOpen || undefined}>
        <summary className="w-fit cursor-pointer list-none rounded-full bg-bronze-muted px-4 py-2 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
          Track New Goal
        </summary>
        <form
          className="mt-3 grid grid-cols-1 gap-3 rounded-xl border border-line bg-panel p-4 text-sm [&_input]:min-w-0 [&_select]:min-w-0"
          action="/disciplines"
        >
          {showAll ? <input type="hidden" name="stations" value="all" /> : null}
          <DisciplineGoalFields
            key={JSON.stringify([active?.id, character, discipline, item, !!selectedRecipe])}
            character={character}
            characters={context?.roster.map((row) => row.name) ?? []}
            discipline={discipline}
            disciplines={CRAFTING_DISCIPLINES}
            showAll={showAll}
            item={selectedRecipe ? goalRecipe(selectedRecipe) : null}
            itemIntent={item !== 0}
            initial={findGoalRecipes(db, discipline, "", currentRating ?? 0)}
            ratings={ratings}
            knownRecipeIds={view ? [...view.input.known] : []}
          />
          <label className="grid gap-1">
            Target rating
            <input
              name="rating"
              type="number"
              min={1}
              max={500}
              defaultValue={String(targetRating)}
              className="rounded-md border border-line bg-ink px-3 py-2"
            />
          </label>
          <label className="grid gap-1">
            Next checkpoint (defaults to one rating gain)
            <input
              name="checkpoint"
              type="number"
              min={1}
              max={500}
              defaultValue={query.checkpoint ?? ""}
              className="rounded-md border border-line bg-ink px-3 py-2"
            />
          </label>
          <label className="grid gap-1">
            Quantity
            <input
              name="quantity"
              type="number"
              min={1}
              max={100}
              defaultValue={String(quantity)}
              className="rounded-md border border-line bg-ink px-3 py-2"
            />
          </label>
          <label className="grid gap-1">
            Rank batches by
            <select
              name="mode"
              defaultValue={request?.preference ?? "owned"}
              className="rounded-md border border-line bg-ink px-3 py-2"
            >
              <option value="owned">Use owned stock first</option>
              <option value="gold">Spend less gold</option>
              <option value="fast">Fewer actions to make progress</option>
            </select>
          </label>
          <label className="grid gap-1">
            Protected stock (optional)
            <input
              name="protect"
              defaultValue={query.protect ?? ""}
              placeholder="Item ID:quantity, e.g. 19739:10"
              className="rounded-md border border-line bg-ink px-3 py-2"
            />
          </label>
          <button className="w-fit rounded-md bg-brass px-3 py-2 text-ink" type="submit">
            Plan
          </button>
        </form>
      </details>
      {!active ? (
        <p className="mt-4 text-mute">
          <Link href="/settings" className="text-brass underline">
            Choose a profile
          </Link>{" "}
          to pin this.
        </p>
      ) : null}
    </section>
  );
}

function DisciplineList({
  db,
  profileId,
  view,
  rows,
  character,
  pins,
}: {
  db: ReturnType<typeof getDb>;
  profileId?: string;
  view: Awaited<ReturnType<typeof planForProfile>> | null;
  rows: LearnedDiscipline[];
  character: string;
  pins: Parameters<typeof craftHref>[0][];
}) {
  if (rows.length === 0)
    return (
      <p className="mt-4 text-sm text-mute">No matching disciplines found for this character.</p>
    );
  return (
    <ul className="mt-4 flex flex-col gap-2">
      {rows.map((row) => {
        const matching = pins.filter((pin) => pin.discipline === row.name);
        const selected = view?.input.request.discipline === row.name ? view : null;
        const target =
          typeof row.rating === "number" &&
          row.rating >= 400 &&
          !["Jeweler", "Scribe"].includes(row.name)
            ? 500
            : 400;
        const request =
          selected?.input.request ??
          matching[0] ??
          craftRequest({
            actor: character,
            discipline: row.name,
            intent: "level",
            target,
            quantity: 1,
            preference: "owned",
            protected: [],
          });
        return (
          <li key={row.name} className="rounded-xl border border-line px-4 py-3">
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                <span>
                  <span className="block font-display text-2xl">{row.name}</span>
                  <span className="block text-sm text-mute">
                    Rating {row.rating} · {row.label}
                  </span>
                </span>
                <span aria-hidden="true" className="text-xl text-brass group-open:rotate-90">
                  ›
                </span>
              </summary>
              <div className="mt-3 border-t border-line pt-3 text-sm">
                {row.active === false ? (
                  <p>Activate {row.name} at a crafting station to resume crafting.</p>
                ) : !row.active || !profileId ? (
                  <p>Sync your characters to check this discipline.</p>
                ) : request ? (
                  <Suspense fallback={<p>Checking materials…</p>}>
                    <DisciplinePreview
                      db={db}
                      profileId={profileId}
                      request={request}
                      selected={selected}
                    />
                  </Suspense>
                ) : (
                  <p>Batch planning is unavailable for this discipline.</p>
                )}
                {matching.map((pin) => (
                  <Link
                    key={craftHref(pin)}
                    className="mt-2 block text-sm text-selection underline"
                    href={craftHref(pin)}
                  >
                    {pin.intent === "level" ? "Tracking to " + pin.target : "View pinned recipe"}
                  </Link>
                ))}
                {row.active && isDiscipline(row.name) && (
                  <Link
                    className="mt-2 inline-block text-sm text-brass underline"
                    href={
                      "/disciplines?" + new URLSearchParams({ character, discipline: row.name })
                    }
                  >
                    Plan a goal for {row.name}
                  </Link>
                )}
              </div>
            </details>
          </li>
        );
      })}
    </ul>
  );
}

async function DisciplinePreview({
  db,
  profileId,
  request,
  selected,
}: {
  db: ReturnType<typeof getDb>;
  profileId: string;
  request: Parameters<typeof craftHref>[0];
  selected: Awaited<ReturnType<typeof planForProfile>> | null;
}) {
  const view = selected ?? (await planForProfile(db, profileId, request));
  const batch = view.plan.primary;
  const step = batch?.actions.find((action) => action.tag !== "Owned");
  const issue = batch ? batch.blocker : view.plan.blocked.find((b) => b.blocker)?.blocker;
  if (view.changed || view.coverage.some((c) => c.state === "stale"))
    return (
      <Link href="/settings" className="text-brass underline">
        Refresh crafting data to verify your next step
      </Link>
    );
  if (
    view.input.rating === null ||
    (request.intent === "level" && view.input.rating >= request.target)
  )
    return <p>{view.plan.message}</p>;
  const action = step ?? issue;
  return (
    <>
      <p className="text-xs font-semibold text-brass">
        Suggested Next
        {request.intent === "level" && view.plan.checkpoint
          ? " · Rating " + view.plan.checkpoint
          : ""}
      </p>
      {action ? (
        <>
          <p className="mt-1 text-paper">
            {step?.tag ?? "Needed"} {action.count} × {action.name}
          </p>
          <p className="text-mute">{action.detail}</p>
        </>
      ) : (
        <p>{batch?.fulfilled ? "Target quantity already in storage." : view.plan.message}</p>
      )}
    </>
  );
}

type LearnedDiscipline = {
  name: string;
  rating: number | string;
  active: boolean | null;
  label: string;
};

function learnedDisciplines(crafting: unknown): LearnedDiscipline[] {
  if (!Array.isArray(crafting)) return [];
  const rows: LearnedDiscipline[] = [];
  for (const entry of crafting) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as { discipline?: unknown; rating?: unknown; active?: unknown };
    if (typeof row.discipline !== "string") continue;
    const active = row.active === true ? true : row.active === false ? false : null;
    rows.push({
      name: row.discipline,
      rating: typeof row.rating === "number" ? row.rating : "Unknown",
      active,
      label: active === true ? "Active" : active === false ? "Not active" : "Active flag unknown",
    });
  }
  return rows;
}

function stationHref(query: Query, showAll: boolean) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === "stations" || typeof value !== "string" || !value) continue;
    params.set(key, value);
  }
  if (showAll) params.set("stations", "all");
  const suffix = params.size ? `?${params.toString()}` : "";
  return `/disciplines${suffix}`;
}
