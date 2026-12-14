"use client";

import { useEffect, useState } from "react";
import type { findGoalRecipes, GoalRecipe } from "@/lib/insight/discipline-goals";

type Results = ReturnType<typeof findGoalRecipes>;
type StationRatings = {
  character: string;
  discipline: string;
  rating: number;
  active?: boolean | null;
}[];
const fieldClass = "rounded-md border border-line bg-ink px-3 py-2";

export function DisciplineGoalFields({
  character,
  characters,
  discipline,
  disciplines,
  showAll,
  item,
  itemIntent,
  initial,
  ratings,
  knownRecipeIds,
}: {
  character: string;
  characters: string[];
  discipline: string;
  disciplines: readonly string[];
  showAll: boolean;
  item: GoalRecipe | null;
  itemIntent: boolean;
  initial: Results;
  ratings: StationRatings;
  knownRecipeIds: number[];
}) {
  const [actor, setActor] = useState(character);
  const [station, setStation] = useState(discipline);
  const [intent, setIntent] = useState(itemIntent ? "item" : "level");
  const [selected, setSelected] = useState(item);
  const [query, setQuery] = useState("");
  const [loaded, setLoaded] = useState<{ key: string; result: Results }>();
  const [failedKey, setFailedKey] = useState<string>();
  function optionsFor(name: string) {
    const rows = ratings.filter((r) => r.character === name);
    const active = disciplines.filter((d) =>
      rows.some((r) => r.discipline === d && r.active === true),
    );
    const rest = disciplines.filter(
      (d) =>
        !active.includes(d) &&
        (showAll || !rows.some((r) => r.discipline === d && r.active === false)),
    );
    return { active, rest };
  }
  const { active, rest } = optionsFor(actor);
  const rating =
    ratings.find((r) => r.character === actor && r.discipline === station)?.rating ?? null;
  const lookup = new URLSearchParams({
    discipline: station,
    rating: String(rating ?? 0),
    q: query.trim(),
  }).toString();
  const matches =
    loaded?.key === lookup
      ? loaded.result
      : station === discipline && actor === character && !query.trim()
        ? initial
        : null;

  useEffect(() => {
    if (intent !== "item") return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const response = await fetch(`/api/insight/recipes?${lookup}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("Recipe search unavailable");
        const result = (await response.json()) as Results;
        if (controller.signal.aborted) return;
        setLoaded({ key: lookup, result });
        setFailedKey(undefined);
        if (result.coverage === "loading") timer = setTimeout(read, 5000);
      } catch {
        if (!controller.signal.aborted) setFailedKey(lookup);
      }
    }
    timer = setTimeout(read, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [intent, lookup]);

  const options = matches?.recipes ?? [];
  const visible =
    selected && !options.some((recipe) => recipe.id === selected.id)
      ? [selected, ...options]
      : options;
  const counts = new Map<string, number>();
  for (const recipe of visible) counts.set(recipe.name, (counts.get(recipe.name) ?? 0) + 1);
  const known = actor === character ? new Set(knownRecipeIds) : new Set<number>();
  const group = (recipe: GoalRecipe) =>
    rating === null
      ? "Recipes"
      : recipe.minRating > rating
        ? "Higher rating"
        : recipe.unlock === "automatic" || known.has(recipe.id)
          ? "At your rating · learned or automatic"
          : "At your rating · check unlock";
  const groups = new Map<string, GoalRecipe[]>();
  for (const recipe of visible) {
    const label = group(recipe);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(recipe);
  }
  const sectionOrder = [
    "At your rating · learned or automatic",
    "At your rating · check unlock",
    "Higher rating",
    "Recipes",
  ];

  return (
    <>
      <label className="grid gap-1">
        Character
        <select
          name="character"
          value={actor}
          onChange={(event) => {
            const next = event.target.value;
            const options = optionsFor(next);
            setActor(next);
            setStation(
              options.active.includes(station)
                ? station
                : (options.active[0] ?? options.rest[0] ?? station),
            );
            setSelected(null);
            setQuery("");
          }}
          className={fieldClass}
        >
          {!characters.includes(actor) ? (
            <option value={actor}>{actor || "No synced character"}</option>
          ) : null}
          {characters.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1">
        Discipline
        <select
          name="discipline"
          value={station}
          onChange={(event) => {
            setStation(event.target.value);
            setSelected(null);
            setQuery("");
          }}
          className={fieldClass}
        >
          {active.length > 0 && (
            <optgroup label="Active disciplines">
              {active.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </optgroup>
          )}
          {!active.includes(station) && !rest.includes(station) && (
            <option value={station}>{station} (inactive)</option>
          )}
          {rest.length > 0 && (
            <optgroup label="Other disciplines">
              {rest.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <label className="grid gap-1">
        Goal
        <select
          value={intent}
          onChange={(event) => setIntent(event.target.value)}
          className={fieldClass}
        >
          <option value="level">Level the discipline</option>
          <option value="item">Make or obtain an item</option>
        </select>
      </label>
      {intent === "level" ? (
        <input type="hidden" name="item" value="0" />
      ) : (
        <div className="grid min-w-0 gap-2">
          <label className="grid gap-1">
            Search {station} recipes
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              maxLength={100}
              placeholder="Item name or recipe ID"
              className={fieldClass}
            />
          </label>
          <label className="grid min-w-0 gap-1">
            Recipe
            <select
              name="item"
              required
              value={selected?.id ?? ""}
              onChange={(event) => {
                setSelected(
                  visible.find((recipe) => recipe.id === Number(event.target.value)) ?? null,
                );
              }}
              className={fieldClass}
            >
              <option value="">Choose a recipe</option>
              {sectionOrder.map((label) =>
                groups.has(label) ? (
                  <optgroup key={label} label={label}>
                    {groups.get(label)!.map((recipe) => (
                      <option key={recipe.id} value={recipe.id}>
                        {recipe.name} · rating {recipe.minRating}
                        {recipe.unlock === "recipe-sheet" && !known.has(recipe.id)
                          ? " · recipe unlock"
                          : ""}
                        {(counts.get(recipe.name) ?? 0) > 1 ? ` · #${recipe.id}` : ""}
                      </option>
                    ))}
                  </optgroup>
                ) : null,
              )}
            </select>
          </label>
          {selected ? (
            <p className="text-xs text-mute">
              {selected.type.replace(/([a-z])([A-Z])/g, "$1 $2")} · makes {selected.outputCount} per
              craft. Quantity is units of the item.
            </p>
          ) : null}
          <p role="status" className="text-xs text-mute">
            {failedKey === lookup
              ? "Recipe search is unavailable. Try changing the search or reloading."
              : !matches
                ? "Looking up recipes…"
                : matches.coverage === "loading"
                  ? "The public catalog is indexing. Showing verified starter recipes for now."
                  : matches.coverage === "unavailable"
                    ? "The public catalog could not be refreshed. Showing verified starter recipes."
                    : !options.length
                      ? `No verified ${station} recipes match this search.`
                      : matches.more
                        ? "Showing the first 40 recipes. Search by name or recipe ID to narrow the list."
                        : ""}
          </p>
        </div>
      )}
    </>
  );
}
