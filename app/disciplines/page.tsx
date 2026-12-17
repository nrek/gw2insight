import { Suspense } from "react";
import Link from "next/link";
import { after } from "next/server";
import { craftHitListHref, type SavedTarget } from "@/lib/hit-list-href";
import { StationRecipes } from "@/components/recipe-bill";
import { hitListHref } from "@/lib/hit-list-href";
import { CraftBatchCard } from "@/components/craft-batch";
import { DisciplineGoalFields } from "@/components/discipline-goal-fields";
import { CRAFTING_DISCIPLINES } from "@/lib/insight/catalog";
import { craftRequest } from "@/lib/insight/batch";
import { craftHistory, issueBatch, readCraftPin } from "@/lib/insight/craft-goals";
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
import { readCraftSource, craftGeneration, planForProfile } from "@/lib/insight/source";
import { readCharacterContext } from "@/lib/character-context";
import { getDb } from "@/lib/db";
import { getActiveProfile } from "@/lib/session";
import { profileFreshness } from "@/lib/view";

type Query = {
  tab?: string;
  q?: string;
  category?: string;
  recipes?: string;
  page?: string;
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
  const showAll = true;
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
  const tabs = learned
    .filter((row) => isDiscipline(row.name))
    .sort((a, b) => Number(b.active === true) - Number(a.active === true));
  const selectedName = tabs.find((row) => row.name === query.tab)?.name ?? query.discipline;
  const discipline = isDiscipline(selectedName ?? "")
    ? selectedName!
    : (tabs[0]?.name ?? CRAFTING_DISCIPLINES[0]);
  const goals: SavedTarget[] = active
    ? (
        db
          .prepare(
            "SELECT id, discipline, target_rating AS targetRating FROM goals WHERE profile_id = ? AND discipline IS NOT NULL ORDER BY created_at DESC",
          )
          .all(active.id) as Pick<SavedTarget, "id" | "discipline" | "targetRating">[]
      ).map((goal) => ({ ...goal, characterName: context?.characterName ?? null }))
    : [];
  const generation = craftGeneration(
    freshness?.rows.find((row) => row.resource === "account")?.payload,
    active?.keyCheckedAt,
  );
  const pinned = active
    ? listInsightGoals(db, active.id).flatMap((goal) => {
        const pin = goal.pinned && readCraftPin(goal);
        return pin && pin.generation === generation && pin.request.actor === character
          ? [{ goal, request: pin.request }]
          : [];
      })
    : [];
  const pins = pinned.map((pin) => pin.request);
  const savedRating =
    pins.find((pin) => pin.intent === "level" && pin.discipline === discipline)?.target ??
    goals.find(
      (goal) =>
        goal.discipline === discipline && (!goal.characterName || goal.characterName === character),
    )?.targetRating;
  const targetRating = Number(
    query.rating ||
      savedRating ||
      (discipline !== "Jeweler" &&
      discipline !== "Scribe" &&
      learned.some(
        (row) => row.name === discipline && typeof row.rating === "number" && row.rating >= 400,
      )
        ? 500
        : 400),
  );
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
    request && view?.accountGeneration === generation
      ? pinned.find((pin) => JSON.stringify(pin.request) === JSON.stringify(request))?.goal
      : undefined;
  const listed = request ? craftHitListHref(request, goals, pins) : null;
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

  const stationRequest = craftRequest({
    actor: character,
    discipline,
    intent: "level",
    target: 500,
    quantity: 1,
    preference: "owned",
    protected: [],
  });
  const source =
    active && stationRequest ? readCraftSource(db, active.id, stationRequest).input : null;
  const rating = source?.rating ?? currentRating;
  const selectedGoal = goals.find(
    (g) => g.discipline === discipline && (!g.characterName || g.characterName === character),
  );
  const selectedPin = pinned.find(
    (p) => p.request.discipline === discipline && p.request.intent === "level",
  );
  const hitHref = selectedGoal
    ? hitListHref(selectedGoal.id)
    : selectedPin
      ? hitListHref(selectedPin.goal.id)
      : "/lists";
  const page = Number(query.page);
  return (
    <section>
      <h1 className="font-display text-4xl text-paper md:hidden">Disciplines</h1>
      <nav aria-label="Discipline tabs" className="mt-4 flex flex-wrap gap-1 border-b border-line">
        {tabs.map((row) => (
          <Link
            key={row.name}
            href={"/disciplines?" + new URLSearchParams({ character, tab: row.name })}
            aria-current={discipline === row.name ? "page" : undefined}
            className={`rounded-t-lg border-b-2 px-3 py-2 text-sm ${discipline === row.name ? "border-brass bg-panel text-paper" : "border-transparent text-fog hover:bg-panel"}`}
          >
            <span className="block font-semibold">{row.name}</span>
            <span className={row.active ? "text-xs text-brass" : "text-xs text-mute"}>
              {row.label} · {row.rating}
            </span>
          </Link>
        ))}
      </nav>
      <div className="mt-4">
        {view && active ? (
          <CraftBatchCard
            db={db}
            view={view}
            profileId={active.id}
            history={history}
            goalId={saved?.id}
            listedHref={listed}
            pin={!listed && !saved && (!item || !!selectedRecipe)}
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
      {tabs.length > 0 && source && isDiscipline(discipline) ? (
        <section aria-label={discipline} className="space-y-4 py-4">
          <div className="rounded-xl border border-line bg-panel p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-3xl">{discipline}</h2>
                <p className="text-sm text-fog">
                  {character} · Rating {rating ?? "unknown"}
                </p>
              </div>
              <Link
                className="rounded-lg border border-brass px-3 py-2 text-sm font-semibold text-brass"
                href={hitHref}
              >
                Hit List →
              </Link>
            </div>
            {rating != null && rating < 500 && (
              <form
                action="/lists"
                className="mt-3 flex flex-wrap items-end gap-3 border-t border-line pt-3 text-sm"
              >
                <input type="hidden" name="level" value={discipline} />
                <input type="hidden" name="actor" value={character} />
                <label className="grid gap-1 text-fog">
                  Target rating
                  <input
                    key={discipline + character + rating}
                    className="w-28 rounded-md border border-line bg-ink px-3 py-2 text-paper"
                    required
                    name="target"
                    type="number"
                    min={rating + 1}
                    max={500}
                    defaultValue={
                      savedRating && savedRating > rating ? savedRating : rating < 400 ? 400 : 500
                    }
                  />
                </label>
                <button className="rounded-md bg-brass px-4 py-2 font-semibold text-ink">
                  Level Up →
                </button>
              </form>
            )}
          </div>
          {rating != null && (
            <Suspense
              key={[character, discipline, query.q, query.recipes, query.category, page].join(":")}
              fallback={<p className="text-fog">Checking ingredients…</p>}
            >
              <StationRecipes
                db={db}
                input={source}
                station={{ discipline, rating }}
                recipes={query.recipes}
                category={typeof query.category === "string" ? query.category : ""}
                query={typeof query.q === "string" ? query.q.slice(0, 100) : ""}
                page={Number.isSafeInteger(page) && page > 0 ? page : 1}
              />
            </Suspense>
          )}
        </section>
      ) : (
        <p className="my-4 text-fog">
          Sync a character with a learned discipline to see recipes.{" "}
          <Link href="/settings" className="text-brass underline">
            Settings
          </Link>
        </p>
      )}
      <details className="mt-4" open={plannerOpen || undefined}>
        <summary className="w-fit cursor-pointer list-none rounded-full bg-bronze-muted px-4 py-2 text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
          Advanced recipe planner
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
            Custom milestone (optional)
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
