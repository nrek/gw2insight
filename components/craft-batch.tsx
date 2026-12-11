import Link from "next/link";
import type { DatabaseSync } from "node:sqlite";
import { Suspense } from "react";
import { CraftConfirmation } from "@/components/craft-confirmation";
import { CraftMaterials, RatingProgress } from "@/components/craft-progress";
import { PinButton } from "@/components/insight-controls";
import { ItemChip } from "@/components/item-chip";
import { TimeAgo } from "@/components/relative-time";
import { craftRequest, type Action } from "@/lib/insight/batch";
import {
  craftHistory,
  craftHref,
  issueBatch,
  readCraftPin,
  type CraftView,
} from "@/lib/insight/craft-goals";
import type { InsightGoalRow } from "@/lib/insight/goals";
import { planForProfile } from "@/lib/insight/source";
import { ensureItems } from "@/lib/recipes";

function firstAction(steps: Action[]) {
  return steps.find((step) => step.tag !== "Owned");
}

function batchHeading({
  pending,
  changed,
  targetReached,
  actionable,
  stale,
  purchasedOutput,
  buying,
  fulfilled,
}: {
  pending: boolean;
  changed: boolean;
  targetReached: boolean;
  actionable: boolean;
  stale: boolean;
  purchasedOutput: boolean;
  buying: boolean;
  fulfilled: boolean;
}) {
  if (pending) return "Waiting for ArenaNet";
  if (changed) return "Refresh in progress";
  if (targetReached) return "Target reached";
  if (!actionable) return fulfilled ? "Already owned" : "Check in game";
  if (stale) return "Last observed batch";
  if (purchasedOutput) return "Buy item";
  if (buying) return "Unlock this batch";
  return "Craft now";
}

