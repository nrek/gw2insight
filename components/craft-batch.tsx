import { StepGuide } from "@/components/step-guide";
import { actionSteps } from "@/lib/guide";
import { wikiPageUrl } from "@/lib/wiki";
import Link from "next/link";
import type { DatabaseSync } from "node:sqlite";
import { cache, Suspense } from "react";
import { faArrowUp, faCaretRight } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { CraftConfirmation } from "@/components/craft-confirmation";
import { Coins } from "@/components/coins";
import { CraftMaterials, RatingProgress } from "@/components/craft-progress";
import { EditRating } from "@/components/edit-rating";
import { PinButton } from "@/components/insight-controls";
import { ItemChip } from "@/components/item-chip";
import { TimeAgo } from "@/components/relative-time";
import { RecipeBill, billIds } from "@/components/recipe-bill";
import { pricesFor } from "@/lib/prices";
import { milestoneXp } from "@/lib/craft-xp";
import { craftRequest, milestoneCrafts, unreservedStock, type Action } from "@/lib/insight/batch";
import {
  craftHistory,
  craftHref,
  issueBatch,
  readCraftPin,
  type CraftView,
} from "@/lib/insight/craft-goals";
import type { InsightGoalRow } from "@/lib/insight/goals";
import { digest, planForProfile } from "@/lib/insight/source";
import { ensureItems } from "@/lib/recipes";

function firstAction(steps: Action[]) {
  return steps.find((step) => step.tag !== "Owned");
}

function batchHeading({
  changed,
  targetReached,
  actionable,
  stale,
  purchasedOutput,
  buying,
  fulfilled,
}: {
  changed: boolean;
  targetReached: boolean;
  actionable: boolean;
  stale: boolean;
  purchasedOutput: boolean;
  buying: boolean;
  fulfilled: boolean;
}) {
  if (changed) return "Refresh in progress";
  if (targetReached) return "Target reached";
  if (!actionable) return fulfilled ? "Already owned" : "Check in game";
  if (stale) return "Last observed batch";
  if (purchasedOutput) return "Buy item";
  if (buying) return "Unlock this batch";
  return "Craft now";
}

