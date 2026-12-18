import type { DatabaseSync } from "node:sqlite";
import { faCaretRight, faCircleCheck } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { Coins } from "@/components/coins";
import { CraftRecipeCard } from "@/components/craft-recipe-card";
import { ItemChip } from "@/components/item-chip";
import { WikiLink } from "@/components/wiki-link";
import { TimeAgo } from "@/components/relative-time";
import type { Action, Batch, PlannerInput } from "@/lib/insight/batch";
import { publicRecipes } from "@/lib/insight/evidence";
import {
  covered,
  materialProgress,
  materialRecipeProbeIds,
  progressPercent,
  type MaterialProgress,
} from "@/lib/insight/material-progress";
import { ensureItems } from "@/lib/recipes";
import type { CatalogItem } from "@/lib/snapshots";

function CompleteMark() {
  return (
    <span className="shrink-0 text-bronze-muted">
      <FontAwesomeIcon icon={faCircleCheck} aria-hidden="true" className="size-4" />
      <span className="sr-only">Complete</span>
    </span>
  );
}

function Gauge({
  label,
  have,
  need,
  partial = false,
  completed = false,
}: {
  label: string;
  have: number | null;
  need: number;
  partial?: boolean;
  completed?: boolean;
}) {
  if (have === null)
    return <span className="block text-xs text-mute">Stock unknown · {need} needed</span>;
  const percent = progressPercent(have, need);
  const summary = `${partial ? "At least " : ""}${have} / ${need} · ${percent}%`;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={need}
        aria-valuenow={Math.min(have, need)}
        aria-valuetext={summary}
        className="h-1.5 w-20 max-w-full shrink-0 overflow-hidden rounded-full bg-line"
      >
        <span
          className={`block h-full rounded-full ${completed ? "bg-bronze-muted" : "bg-action"}`}
          style={{ width: `${percent}%` }}
        />
      </span>
      <span aria-hidden="true" className="text-xs tabular-nums">
        {summary}
      </span>
    </span>
  );
}

export function RatingProgress({
  discipline,
  rating,
  target,
}: {
  discipline: string;
  rating: number | null;
  target: number;
}) {
  const done = rating !== null && rating >= target;
  return (
    <div
      className={`mt-2 flex items-center justify-between gap-2 ${done ? "text-mute" : "text-fog"}`}
    >
      {rating !== null ? (
        <Gauge label={`${discipline} rating toward ${target}`} have={rating} need={target} />
      ) : (
        <p className="text-xs text-mute">Target rating {target} · progress unavailable</p>
      )}
      {done ? <CompleteMark /> : null}
    </div>
  );
}

function Chevron() {
  return (
    <span aria-hidden="true" className="mt-0.5 grid size-4 shrink-0 place-items-center">
      <FontAwesomeIcon
        icon={faCaretRight}
        className="craft-caret size-4 text-brass transition-transform"
      />
    </span>
  );
}

