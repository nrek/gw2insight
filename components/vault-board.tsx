import { FieldIcon } from "./field-art";
import { SIM_PREFIX } from "@/lib/constants";
import { StepGuide } from "./step-guide";
import { vaultSteps } from "@/lib/guide";
import { VaultCountdown } from "@/components/vault-countdown";
import { VaultExtras } from "@/components/vault-extras";
import { ASTRAL_ACCLAIM_ICON, VAULT_COMPLETE_AT, type VaultObjective } from "@/lib/vault";

export type VaultLane = {
  observed?: number;
  status: "ready" | "missing" | "expired" | "error";
  error: string | null;
  objectives: VaultObjective[];
  completed: number | null;
};

export function VaultBoard({
  compact = false,
  columns = false,
  profileId,
  daily,
  weekly,
  hasApiKey,
  initialNow,
}: {
  compact?: boolean;
  columns?: boolean;
  profileId?: string;
  daily: VaultLane;
  weekly: VaultLane;
  hasApiKey: boolean;
  initialNow: number;
}) {
  return (
    <section className={compact ? "ty-bulletin" : "app-panel p-4"}>
      {compact && <p className="ty-label">Daily bulletin</p>}
      <h2 className="font-display text-3xl text-paper">Wizard&apos;s Vault</h2>
      {!hasApiKey && !profileId?.startsWith(SIM_PREFIX) ? (
        <p className="mt-3 text-sm text-mute">Add an ArenaNet key to load these.</p>
      ) : null}
      <div className={columns ? "grid gap-x-6 @min-[42rem]/workspace:grid-cols-2" : undefined}>
        {(columns ? (["weekly", "daily"] as const) : (["daily", "weekly"] as const)).map(
          (period) => (
            <VaultGroup
              key={period}
              compact={compact}
              profileId={profileId}
              title={period === "weekly" ? "Weekly" : "Daily"}
              period={period}
              lane={period === "weekly" ? weekly : daily}
              hasApiKey={hasApiKey}
              initialNow={initialNow}
            />
          ),
        )}
      </div>
    </section>
  );
}

function VaultGroup({
  compact,
  profileId,
  title,
  period,
  lane,
  hasApiKey,
  initialNow,
}: {
  profileId?: string;
  compact: boolean;
  title: string;
  period: "daily" | "weekly";
  lane: VaultLane;
  hasApiKey: boolean;
  initialNow: number;
}) {
  const target = VAULT_COMPLETE_AT[period];
  const completed =
    lane.status === "ready" && lane.completed !== null && Number.isFinite(lane.completed)
      ? Math.min(target, Math.max(0, Math.trunc(lane.completed)))
      : null;
  const percent = completed === null ? null : Math.round((completed / target) * 100);
  const done = completed === target;
  const content = (
    <>
      {lane.error ? <p className="mt-2 text-sm text-bad">{lane.error}</p> : null}
      {hasApiKey && lane.status === "missing" && !lane.error ? (
        <p className="mt-2 text-sm text-mute">{title} quests appear after the first sync.</p>
      ) : null}
      {lane.status === "expired" ? (
        <p className="mt-2 text-sm text-paper">
          {title === "Daily" ? "The previous dailies expired." : "The previous weeklies expired."}{" "}
          The new set loads on the next sync.
        </p>
      ) : null}
      {lane.status === "ready" && !done && lane.objectives.length === 0 ? (
        <p className="mt-2 text-sm text-paper">{title} vault is clear.</p>
      ) : null}
      {profileId && !done && completed !== null && !lane.error && (
        <StepGuide
          scope={JSON.stringify([profileId, "vault", period])}
          steps={vaultSteps(period, new Date(initialNow), completed, lane.objectives)}
          observed={lane.observed}
          finish="Check the chest in game and sync for account credit."
        />
      )}
      {lane.objectives.length > 0 ? (
        done ? (
          <VaultExtras period={period} count={lane.objectives.length}>
            <ObjectiveList objectives={lane.objectives} />
          </VaultExtras>
        ) : (
          <ObjectiveList objectives={lane.objectives} />
        )
      ) : null}
    </>
  );
  if (compact)
    return (
      <details>
        <summary>
          <FieldIcon name={done ? "done" : "mastery"} />
          <strong>{title}</strong>
          <span>{completed === null ? "—" : completed + "/" + target}</span>
          <span>
            {done
              ? "✓ Complete"
              : completed === null
                ? lane.status === "expired"
                  ? "Reset"
                  : "Unavailable"
                : "In progress"}
          </span>
          <VaultCountdown period={period} initialNow={initialNow} />
        </summary>
        {content}
      </details>
    );
  return (
    <div className="mt-4 min-w-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-xs tracking-[0.16em] text-brass uppercase">{title}</h3>
        {percent !== null ? (
          <div className="flex items-center gap-2">
            <div
              role="progressbar"
              aria-label={`Wizard's Vault ${title} Completion Chest`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-valuetext={`${completed} of ${target} objectives, ${percent}%`}
              className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-line"
            >
              <div
                className="h-full rounded-full bg-[var(--color-brass)]"
                style={{ width: `${percent}%` }}
              />
            </div>
            <span aria-hidden className="text-xs text-fog tabular-nums">
              {completed}/{target} · {percent}%
            </span>
          </div>
        ) : (
          <span className="text-xs text-mute">Progress unavailable</span>
        )}
      </div>
      {done ? (
        <div className="mt-2 flex items-center gap-3">
          <img
            src={ASTRAL_ACCLAIM_ICON}
            alt=""
            width={40}
            height={40}
            className="h-10 w-10 shrink-0"
          />
          <div>
            <p className="text-[15px] text-paper">Completed!</p>
            <VaultCountdown period={period} initialNow={initialNow} />
          </div>
        </div>
      ) : (
        <div className="mt-1">
          <VaultCountdown period={period} initialNow={initialNow} />
        </div>
      )}
      {content}
    </div>
  );
}

function ObjectiveList({ objectives }: { objectives: VaultObjective[] }) {
  return (
    <ul className="mt-2 divide-y divide-line border-y border-line">
      {objectives.map((objective) => (
        <li key={objective.id} className="py-2">
          <p className="text-[15px] text-paper">{objective.title}</p>
          <p className="text-sm text-mute">
            {objective.ready
              ? "Ready to claim"
              : `${objective.progressCurrent} of ${objective.progressComplete}`}
            {objective.track ? ` · ${objective.track}` : ""}
            {objective.acclaim > 0 ? ` · ${objective.acclaim} acclaim` : ""}
          </p>
        </li>
      ))}
    </ul>
  );
}