// The pursuit and the expanded batch share one request-local catalog read.
export const batchCatalog = cache(async (db: DatabaseSync, view: CraftView) => {
  const { input, plan } = view;
  const { request } = input;
  const batch = plan.primary;
  const targetRecipe =
    batch?.recipe ??
    plan.blocked[0]?.recipe ??
    input.recipes.find((r) => r.id === request.recipeId) ??
    null;
  const issue = batch?.blocker ?? plan.blocked.find((b) => b.blocker)?.blocker;
  return ensureItems(db, [
    ...(targetRecipe
      ? [targetRecipe.outputItemId, ...targetRecipe.ingredients.map((i) => i.itemId)]
      : []),
    ...(batch?.actions ?? []).flatMap((step) => (step.itemId != null ? [step.itemId] : [])),
    ...(issue?.itemId != null ? [issue.itemId] : []),
    ...plan.blocked.flatMap((b) => [
      b.recipe.outputItemId,
      ...(b.blocker?.itemId != null ? [b.blocker.itemId] : []),
    ]),
    ...(plan.alternative ? [plan.alternative.recipe.outputItemId] : []),
  ]);
});
export async function CraftBatchCard({
  db,
  view,
  profileId,
  history,
  goalId,
  listedHref,
  edit = false,
  pin = false,
  embedded = false,
}: {
  db: DatabaseSync;
  view: CraftView;
  profileId: string;
  history?: ReturnType<typeof craftHistory>;
  goalId?: string;
  listedHref?: string | null;
  edit?: boolean;
  pin?: boolean;
  embedded?: boolean;
}) {
  const { input, plan } = view;
  const { request } = input;
  const batch = plan.primary;
  const materialsBatch =
    !view.changed && !batch?.purchasedOutput ? (batch ?? plan.blocked[0]) : null;
  const head = batch ? firstAction(batch.actions) : null;
  const issue = batch?.blocker ?? plan.blocked.find((b) => b.blocker)?.blocker;
  const inputIssues = view.coverage.filter((c) => c.state !== "fresh");
  const targetRecipe =
    batch?.recipe ?? input.recipes.find((r) => r.id === request.recipeId) ?? null;
  const title =
    request.intent === "level"
      ? `${request.discipline} to ${request.target}`
      : `Make or obtain ${request.quantity} × ${targetRecipe?.name ?? "item"}`;
  const candidate = materialsBatch?.recipe;
  const discoverFirst =
    candidate?.unlock === "discoverable" && input.unlockCoverage && !input.known.has(candidate.id);
  const bill =
    candidate &&
    request.intent === "level" &&
    (batch?.crafts ||
      candidate.unlock === "automatic" ||
      input.known.has(candidate.id) ||
      discoverFirst)
      ? {
          ...candidate,
          ingredients: candidate.ingredients.map((i) => ({ ...i, need: i.count })),
        }
      : null;
  const [catalog, prices] = await Promise.all([
    batchCatalog(db, view),
    bill ? pricesFor(db, billIds(bill)) : null,
  ]);
  const planned =
    materialsBatch && bill && input.rating != null && plan.checkpoint != null
      ? milestoneCrafts(materialsBatch, input.rating, plan.checkpoint, discoverFirst)
      : null;
  const freshness = view.coverage.find((c) => c.source === "Discipline rating");
  const stale =
    freshness?.state === "stale" ||
    view.coverage.some(
      (c) =>
        c.at &&
        c.state === "stale" &&
        ["Selected character bags", "Bank", "Material storage", "Shared inventory"].includes(
          c.source,
        ),
    );
  const actionable = Boolean(batch && (batch.crafts || batch.purchasedOutput));
  const targetReached =
    request.intent === "level" && input.rating !== null && input.rating >= request.target;
  const heading = batchHeading({
    changed: view.changed,
    targetReached,
    actionable,
    stale,
    purchasedOutput: Boolean(batch?.purchasedOutput),
    buying: Boolean(batch?.buying),
    fulfilled: Boolean(batch?.fulfilled),
  });
  return (
    <article
      tabIndex={-1}
      style={{ scrollMarginTop: "6rem" }}
      className={
        embedded
          ? "min-w-0 space-y-2"
          : "min-w-0 space-y-2 rounded-xl border border-line bg-panel p-4"
      }
    >
      <header className={goalId && edit && !embedded ? "pr-10" : undefined}>
        {(!embedded || heading !== "Craft now") && (
          <p className="text-xs tracking-wide text-brass uppercase">{heading}</p>
        )}
        {!embedded && (
          <>
            <h2 className="font-display text-2xl text-paper">
              {request.intent !== "level" && targetRecipe ? (
                <ItemChip id={targetRecipe.outputItemId} name={title} catalog={catalog} size={28} />
              ) : (
                title
              )}
            </h2>
            <p className="text-sm break-words text-mute">
              {request.actor} ·{" "}
              {input.rating === null ? "Rating unavailable" : `Rating ${input.rating}`}
              {input.active === false
                ? " · inactive"
                : input.active === true
                  ? " · active"
                  : " · activation unknown"}
            </p>
          </>
        )}
        {request.intent === "level" && !view.changed ? (
          <RatingProgress
            discipline={request.discipline}
            rating={input.rating}
            target={request.target}
          />
        ) : null}
        {embedded && request.intent === "level" && (
          <div className="flex flex-wrap gap-x-3 text-sm text-mute">
            {input.active !== true && (
              <span>{input.active === false ? "Discipline inactive" : "Activation unknown"}</span>
            )}
          </div>
        )}
      </header>
      {request.intent === "level" &&
        !view.changed &&
        input.rating != null &&
        plan.checkpoint != null &&
        input.rating < request.target && (
          <div className="rounded-lg bg-canopy/60 p-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <strong className="text-brass">
                Milestone {input.rating} → {plan.checkpoint}
              </strong>
              <span className="tabular-nums text-fog">
                ~{milestoneXp(input.rating, plan.checkpoint).toLocaleString()} XP needed
              </span>
            </div>
            {batch && (
              <>
                <div className="my-2 h-2 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-brass"
                    style={{
                      width:
                        Math.min(
                          100,
                          (100 * batch.xp) / milestoneXp(input.rating, plan.checkpoint),
                        ) + "%",
                    }}
                  />
                </div>
                <div className="flex flex-wrap justify-between gap-1 text-paper">
                  <span>
                    +{batch.xp.toLocaleString()} XP · est. rating {batch.rating}
                  </span>
                  <span>Stop at {plan.checkpoint}</span>
                </div>
              </>
            )}
          </div>
        )}
      {history?.count ? (
        <p className="text-sm text-mute">
          {history.count} batch{history.count === 1 ? "" : "es"} marked complete by you.
          {history.reportedRating !== null
            ? ` Last player-reported rating: ${history.reportedRating}.`
            : ""}
        </p>
      ) : null}
      {history?.conflict && !history.pending ? (
        <p className="text-sm text-brass">
          This plan and another pinned batch call for some of the same stock. Choose one before
          crafting.
        </p>
      ) : null}
      {stale && !history?.pending ? (
        <p className="text-sm text-mute">Older data · check stock and rating in game.</p>
      ) : null}
      {history?.pending ? (
        <p className="rounded-md border border-brass/40 bg-brass/5 p-3 text-sm text-paper">
          Updated from your last batch · awaiting ArenaNet sync.
        </p>
      ) : null}
      {view.changed ? (
        <p className="text-sm text-paper">
          The snapshot changed while loading evidence. Refresh to see the new batch.
        </p>
      ) : batch ? (
        <>
          {bill && prices && (
            <div className="space-y-2">
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <strong className="text-paper">
                  {batch.buying ? "After purchases" : "This batch"} · {batch.crafts}{" "}
                  {batch.crafts === 1 ? "craft" : "crafts"}
                </strong>
                <span className="text-brass">
                  {batch.copper > 0 ? (
                    <>
                      <Coins copper={batch.copper} /> to spend
                    </>
                  ) : (
                    "No coin required"
                  )}
                </span>
              </div>
              <RecipeBill
                recipe={bill}
                crafts={batch.crafts}
                prices={prices}
                catalog={catalog}
                stock={unreservedStock(input)}
              />
              {batch.costs
                .filter(([id]) => id !== 1)
                .map(([id, count]) => (
                  <p key={id} className="text-sm text-fog">
                    {count} of currency {id}
                  </p>
                ))}
              {planned && planned > batch.crafts ? (
                <details className="text-sm">
                  <summary className="cursor-pointer py-1 text-brass">
                    ~{planned} crafts total to reach {plan.checkpoint} · see all materials
                  </summary>
                  <p className="mb-2 text-xs text-fog">
                    Includes this batch. Extra component XP can reduce the total.
                  </p>
                  <RecipeBill
                    recipe={bill}
                    crafts={planned}
                    prices={prices}
                    catalog={catalog}
                    stock={unreservedStock(input)}
                  />
                </details>
              ) : !planned && !batch.fulfilled ? (
                <p className="text-sm text-fog">
                  This recipe stops giving XP before the milestone. Finish this batch to find the
                  next recipe.
                </p>
              ) : null}
            </div>
          )}
          {head && view.revision && (
            <StepGuide
              checklist
              scope={digest([profileId, view.accountGeneration, request])}
              steps={actionSteps(batch.actions).map((step) => ({
                ...step,
                id: [history?.count ?? 0, input.rating, batch.recipe.id, step.id].join(":"),
              }))}
              observed={Math.min(
                ...view.coverage
                  .slice(0, 5)
                  .map((c) => (c.state === "fresh" && c.at ? Date.parse(c.at) : 0)),
              )}
              finish={
                goalId
                  ? "Confirm below to update your plan."
                  : listedHref
                    ? "Open your saved goal on the Hit List, or sync to replan."
                    : edit
                      ? "Enable batch tracking below to confirm your progress."
                      : "Add this plan to your Hit List to confirm the batch, or sync to replan."
              }
            />
          )}
          {!bill && (
            <div className="grid gap-2 rounded-lg border border-line px-3 py-2 sm:grid-cols-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-mute">
                  Batch result
                </p>
                <p className="text-sm text-paper">
                  {batch.crafts ? (
                    <>
                      Make{" "}
                      <ItemChip
                        id={batch.recipe.outputItemId}
                        name={batch.recipe.name}
                        catalog={catalog}
                        prefix={`${batch.crafts * batch.recipe.outputCount} × `}
                        size={16}
                      />
                    </>
                  ) : batch.purchasedOutput ? (
                    <>
                      Buy{" "}
                      <ItemChip
                        id={batch.recipe.outputItemId}
                        name={batch.recipe.name}
                        catalog={catalog}
                        prefix={`${batch.purchasedOutput} × `}
                        size={16}
                      />
                    </>
                  ) : (
                    `${batch.progress} of ${request.quantity} already owned`
                  )}
                  {batch.discovered
                    ? ` · discover 1${batch.crafts > 1 ? `, then craft ${batch.crafts - 1}` : ""}`
                    : ""}
                  {request.intent === "level" && (
                    <span className="block text-fog">
                      Estimated rating {batch.rating} · {batch.xp.toLocaleString()} XP
                    </span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-mute">
                  Estimated cost
                </p>
                <p className="text-sm text-paper">
                  {batch.copper ? <Coins copper={batch.copper} /> : "No coin required."}
                  {batch.costs
                    .filter(([currency]) => currency !== 1)
                    .map(([currency, cost]) => ` ${cost} of currency ${currency}.`)}
                </p>
                <p className="text-sm text-mute">{plan.message}</p>
              </div>
            </div>
          )}
          {issue && !batch.fulfilled && (
            <p className="text-sm text-fog">
              Next shortage:{" "}
              {issue.itemId != null ? (
                <ItemChip
                  id={issue.itemId}
                  name={issue.name}
                  catalog={catalog}
                  suffix={` × ${issue.count}`}
                  size={14}
                />
              ) : (
                `${issue.name} × ${issue.count}`
              )}
              . {issue.detail}
            </p>
          )}
        </>
      ) : (
        <div className="text-sm text-paper">
          <p>{plan.message}</p>
          {bill && prices && (
            <div className="my-3 space-y-2">
              <strong>
                {planned
                  ? `Estimated materials to reach ${plan.checkpoint}`
                  : "Materials for one craft"}
              </strong>
              <RecipeBill
                recipe={bill}
                crafts={planned ?? 1}
                prices={prices}
                catalog={catalog}
                stock={unreservedStock(input)}
              />
            </div>
          )}
          {issue ? (
            <p className="mt-1">
              First blocker:{" "}
              {issue.itemId != null ? (
                <ItemChip
                  id={issue.itemId}
                  name={issue.name}
                  catalog={catalog}
                  suffix={` × ${issue.count}`}
                  size={16}
                />
              ) : (
                `${issue.name} × ${issue.count}`
              )}
              . {issue.detail}
            </p>
          ) : null}
        </div>
      )}
      {goalId && (
        <CraftConfirmation
          key={view.revision}
          profileId={profileId}
          id={goalId}
          discipline={request.discipline}
          estimatedLevel={batch?.rating}
          revision={actionable ? view.revision : null}
        />
      )}
      {!view.changed && issue?.itemId && !batch?.fulfilled && wikiPageUrl(issue.name) && (
        <a
          className="text-sm text-brass underline"
          target="_blank"
          rel="noreferrer"
          href={wikiPageUrl(issue.name)!}
        >
          Find {issue.name} · sources and locations ↗
        </a>
      )}
      {materialsBatch ? (
        <details className="[&[open]>summary_.craft-caret]:rotate-90">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-brass [&::-webkit-details-marker]:hidden">
            <FontAwesomeIcon
              icon={faCaretRight}
              aria-hidden="true"
              className="craft-caret size-3 transition-transform"
            />
            Recipes and material locations
          </summary>
          <Suspense fallback={<p className="mt-2 text-sm text-mute">Looking up recipe paths…</p>}>
            <CraftMaterials
              db={db}
              batch={materialsBatch}
              input={input}
              blocked={!batch && request.intent === "level"}
            />
          </Suspense>
        </details>
      ) : null}
      {!view.changed ? (
        <details className="[&[open]>summary_.craft-caret]:rotate-90">
          <summary className="flex cursor-pointer list-none items-center gap-2 text-sm text-brass [&::-webkit-details-marker]:hidden">
            <FontAwesomeIcon
              icon={faCaretRight}
              aria-hidden="true"
              className="craft-caret size-3 transition-transform"
            />
            <span>
              Evidence and alternatives
              {inputIssues.length ? ` · ${inputIssues.length} source gaps` : ""}
            </span>
          </summary>
          <div className="mt-3 grid gap-3 text-sm">
            <section aria-labelledby="craft-evidence-heading">
              <h3 id="craft-evidence-heading" className="font-medium text-paper">
                Data evidence
              </h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {view.coverage.map((row) => (
                  <li key={row.source} className="rounded-md border border-line bg-ink/20 p-2">
                    <span className="block text-paper">{row.source}</span>
                    <span className="text-mute">
                      {row.state}
                      {row.at ? (
                        <>
                          {" "}
                          · updated <TimeAgo timestamp={row.at} initialNow={Date.now()} />
                        </>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
            {plan.alternative ? (
              <section
                aria-labelledby="craft-alternative-heading"
                className="rounded-md border border-brass/30 bg-brass/5 p-3"
              >
                <h3 id="craft-alternative-heading" className="font-medium text-paper">
                  Alternative batch
                </h3>
                <div className="mt-1 flex items-center justify-between gap-3">
                  <p className="min-w-0 text-mute">
                    <ItemChip
                      id={plan.alternative.recipe.outputItemId}
                      name={plan.alternative.recipe.name}
                      catalog={catalog}
                      size={14}
                    />{" "}
                    · {plan.alternative.crafts} craft(s) · estimated rating{" "}
                    {plan.alternative.rating}
                  </p>
                  <Link
                    href={craftHref({
                      ...request,
                      focusRecipeId: plan.alternative.recipe.id,
                    })}
                    title="Craft these instead"
                    aria-label={`Craft ${plan.alternative.recipe.name} instead`}
                    className="grid size-8 shrink-0 place-items-center rounded-full border border-brass text-brass transition-colors hover:bg-brass hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass"
                  >
                    <FontAwesomeIcon icon={faArrowUp} aria-hidden="true" className="size-3.5" />
                  </Link>
                </div>
              </section>
            ) : null}
            {plan.blocked.some((b) => b.recipe.id !== batch?.recipe.id) ? (
              <section aria-labelledby="craft-blocked-heading">
                <h3 id="craft-blocked-heading" className="font-medium text-paper">
                  Other evaluated recipes
                </h3>
                <ul className="mt-2 grid gap-2 text-mute">
                  {plan.blocked
                    .filter((b) => b.recipe.id !== batch?.recipe.id)
                    .map((b) => (
                      <li key={b.recipe.id} className="rounded-md border border-line p-2">
                        <span className="block text-paper">
                          <ItemChip
                            id={b.recipe.outputItemId}
                            name={b.recipe.name}
                            catalog={catalog}
                            size={14}
                          />
                        </span>
                        <span className="mt-1 block">
                          Needs{" "}
                          {b.blocker?.itemId != null ? (
                            <ItemChip
                              id={b.blocker.itemId}
                              name={b.blocker.name}
                              catalog={catalog}
                              suffix={` × ${b.blocker.count}`}
                              size={14}
                            />
                          ) : (
                            `${b.blocker?.name} × ${b.blocker?.count}`
                          )}
                          . {b.blocker?.detail}
                        </span>
                      </li>
                    ))}
                </ul>
              </section>
            ) : null}
            <p className="border-t border-line pt-3 text-mute">
              {batch ? (
                <>
                  <a href={batch.recipe.source} className="text-brass underline">
                    Recipe evidence
                  </a>{" "}
                  ·{" "}
                  <a
                    href="https://wiki.guildwars2.com/wiki/Crafting"
                    className="text-brass underline"
                  >
                    Crafting XP mechanics
                  </a>
                  .{" "}
                </>
              ) : null}
              XP starts from zero within the observed rating and excludes boosts. This is a bounded
              next-batch search.
            </p>
          </div>
        </details>
      ) : null}

      <div className="flex flex-wrap gap-3 text-sm">
        {pin && !listedHref && view.hasActor ? (
          <PinButton
            kind="craft"
            label={edit ? "Enable batch tracking" : undefined}
            title={title}
            payload={request}
            profileId={profileId}
          />
        ) : null}
        {(goalId || listedHref) && !edit && (
          <Link href={listedHref ?? "/lists"} className="text-brass underline">
            View on Hit List →
          </Link>
        )}
        {edit ? (
          <Link href={craftHref(request)} className="text-brass underline">
            Open in Disciplines
          </Link>
        ) : null}
      </div>
    </article>
  );
}

export async function PinnedCraftCard({
  db,
  goal,
  embedded,
}: {
  db: DatabaseSync;
  goal: InsightGoalRow;
  embedded?: boolean;
}) {
  const pin = readCraftPin(goal);
  if (!pin) return null;
  const view = await planForProfile(db, goal.profileId, pin.request);
  if (pin.generation !== view.accountGeneration) {
    return (
      <p className="rounded-xl border border-line p-4 text-sm text-mute">
        {goal.title} · This pin belongs to another account snapshot. Open Disciplines and pin again
        for this account.
      </p>
    );
  }
  if (
    pin.request.intent === "level" &&
    view.input.rating !== null &&
    view.input.rating >= pin.request.target
  )
    return (
      <article className="relative rounded-xl border border-line py-4 pl-4 pr-12">
        <EditRating id={goal.id} title={goal.title} rating={pin.request.target} />
        <p className="text-sm text-mute">{goal.title} · Target reached</p>
      </article>
    );
  const history = craftHistory(db, goal.profileId, goal.id, view);
  issueBatch(db, goal.id, view);
  const card = (
    <CraftBatchCard
      db={db}
      view={view}
      profileId={goal.profileId}
      goalId={goal.id}
      history={history}
      embedded={embedded}
      edit
    />
  );
  if (embedded || pin.request.intent !== "level") return card;
  return (
    <div className="relative">
      <EditRating id={goal.id} title={goal.title} rating={pin.request.target} />
      {card}
    </div>
  );
}

type SavedGoal = {
  profileId: string;
  characterName: string | null;
  discipline: string | null;
  targetRating: number | null;
};
export const savedCraftView = cache(async (db: DatabaseSync, goal: SavedGoal) => {
  const request = craftRequest({
    actor: goal.characterName,
    discipline: goal.discipline,
    target: goal.targetRating,
    intent: "level",
    quantity: 1,
    preference: "owned",
    protected: [],
  });
  if (!request) return null;
  return planForProfile(db, goal.profileId, request);
});
export async function SavedCraftCard({
  db,
  goal,
  embedded,
}: {
  db: DatabaseSync;
  goal: SavedGoal;
  embedded?: boolean;
}) {
  const view = await savedCraftView(db, goal);
  if (!view) return null;
  return (
    <CraftBatchCard db={db} view={view} profileId={goal.profileId} embedded={embedded} edit pin />
  );
}
