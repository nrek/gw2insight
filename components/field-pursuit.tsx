import { pursuitAction } from "@/lib/today-stories";
import Link from "next/link";
import type { DatabaseSync } from "node:sqlite";
import type { GoalView } from "@/lib/goals";
import type { TodayItem } from "@/lib/today-inference";
import { FieldIcon, FieldArt } from "./field-art";
import { batchCatalog, savedCraftView } from "./craft-batch";

import { goalDestination } from "@/lib/today-candidates";
import { RefreshAccount } from "./today-layout";
import { activityScene, stepPercent } from "@/lib/field";

function StepProgress({ completed, total }: { completed: number; total: number }) {
  const percent = stepPercent(completed, total);
  if (percent === null) return null;
  return (
    <div className="field-progress">
      <span
        role="progressbar"
        aria-label="Checklist steps"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={completed}
      >
        <span style={{ width: percent + "%" }} />
        {total <= 12 &&
          Array.from({ length: total - 1 }, (_, i) => (
            <i key={i} style={{ left: ((i + 1) * 100) / total + "%" }} />
          ))}
      </span>
      {completed} of {total} steps
    </div>
  );
}

export async function FieldPursuit({
  db,
  goal,
  task,
  lead = false,
  connected = true,
  simulated = false,
  paused = false,
  lastSync,
}: {
  db: DatabaseSync;
  goal: GoalView | null;
  task?: TodayItem;
  lead?: boolean;
  connected?: boolean;
  simulated?: boolean;
  paused?: boolean;
  lastSync?: string | null;
}) {
  const href = goal ? goalDestination(goal).href : (task?.destination.href ?? "/explore");
  const label = goal
    ? goal.discipline
      ? "Full crafting plan"
      : goalDestination(goal).label
    : (task?.destination.label ?? "Choose a pursuit");
  let action =
    goal?.pauseReason ??
    task?.blocker?.resolution ??
    task?.action ??
    goal?.liveAdvice?.next ??
    goal?.steps.find((s) => !s.done)?.title ??
    (goal ? "Review your saved goal." : null) ??
    "Explore goals and add one to your Hit List.";
  let stale = Boolean(
    goal?.pauseReason?.startsWith("Refresh ") || task?.evidence.some((e) => e.state === "stale"),
  );
  let permission = task?.evidence.some((e) => e.state === "missing-permission");
  let icon: string | null = null;
  const active = goal;
  const titleId = "pursuit-" + (goal?.id ?? "title");
  if (!active?.pauseReason && active?.discipline && active.targetRating && active.characterName) {
    const view = await savedCraftView(db, active);
    const batch = view?.plan.primary;
    const issue = batch ? batch.blocker : view?.plan.blocked.find((b) => b.blocker)?.blocker;
    const step = batch?.actions.find((a) => a.tag !== "Owned");
    permission ||= view?.coverage.some((c) => c.state === "unauthorized");
    if (view?.changed || !view || view.coverage.some((c) => c.state === "stale")) {
      stale = true;
      action = "Refresh your crafting data to verify the next step.";
    } else if (step) {
      action = `${step.tag} ${step.count} × ${step.name}`;
      if (step.itemId) icon = (await batchCatalog(db, view)).get(step.itemId)?.icon ?? null;
    } else if (issue && !batch?.fulfilled) {
      action = `Needed: ${issue.count} × ${issue.name}`;
      if (issue.itemId) icon = (await batchCatalog(db, view)).get(issue.itemId)?.icon ?? null;
    } else {
      action = view.plan.message;
    }
  }
  const explanation = goal?.facetId?.startsWith("weapon-") ? "" : task?.explanation;
  const weapon = goal?.facetId?.startsWith("weapon-");
  const facet = goal?.facetId ?? "";
  const mount =
    /mount|griffon|raptor|skyscale|jackal|springer|skimmer|roller-beetle|warclaw|siege-turtle/i.test(
      facet || goal?.title || "",
    );
  const category = goal?.discipline
    ? "Crafting"
    : weapon
      ? "Legendary weapons"
      : mount
        ? "Mounts"
        : "Hit List";
  const scene =
    activityScene(facet) ??
    (goal?.discipline ? "forge" : weapon ? "crystal" : mount ? "mount" : undefined);
  const primary = pursuitAction({ connected, simulated, permission: !!permission, stale });
  const connect = primary === "connect";
  const refresh = primary === "refresh";
  const extra =
    explanation || task?.conflictsWith.length || task?.window?.endsAt || task?.uncertainty;
  return (
    <article className={lead ? "ty-lead" : "ty-story"} aria-labelledby={titleId}>
      <div>
        <p className="ty-label">{lead ? (goal ? "Active pursuit" : "Your Hit List") : category}</p>
        <h2 id={titleId}>{goal?.title ?? "Choose your next goal"}</h2>
        <p className="ty-step">
          {icon && <img width={32} height={32} src={icon} alt="" />}
          {goal && connect
            ? "Sync is unavailable. Check your account connection and permissions."
            : action}
        </p>
        {lead && active && !active.liveAdvice && active.steps.length > 0 ? (
          <StepProgress
            completed={active.steps.filter((s) => s.done).length}
            total={active.steps.length}
          />
        ) : lead && task?.progress && task.progress.total > 0 ? (
          <p>
            {task.progress.completed} of {task.progress.total} {task.remaining.unit}
          </p>
        ) : null}
        {goal && (task?.scope === "account" || (!task && !goal.characterName)) && (
          <small>Account-wide</small>
        )}
        {stale && lastSync && (
          <small>Last sync {new Date(lastSync).toISOString().slice(11, 16)} UTC</small>
        )}
        <div className="ty-links">
          {lead && goal && refresh && <RefreshAccount />}
          {lead && goal && connect && (
            <Link className="ty-primary" href="/settings">
              {connected ? "Review permissions" : "Connect account"}
            </Link>
          )}
          <Link
            href={href}
            className={lead && (!goal || (!refresh && !connect)) ? "ty-primary" : undefined}
          >
            {goal ? label : "Browse goals"} <FieldIcon name="arrow" />
          </Link>
          {!goal && paused && <Link href="/lists">Review paused goals</Link>}
        </div>
        {task && extra ? (
          <details>
            <summary>Details</summary>
            {explanation && <p>{explanation}</p>}
            {weapon && <p>{task.evidence.find((e) => e.id === "explore-progress")?.detail}</p>}
            {task.uncertainty && <p>{task.uncertainty}</p>}
            {task.conflictsWith.length > 0 && (
              <p>Shared resources with {task.conflictsWith.join(", ")}</p>
            )}
            {task.window?.endsAt && <p>Deadline {new Date(task.window.endsAt).toUTCString()}</p>}
          </details>
        ) : null}
      </div>
      {lead ? (
        <FieldArt
          responsive
          name={goal?.discipline ? "traveler" : (scene ?? "traveler")}
          slot="lead"
        />
      ) : scene ? (
        <FieldArt responsive name={scene} slot="card" />
      ) : null}
    </article>
  );
}
