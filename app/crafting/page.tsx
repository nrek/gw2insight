import Link from "next/link";
import { CraftPlanActions, SaveCraftPlan } from "@/components/craft-plan-controls";
import { getDb } from "@/lib/db";
import { listInsightGoals } from "@/lib/insight/goals";
import { getActiveProfile } from "@/lib/session";

function stringParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value.trim() : "";
}

export default async function CraftingPlansPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const profile = await getActiveProfile();
  const title = stringParam(query.target) || stringParam(query.goal);
  const recipeId = stringParam(query.recipe) || null;
  const parsedQuantity = Number(stringParam(query.quantity));
  const quantity = Number.isSafeInteger(parsedQuantity) && parsedQuantity > 0 ? parsedQuantity : 1;
  const plans = profile
    ? listInsightGoals(getDb(), profile.id).filter(
        (goal) => goal.kind === "craft-plan" || goal.kind === "craft",
      )
    : [];
  const grouped = {
    active: plans.filter((plan) => planStatus(plan) === "active"),
    saved: plans.filter((plan) => planStatus(plan) === "saved"),
    completed: plans.filter((plan) => planStatus(plan) === "completed"),
  };

  return (
    <section className="mx-auto max-w-5xl">
      <p className="text-xs tracking-[0.18em] text-brass uppercase">Workshop</p>
      <h1 className="mt-2 font-display text-4xl text-paper">Crafting Plans</h1>
      <p className="mt-3 max-w-3xl text-fog">
        Save a quantity-aware work queue without simulating an in-game transaction. Active plans
        remain separate from paused and completed work.
      </p>

      <form className="mt-6 grid gap-3 rounded-xl border border-line bg-panel p-4 sm:grid-cols-[1fr_8rem_auto]">
        <label className="grid gap-1 text-sm text-mute">
          Output
          <input
            name="target"
            defaultValue={title}
            placeholder="Item or recipe name"
            className="rounded-md border border-line bg-ink px-3 py-2 text-paper"
          />
        </label>
        <label className="grid gap-1 text-sm text-mute">
          Quantity
          <input
            name="quantity"
            type="number"
            min="1"
            step="1"
            defaultValue={quantity}
            className="rounded-md border border-line bg-ink px-3 py-2 text-paper"
          />
        </label>
        {recipeId ? <input type="hidden" name="recipe" value={recipeId} /> : null}
        <button className="self-end rounded-md border border-brass px-4 py-2 text-brass">
          Preview
        </button>
      </form>

      {title ? (
        <article className="mt-4 rounded-xl border border-brass/60 bg-canopy p-5">
          <p className="text-xs tracking-wide text-brass uppercase">Plan preview</p>
          <h2 className="mt-1 font-display text-2xl text-paper">
            {quantity.toLocaleString()} × {title}
          </h2>
          <p className="mt-2 text-sm text-mute">
            Ingredient allocation and price depth will be recalculated from the next usable account
            snapshot. Saving this queue does not reserve or consume game items.
          </p>
          {profile ? (
            <div className="mt-4">
              <SaveCraftPlan title={title} quantity={quantity} recipeId={recipeId} />
            </div>
          ) : (
            <p className="mt-4 text-sm text-mute">Choose an account profile before saving.</p>
          )}
        </article>
      ) : null}

      {!profile ? (
        <p className="mt-6 rounded-xl border border-line bg-panel p-4 text-mute">
          Choose an account profile to load saved plans.
        </p>
      ) : plans.length === 0 && !title ? (
        <div className="mt-6 rounded-xl border border-line bg-panel p-6">
          <p className="text-paper">No crafting plans yet.</p>
          <div className="mt-3 flex flex-wrap gap-3 text-sm">
            <Link href="/disciplines" className="text-brass underline">
              Choose a discipline
            </Link>
            <Link href="/workshop" className="text-brass underline">
              Start from my materials
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-8 grid gap-8">
          <PlanGroup title="Active" plans={grouped.active} />
          <PlanGroup title="Saved" plans={grouped.saved} />
          <PlanGroup title="Completed" plans={grouped.completed} />
        </div>
      )}
    </section>
  );
}

type Plan = ReturnType<typeof listInsightGoals>[number];

function planStatus(plan: Plan) {
  const status = (plan.payload as { status?: unknown } | null)?.status;
  if (status === "saved" || status === "completed" || status === "archived") return status;
  return plan.pinned || plan.kind === "craft" ? "active" : "saved";
}

function PlanGroup({ title, plans }: { title: string; plans: Plan[] }) {
  return (
    <section>
      <h2 className="font-display text-2xl text-paper">{title}</h2>
      {plans.length === 0 ? (
        <p className="mt-2 text-sm text-mute">No {title.toLowerCase()} plans.</p>
      ) : (
        <div className="mt-3 grid gap-3">
          {plans.map((plan) => {
            const payload = plan.payload as {
              quantity?: unknown;
              summary?: unknown;
              status?: unknown;
            } | null;
            const quantity =
              typeof payload?.quantity === "number" ? payload.quantity.toLocaleString() : null;
            return (
              <article key={plan.id} className="rounded-xl border border-line bg-panel p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold text-paper">{plan.title}</h3>
                    <p className="mt-1 text-sm text-mute">
                      {quantity ? `Quantity ${quantity}` : "Quantity follows the saved request"} ·
                      recalculated {new Date(plan.updatedAt).toLocaleString()}
                    </p>
                    {typeof payload?.summary === "string" ? (
                      <p className="mt-2 text-sm text-paper">{payload.summary}</p>
                    ) : null}
                  </div>
                  <CraftPlanActions id={plan.id} status={planStatus(plan)} />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
