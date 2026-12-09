import { notFound } from "next/navigation";
import { GoalSection, RecipeBody } from "@/components/goal-lists";
import { getDb } from "@/lib/db";
import { descriptionsFor, goalValues } from "@/lib/item-card";
import { readGoal } from "@/lib/goals";
import { armorsmithChecklist } from "@/lib/needs";
import { getActiveProfile } from "@/lib/session";

export default async function RecipesPage({ params }: { params: Promise<{ goalId: string }> }) {
  const { goalId } = await params;
  const active = await getActiveProfile();
  const goal = readGoal(getDb(), goalId);
  if (!active || !goal || goal.profileId !== active.id) notFound();

  const db = getDb();
  const list = armorsmithChecklist({
    discipline: goal.discipline,
    fromRating: goal.currentRating,
    toRating: goal.targetRating,
  });
  const ids = list.rows.map((row) => row.itemId);
  const values = await goalValues(db, ids);
  const descriptions = descriptionsFor(db, ids);

  return (
    <GoalSection profileName={active.name} title="Recipe checklist">
      <RecipeBody goalTitle={goal.title} list={list} values={values} descriptions={descriptions} />
    </GoalSection>
  );
}