/** One drill-down row; the shared click-down path for every crafting tree (goal cards and workshop trees). */
export function MaterialRow({
  row,
  catalog,
  craftOutput = false,
  depth = 0,
  showWiki = false,
}: {
  row: MaterialProgress;
  catalog: Map<number, CatalogItem>;
  craftOutput?: boolean;
  depth?: number;
  showWiki?: boolean;
}) {
  const done = covered(row);
  const canDrill = !done && row.children.length > 0;
  const { recipe, ownedRecipe } = row;
  const action = done ? (
    <CompleteMark />
  ) : recipe ? (
    <CraftRecipeCard
      name={row.name}
      recipe={{
        source: recipe.source,
        yield: recipe.yield,
        ingredients: row.children.map(({ itemId, name, need }) => ({
          itemId,
          name,
          count: need / recipe.crafts,
          icon: catalog.get(itemId)?.icon ?? null,
          rarity: catalog.get(itemId)?.rarity ?? null,
        })),
      }}
    />
  ) : null;
  const heading = (
    <span
      className={`block min-w-0 flex-1 space-y-1 break-words ${action ? "min-h-8 pr-10" : ""} ${done ? "text-bronze-muted" : "text-paper"}`}
    >
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
        <ItemChip id={row.itemId} name={row.name} catalog={catalog} />
        {showWiki && <WikiLink title={row.name} />}
      </span>
      <Gauge
        label={`${row.name} ${craftOutput ? "units crafted this batch" : "stock allocated"}`}
        have={row.have}
        need={row.need}
        partial={row.partial}
        completed={done}
      />
    </span>
  );
  const evidence = !done ? (
    <div className="pl-6">
      {recipe ? (
        <p className="mt-1 break-words text-xs text-mute">
          {row.partial ? "Up to " : ""}
          {recipe.crafts} {recipe.crafts === 1 ? "craft" : "crafts"} · Materials on hand for{" "}
          {recipe.suppliedCrafts}
        </p>
      ) : null}
      {recipe?.note ? <p className="mt-1 text-xs text-mute">{recipe.note}</p> : null}
      {ownedRecipe ? (
        <p className="mt-1 flex flex-wrap items-center gap-x-1 break-words text-xs text-bronze-muted">
          {ownedRecipe.ingredients.map((ingredient, index) => (
            <span
              key={`${ingredient.itemId}:${index}`}
              className="inline-flex items-center gap-x-1"
            >
              {index > 0 ? <span>+ </span> : null}
              <ItemChip
                id={ingredient.itemId}
                name={ingredient.name}
                catalog={catalog}
                prefix={`${ingredient.count} × `}
                size={14}
              />
            </span>
          ))}
          <span>→ {ownedRecipe.yield}</span>
        </p>
      ) : null}
      {row.recipeStatus ? (
        <p className={`mt-1 text-xs ${done ? "text-bronze-muted" : "text-mute"}`}>
          {row.recipeStatus}
        </p>
      ) : null}
      {row.shortfall ? (
        <p className="mt-1 text-xs text-fog">
          {row.shortfall.count} needed
          {row.shortfall.sell !== null ? (
            <>
              {" "}
              • ~<Coins copper={row.shortfall.sell * row.shortfall.count} /> on the trading post
            </>
          ) : (
            " • no trading post quote"
          )}
        </p>
      ) : null}
    </div>
  ) : null;
  return (
    <li className="relative min-w-0 border-t border-line py-2">
      {action ? (
        <div className="absolute right-0 top-2 grid size-8 place-items-center">{action}</div>
      ) : null}
      {canDrill ? (
        <details
          open={showWiki && depth === 0}
          className="[&[open]>summary_.craft-caret]:rotate-90"
        >
          <summary className="craft-row flex cursor-pointer list-none items-start gap-2 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass [&::-webkit-details-marker]:hidden">
            <Chevron />
            {heading}
          </summary>
          {evidence}
          <ul className={`mt-2 ${depth < 3 ? "border-l border-line pl-2 sm:pl-3" : ""}`}>
            {row.children.map((child) => (
              <MaterialRow
                key={child.itemId}
                row={child}
                catalog={catalog}
                depth={depth + 1}
                showWiki={showWiki}
              />
            ))}
          </ul>
        </details>
      ) : (
        <>
          <div className="flex items-start gap-2">
            <span aria-hidden="true" className="size-4 shrink-0" />
            {heading}
          </div>
          {evidence}
        </>
      )}
    </li>
  );
}

function materialIds(row: MaterialProgress, ids = new Set<number>()): Set<number> {
  ids.add(row.itemId);
  for (const ingredient of row.ownedRecipe?.ingredients ?? []) ids.add(ingredient.itemId);
  for (const child of row.children) materialIds(child, ids);
  return ids;
}

function findProgress(row: MaterialProgress, itemId: number): MaterialProgress | null {
  if (row.itemId === itemId) return row;
  for (const child of row.children) {
    const hit = findProgress(child, itemId);
    if (hit) return hit;
  }
  return null;
}

