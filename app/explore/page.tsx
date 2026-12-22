import { MobilePageTitle } from "@/components/page-title";
import { ExploreBoard, type ExploreBoardItem } from "@/components/explore-board";
import type { ExploreGoal } from "@/components/explore-card";
import { getDb } from "@/lib/db";
import { listFacets, permissionBlock } from "@/lib/explore";
import { pinnedCraftFacets } from "@/lib/insight/craft-goals";
import { listGoals } from "@/lib/goals";
import { exploreGoalFrom } from "@/lib/hit-goal";
import {
  evaluateExploreForProfile,
  exploreRecommendations,
  facetForRecommendation,
  type ExploreBoard as Board,
  type Recommendation,
} from "@/lib/recommendations";
import { getActiveProfile } from "@/lib/session";

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ weapons?: string; completed?: string }>;
}) {
  const weaponsOnly = (await searchParams).weapons === "1";
  const active = await getActiveProfile();
  const db = getDb();
  const board = active
    ? evaluateExploreForProfile(db, active.id)
    : exploreRecommendations({
        characterName: null,
        armorsmith: { value: null, reason: "Choose a profile first." },
        recipeIds: [],
        owned: { inventory: "missing", counts: new Map() },
        vaultDaily: null,
        vaultWeekly: null,
        permissions: [],
      });
  const showDone = (await searchParams).completed === "1";
  const hasDone = board.browse.some((item) => item.progress === "done");
  if (!showDone) board.browse = board.browse.filter((item) => item.progress !== "done");
  const facets = facetsOnBoard(board);
  const saved = active ? listGoals(db, active.id) : [];
  const goals: Record<string, ExploreGoal> = {};
  for (const goal of saved) {
    const view: ExploreGoal = await exploreGoalFrom(db, goal);
    if (goal.facetId) goals[goal.facetId] = view;
    if (goal.discipline === "Armorsmith" && goal.targetRating === 400)
      goals["craft-armorsmith-400"] = view;
  }
  const permissions = active?.permissions ?? [];
  const blocked = Object.fromEntries(
    facets.map((facet) => [facet.id, permissionBlock(permissions, facet.permission)]),
  );

  return (
    <section>
      <MobilePageTitle>Explore Goals</MobilePageTitle>
      <p className="max-w-2xl text-fog">
        <a className="text-brass underline" href={weaponsOnly ? "/explore" : "/explore?weapons=1"}>
          {weaponsOnly ? "Show all goals" : "Legendary weapons only"}
        </a>
        {hasDone && (
          <a
            className="ml-4 text-brass underline"
            href={
              "/explore?completed=" + (showDone ? "0" : "1") + (weaponsOnly ? "&weapons=1" : "")
            }
          >
            {showDone ? "Hide completed" : "Show completed"}
          </a>
        )}
      </p>
      <div className="mt-4">
        <ExploreBoard
          key={String(weaponsOnly)}
          sections={
            weaponsOnly
              ? [
                  {
                    title: "Legendary weapons",
                    items: [...board.inProgress, ...board.worthStarting, ...board.browse].filter(
                      (item) => item.facetId.startsWith("weapon-"),
                    ),
                  },
                ]
              : sections(board)
          }
          facets={facets}
          goals={goals}
          pinnedFacets={active ? pinnedCraftFacets(db, active.id) : []}
          blocked={blocked}
        />
      </div>
    </section>
  );
}

function facetsOnBoard(board: Board) {
  const known = new Set(listFacets().map((facet) => facet.id));
  const extra = [...board.inProgress, ...board.worthStarting, ...board.browse]
    .filter((item) => !known.has(item.facetId))
    .map((item) => facetForRecommendation(item as Recommendation));
  return [...listFacets(), ...extra];
}

function sections(board: Board) {
  const rows: { title: string; items: ExploreBoardItem[] }[] = [];
  if (board.inProgress.length > 0) rows.push({ title: "In progress", items: board.inProgress });
  if (board.worthStarting.length > 0)
    rows.push({ title: "Worth starting", items: board.worthStarting });
  rows.push({ title: "Browse all", items: board.browse });
  return rows;
}