export async function CraftBatchCard({
  db,
  view,
  profileId,
  history,
  goalId,
  edit = false,
  pin = false,
}: {
  db: DatabaseSync;
  view: CraftView;
  profileId: string;
  history?: ReturnType<typeof craftHistory>;
  goalId?: string;
  edit?: boolean;
  pin?: boolean;
}) {
  const { input, plan } = view;
  const { request } = input;
  const batch = plan.primary;
  const materialsBatch = !history?.pending && !view.changed ? (batch ?? plan.blocked[0]) : null;
  const head = batch ? firstAction(batch.actions) : null;
  const issue = batch?.blocker ?? plan.blocked.find((b) => b.blocker)?.blocker;
  const inputIssues = view.coverage.filter((c) => c.state !== "fresh");
  const targetRecipe =
    batch?.recipe ?? input.recipes.find((r) => r.id === request.recipeId) ?? null;
  const title =
    request.intent === "level"
      ? `${request.discipline} to ${request.target}`
      : `Make or obtain ${request.quantity} × ${targetRecipe?.name ?? "item"}`;
  const catalog = await ensureItems(db, [
    ...(targetRecipe ? [targetRecipe.outputItemId] : []),
    ...(batch?.actions ?? []).flatMap((step) => (step.itemId != null ? [step.itemId] : [])),
    ...(issue?.itemId != null ? [issue.itemId] : []),
    ...plan.blocked.flatMap((b) => [
      b.recipe.outputItemId,
      ...(b.blocker?.itemId != null ? [b.blocker.itemId] : []),
    ]),
    ...(plan.alternative ? [plan.alternative.recipe.outputItemId] : []),
  ]);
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
    pending: Boolean(history?.pending),
    changed: view.changed,
    targetReached,
    actionable,
    stale,
    purchasedOutput: Boolean(batch?.purchasedOutput),
    buying: Boolean(batch?.buying),
    fulfilled: Boolean(batch?.fulfilled),
  });
  return (
    <article className="min-w-0 space-y-3 rounded-xl border border-line bg-panel p-4">
      <header>
        <p className="text-xs tracking-wide text-brass uppercase">{heading}</p>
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
          {request.intent === "level" &&
          plan.checkpoint != null &&
          input.rating !== null &&
          input.rating < request.target
            ? ` · next checkpoint ${plan.checkpoint}`
            : ""}
        </p>
        {request.intent === "level" && !view.changed ? (
          <RatingProgress
            discipline={request.discipline}
            rating={input.rating}
            target={request.target}
          />
        ) : null}
      </header>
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
        <p className="text-sm text-mute">
          Some inputs are stale. Check stock and rating in game before crafting.
        </p>
      ) : null}
      {history?.pending ? (
        <p className="text-sm text-paper">
          Refresh after ArenaNet updates your inventory, rating, and any newly discovered recipe.
          Stock won’t be assigned to another confirmed batch meanwhile.
        </p>
      ) : view.changed ? (
        <p className="text-sm text-paper">
          The snapshot changed while loading evidence. Refresh to see the new batch.
        </p>
      ) : batch ? (
        <>
          {head ? (
            <p className="font-medium text-paper">
              First action: {head.tag}{" "}
              {head.itemId != null ? (
                <ItemChip
                  id={head.itemId}
                  name={head.name}
                  catalog={catalog}
                  prefix={`${head.count} × `}
                />
              ) : (
                `${head.count} × ${head.name}`
              )}{" "}
              <span className="font-normal text-mute">· {head.detail}</span>
            </p>
          ) : null}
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
            {request.intent === "level"
              ? ` · estimated rating ${batch.rating} from ${batch.xp} crafting XP`
              : ""}
          </p>
          <p className="text-sm text-mute">
            {plan.message}{" "}
            {batch.copper ? `${batch.copper} copper at observed prices.` : "No coin required."}
            {batch.costs
              .filter(([currency]) => currency !== 1)
              .map(([currency, cost]) => ` ${cost} of currency ${currency}.`)}
            {issue && !batch.fulfilled ? (
              <>
                {" "}
                After this batch:{" "}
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
                .
              </>
            ) : (
              ""
            )}
          </p>
        </>
      ) : (
        <div className="text-sm text-paper">
          <p>{plan.message}</p>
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
      {materialsBatch ? (
        <details>
          <summary className="cursor-pointer text-sm text-brass">
            Recipe paths, ordered steps and pull list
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
      {!history?.pending && !view.changed ? (
        <details>
          <summary className="cursor-pointer text-sm text-brass">
            Evidence and alternatives
            {inputIssues.length ? ` · ${inputIssues.length} source gaps` : ""}
          </summary>
          <ul className="mt-2 grid gap-1 text-sm text-mute">
            {view.coverage.map((row) => (
              <li key={row.source}>
                {row.source}: {row.state}
                {row.at ? (
                  <>
                    {" "}
                    · updated <TimeAgo timestamp={row.at} initialNow={Date.now()} />
                  </>
                ) : (
                  ""
                )}
              </li>
            ))}
            {plan.alternative ? (
              <li>
                Alternative:{" "}
                <ItemChip
                  id={plan.alternative.recipe.outputItemId}
                  name={plan.alternative.recipe.name}
                  catalog={catalog}
                  size={14}
                />{" "}
                · {plan.alternative.crafts} craft(s) · estimated rating {plan.alternative.rating}.
              </li>
            ) : null}
            {plan.blocked
              .filter((b) => b.recipe.id !== batch?.recipe.id)
              .map((b) => (
                <li key={b.recipe.id}>
                  <ItemChip
                    id={b.recipe.outputItemId}
                    name={b.recipe.name}
                    catalog={catalog}
                    size={14}
                  />
                  {": "}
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
                </li>
              ))}
            {batch ? (
              <li>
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
              </li>
            ) : null}
            <li>
              XP starts from zero within the observed rating and excludes boosts. This is a bounded
              next-batch search.
            </li>
          </ul>
        </details>
      ) : null}
      {goalId ? (
        <CraftConfirmation
          profileId={profileId}
          id={goalId}
          revision={actionable ? view.revision : null}
          waiting={Boolean(history?.pending)}
        />
      ) : null}
      <div className="flex flex-wrap gap-3 text-sm">
        {pin && view.hasActor ? (
          <PinButton kind="craft" title={title} payload={request} profileId={profileId} />
        ) : null}
        {edit ? (
          <Link href={craftHref(request)} className="text-brass underline">
            Open in Disciplines
          </Link>
        ) : null}
      </div>
    </article>
  );
}

export async function PinnedCraftCard({ db, goal }: { db: DatabaseSync; goal: InsightGoalRow }) {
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
  const history = craftHistory(db, goal.profileId, goal.id, view);
  if (!history.pending) issueBatch(db, goal.id, view);
  return (
    <CraftBatchCard
      db={db}
      view={view}
      profileId={goal.profileId}
      goalId={goal.id}
      history={history}
      edit
    />
  );
}

export async function SavedCraftCard({
  db,
  goal,
}: {
  db: DatabaseSync;
  goal: {
    profileId: string;
    characterName: string | null;
    discipline: string | null;
    targetRating: number | null;
  };
}) {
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
  const view = await planForProfile(db, goal.profileId, request);
  return <CraftBatchCard db={db} view={view} profileId={goal.profileId} edit pin />;
}