/** Ordered pull-list step: Craft/Refine/Discover (and owned recipe refs) expand into the same ingredient tree. */
function OrderStep({
  step,
  progress,
  catalog,
}: {
  step: Action;
  progress: MaterialProgress | null;
  catalog: Map<number, CatalogItem>;
}) {
  const owned = step.tag === "Owned";
  const canDrill = Boolean(
    !owned && progress && (progress.children.length > 0 || progress.recipe || progress.ownedRecipe),
  );
  const label = step.tag === "Craft" ? "Needed" : step.tag;
  const heading = (
    <span className="min-w-0 flex-1 break-words">
      <span
        className={
          owned ? "font-medium text-bronze-muted" : step.tag === "Craft" ? "text-brass" : "text-fog"
        }
      >
        {label}
      </span>
      {" · "}
      {step.itemId != null ? (
        <ItemChip
          id={step.itemId}
          name={step.name}
          catalog={catalog}
          prefix={`${step.count} × `}
          size={16}
        />
      ) : (
        `${step.count} × ${step.name}`
      )}
      <p className="text-mute">
        {step.detail}{" "}
        {step.checkedAt ? (
          <>
            Checked <TimeAgo timestamp={step.checkedAt} initialNow={Date.now()} />.
          </>
        ) : null}
      </p>
    </span>
  );
  if (!canDrill || !progress) {
    return (
      <li className="relative border-t border-line pt-2">
        {owned ? (
          <span className="absolute right-0 top-2 grid size-8 place-items-center">
            <CompleteMark />
          </span>
        ) : null}
        <div className={`flex items-start gap-2 ${owned ? "pr-10" : ""}`}>
          <span aria-hidden="true" className="size-4 shrink-0" />
          {heading}
        </div>
      </li>
    );
  }
  return (
    <li className="border-t border-line pt-2">
      <details className="[&[open]>summary_.craft-caret]:rotate-90">
        <summary className="craft-row flex cursor-pointer list-none items-start gap-2 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass [&::-webkit-details-marker]:hidden">
          <Chevron />
          {heading}
        </summary>
        {progress.ownedRecipe && progress.children.length === 0 ? (
          <p className="mt-2 flex flex-wrap items-center gap-x-1 break-words pl-6 text-xs text-bronze-muted">
            {progress.ownedRecipe.ingredients.map((ingredient, index) => (
              <span
                key={`${ingredient.itemId}:${index}`}
                className="inline-flex items-center gap-x-1"
              >
                {index > 0 ? <span>+ </span> : null}
                <ItemChip
                  id={ingredient.itemId}
                  name={ingredient.name}
                  catalog={catalog}
                  prefix={`${ingredient.count} × `}
                  size={14}
                />
              </span>
            ))}
            <span>→ {progress.ownedRecipe.yield}</span>
          </p>
        ) : null}
        {progress.recipe && progress.children.length === 0 ? (
          <p className="mt-2 break-words pl-6 text-xs text-mute">
            Crafts ({progress.recipe.crafts}) · Have Materials for ({progress.recipe.suppliedCrafts}
            ) · Required ({progress.need}){progress.recipe.note ? ` · ${progress.recipe.note}` : ""}
          </p>
        ) : null}
        {progress.children.length > 0 ? (
          <ul className="mt-2 border-l border-line pl-2 text-sm sm:pl-3">
            {progress.children.map((child) => (
              <MaterialRow key={child.itemId} row={child} catalog={catalog} depth={1} />
            ))}
          </ul>
        ) : null}
      </details>
    </li>
  );
}

export async function CraftMaterials({
  db,
  batch,
  input,
  blocked = false,
}: {
  db: DatabaseSync;
  batch: Batch;
  input: PlannerInput;
  blocked?: boolean;
}) {
  const leveling = input.request.intent === "level";
  const ids =
    !leveling && batch.fulfilled && !batch.crafts && !batch.purchasedOutput
      ? []
      : materialRecipeProbeIds(input, batch);
  const extra = ids.length
    ? await publicRecipes(
        db,
        input.request.discipline,
        input.rating ?? 0,
        input.known,
        new Set(),
        ids,
        input.now ?? Date.now(),
        null,
        "reference",
      )
    : null;
  const row = materialProgress(
    extra
      ? {
          ...input,
          recipes: [...input.recipes, ...extra.recipes],
          producerStatus: new Map([...(input.producerStatus ?? []), ...extra.status]),
        }
      : input,
    batch,
  );
  const catalog = await ensureItems(db, [
    ...materialIds(row),
    ...batch.actions.flatMap((step) => (step.itemId != null ? [step.itemId] : [])),
  ]);
  return (
    <div className="mt-2">
      <h3 className="text-sm font-medium text-paper">
        {blocked ? "Recipe paths for one craft" : "Recipe paths and material progress"}
      </h3>
      <p className="mt-1 mb-2 text-xs text-mute">
        Select an item with an arrow to see its ingredients. Bars count observed stock set aside for
        each row, not planned crafts or purchases.
        {leveling ? " Items you already own don’t count toward crafting XP." : ""}
      </p>
      <ul className="text-sm">
        <MaterialRow row={row} catalog={catalog} craftOutput={leveling} />
      </ul>
      {batch.actions.length > 0 ? (
        <div className="mt-3">
          <h3 className="text-sm font-medium text-paper">Ordered steps and pull list</h3>
          <p className="mt-1 mb-2 text-xs text-mute">
            Refine and Needed steps open the same ingredient tree. Completed rows stay collapsed so
            you can focus on work that remains.
          </p>
          <ol className="mt-2 grid gap-2 text-sm">
            {batch.actions.map((step, index) => (
              <OrderStep
                key={index}
                step={step}
                progress={step.itemId != null ? findProgress(row, step.itemId) : null}
                catalog={catalog}
              />
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}
