import Link from "next/link";
import type { DatabaseSync } from "node:sqlite";
import type { GoalView } from "@/lib/goals";
import type { TodayItem } from "@/lib/today-inference";
import type { RosterChoice } from "./character-picker";
import { FieldIcon, FieldArt } from "./field-art";
import { batchCatalog, savedCraftView } from "./craft-batch";

import { craftHref } from "@/lib/insight/craft-goals";
import { stepPercent } from "@/lib/field";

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
  character,
}: {
  db: DatabaseSync;
  goal: GoalView | null;
  task?: TodayItem;
  character?: RosterChoice;
}) {
  let href = task?.destination.href ?? "/explore";
  let label = task?.destination.label ?? "Choose a pursuit";
  let action =
    task?.blocker?.resolution ?? task?.action ?? "Explore goals and add one to your Hit List.";
  let icon: string | null = null;
  const active = goal && task?.goalId === goal.id ? goal : null;
  if (active?.discipline && active.targetRating && active.characterName) {
    const view = await savedCraftView(db, active);
    const batch = view?.plan.primary;
    const issue = batch ? batch.blocker : view?.plan.blocked.find((b) => b.blocker)?.blocker;
    const step = batch?.actions.find((a) => a.tag !== "Owned");
    if (view?.changed || !view || view.coverage.some((c) => c.state === "stale")) {
      action = "Refresh your crafting data to verify the next step.";
      href = "/settings";
      label = "Review sync";
    } else if (issue && !batch?.fulfilled) {
      action = `Needed: ${issue.count} × ${issue.name}`;
      href = craftHref(view.input.request);
      label = "Review materials";
      if (issue.itemId) icon = (await batchCatalog(db, view)).get(issue.itemId)?.icon ?? null;
    } else if (!batch || batch.fulfilled) {
      action = "Review the current discipline rating and available recipes.";
      href = craftHref(view.input.request);
      label = "Open Disciplines";
    } else if (step) {
      action = `${step.tag} ${step.count} × ${step.name}`;
      if (step.itemId) icon = (await batchCatalog(db, view)).get(step.itemId)?.icon ?? null;
    }
  }
  return (
    <section className="field-pursuit" aria-labelledby="pursuit-title">
      <div>
        {character && (
          <p className="field-actor">
            <FieldIcon name="compass" />
            <strong>{character.name}</strong> ·{" "}
            {character.level != null ? `Level ${character.level} ` : ""}
            {character.profession}
          </p>
        )}
        <p className="field-kicker">{task ? "Active pursuit" : "Your Hit List"}</p>
        <h2 id="pursuit-title">{task?.title ?? "Choose your next goal"}</h2>
        <div className="field-step">
          {icon && (
            <span className="field-frame">
              <img width={60} height={60} src={icon} alt="" />
            </span>
          )}
          <span>{action}</span>
        </div>
        {active && !active.liveAdvice && active.steps.length > 0 ? (
          <StepProgress
            completed={active.steps.filter((s) => s.done).length}
            total={active.steps.length}
          />
        ) : task?.progress && task.progress.total > 0 ? (
          <p>
            {task.progress.completed} of {task.progress.total} {task.remaining.unit}
          </p>
        ) : null}
        {task?.destination.href.startsWith("/explore/weapon-") && (
          <p>{task.evidence.find((e) => e.id === "explore-progress")?.detail}</p>
        )}
        {task?.scope === "account" && <small>Account-wide</small>}
        {task?.uncertainty && <p>{task.uncertainty}</p>}
        <div className="field-links">
          <Link href={href} className="fg-action">
            {label}
            <FieldIcon name="arrow" />
          </Link>
          <Link href="/explore?weapons=1" className="text-sm underline">
            Choose a legendary weapon
          </Link>
          {task && (
            <details className="field-evidence">
              <summary>Why this pursuit?</summary>
              <p>{task.explanation}</p>
              {task.evidence
                .filter((e) => !task.explanation.includes(e.detail))
                .map((e) => (
                  <p key={e.id}>
                    {e.label} · {e.detail}
                  </p>
                ))}
              {task.conflictsWith.length > 0 && (
                <p>Shared resources with {task.conflictsWith.join(", ")}</p>
              )}
              {task.window?.endsAt && <p>Deadline {new Date(task.window.endsAt).toUTCString()}</p>}
            </details>
          )}
        </div>
      </div>
      <FieldArt name="traveler" slot="lead" />
    </section>
  );
}
