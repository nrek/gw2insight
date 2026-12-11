import { notFound } from "next/navigation";
import { GoalSection, ShortageBody } from "@/components/goal-lists";
import { getDb } from "@/lib/db";
import { descriptionsFor, goalValues } from "@/lib/item-card";
import { readGoal } from "@/lib/goals";
import { armorsmithNeeds, ownedForProfile } from "@/lib/needs";
import { getActiveProfile } from "@/lib/session";

export default async function ShoppingPage({ params }: { params: Promise<{ goalId: string }> }) {
  const { goalId } = await params;
  const active = await getActiveProfile();
  const goal = readGoal(getDb(), goalId);
  if (!active || !goal || goal.profileId !== active.id) notFound();

  const db = getDb();
  const owned = ownedForProfile(db, active.id);
  const list = armorsmithNeeds({
    discipline: goal.discipline,
    fromRating: goal.currentRating,
    toRating: goal.targetRating,
    owned: owned.inventory === "missing" ? null : owned.counts,
    inventory: owned.inventory,
  });

  const ids = list.rows.map((row) => row.itemId);
  const values = await goalValues(db, ids);
  const descriptions = descriptionsFor(db, ids);

  return (
    <GoalSection profileName={active.name} title="Shopping list">
      <ShortageBody
        goalTitle={goal.title}
        list={list}
        values={values}
        descriptions={descriptions}
      />
    </GoalSection>
  );
}
