import assert from "node:assert/strict";
import test from "node:test";
import { FORGE_CATALOG, matchForge, type ForgeMatch } from "../lib/insight/forge";
import type { RefinementView } from "../lib/refinements";
import { wikiPageUrl } from "../lib/wiki";
import { buildWorkshopCards, eligibleCounts, reservePinned, sortWorkshop } from "../lib/workshop";

test("Workshop points Forge gifts and crafted outputs to their item wiki pages", () => {
  const cards = buildWorkshopCards({
    refinements: [
      refinement({
        recipeId: 1,
        outputName: "Darksteel Ingot",
        canMake: 1,
        ingredients: [{ id: 2, name: "Lump of Primordium", need: 1, owned: 1, short: 0 }],
      }),
    ],
    forge: matchForge(FORGE_CATALOG, new Map()),
    places: new Map(),
    coverageComplete: false,
  });
  const destinations = new Map(
    cards.map((card) => [card.title, card.wikiTitle && wikiPageUrl(card.wikiTitle)]),
  );
  assert.equal(
    destinations.get("Gift of Fortune"),
    "https://wiki.guildwars2.com/wiki/Gift_of_Fortune",
  );
  assert.equal(destinations.get("Gift of Magic"), "https://wiki.guildwars2.com/wiki/Gift_of_Magic");
  assert.equal(
    destinations.get("Darksteel Ingot"),
    "https://wiki.guildwars2.com/wiki/Darksteel_Ingot",
  );
  assert.equal(
    cards.find((card) => card.title === "Darksteel Ingot")?.note,
    "A storage source is missing from this snapshot.",
  );
});

test("Workshop does not link an unnamed crafting output to a made-up wiki page", () => {
  const cards = buildWorkshopCards({
    refinements: [
      refinement({
        recipeId: 1,
        outputName: "Item 101",
        canMake: 0,
        ingredients: [{ id: 2, name: "Ore", need: 2, owned: 1, short: 1 }],
      }),
    ],
    forge: [],
    places: new Map(),
    coverageComplete: true,
  });
  assert.equal(cards[0]?.wikiTitle, null);
});

test("two ready recipes share one stack and the second is not ready", () => {
  const ore = refinement({
    recipeId: 1,
    outputName: "Bronze Ingot",
    canMake: 1,
    ingredients: [{ id: 10, name: "Copper Ore", need: 10, owned: 10, short: 0 }],
  });
  const bolt = refinement({
    recipeId: 2,
    outputName: "Bronze Bolt",
    canMake: 1,
    ingredients: [{ id: 10, name: "Copper Ore", need: 10, owned: 10, short: 0 }],
  });
  const cards = buildWorkshopCards({
    refinements: [ore, bolt],
    forge: [],
    places: new Map(),
    coverageComplete: true,
  });
  const reserved = reservePinned(cards, new Map([[10, 10]]));
  assert.equal(reserved[0]?.status, "ready");
  assert.equal(reserved[1]?.status, "missing");
  assert.match(reserved[1]?.next ?? "", /already uses this stock/);
});

test("the same display name on two item ids does not share stock", () => {
  const first = refinement({
    recipeId: 3,
    outputName: "First",
    canMake: 1,
    ingredients: [{ id: 1, name: "Ore", need: 5, owned: 5, short: 0 }],
  });
  const second = refinement({
    recipeId: 4,
    outputName: "Second",
    canMake: 1,
    ingredients: [{ id: 2, name: "Ore", need: 5, owned: 5, short: 0 }],
  });
  const cards = buildWorkshopCards({
    refinements: [first, second],
    forge: [],
    places: new Map(),
    coverageComplete: true,
  });
  const reserved = reservePinned(cards, new Map([[1, 5]]));
  assert.equal(reserved.find((card) => card.id === "recipe:3")?.status, "ready");
  assert.equal(reserved.find((card) => card.id === "recipe:4")?.status, "missing");
});

test("a random forge result never becomes a guaranteed plan", () => {
  const cards = buildWorkshopCards({
    refinements: [],
    forge: [
      forgeMatch({
        id: "roll",
        name: "Mystery",
        random: true,
        outputName: null,
        outputItemId: null,
        state: "ready",
      }),
    ],
    places: new Map(),
    coverageComplete: true,
  });
  assert.equal(cards[0]?.status, "chance");
  assert.deepEqual(cards[0]?.consumes, []);
  const reserved = reservePinned(cards, new Map());
  assert.equal(reserved[0]?.status, "chance");
});

test("a forge promotion cannot fund itself from its own output", () => {
  const cards = buildWorkshopCards({
    refinements: [],
    forge: [
      forgeMatch({
        id: "promote",
        name: "Promote ore",
        random: false,
        outputName: "Platinum Ore",
        outputItemId: 50,
        state: "almost",
        slots: [{ itemId: 50, name: "Platinum Ore", count: 1, have: 0, short: 1 }],
      }),
    ],
    places: new Map(),
    coverageComplete: true,
  });
  assert.equal(cards[0]?.status, "missing");
  assert.match(cards[0]?.next ?? "", /seed/);
});

test("a character-bound stack on another character is not eligible", () => {
  const counts = eligibleCounts({
    characters: [
      {
        name: "Alt",
        bags: [{ inventory: [{ id: 9, count: 4, binding: "Character", bound_to: "Alt" }] }],
      },
    ],
    bank: [{ id: 9, count: 1 }],
    materials: [],
    shared: [],
    characterName: "Enwrek",
  });
  assert.equal(counts.counts.get(9), 1);
  assert.equal(counts.skippedCharacterBound, 4);
});

test("fewest steps orders a short forge after a one-step refine", () => {
  const refine = refinement({
    recipeId: 8,
    outputName: "Ingot",
    canMake: 0,
    ingredients: [{ id: 1, name: "Ore", need: 2, owned: 0, short: 2 }],
  });
  const cards = buildWorkshopCards({
    refinements: [refine],
    forge: [
      forgeMatch({
        id: "gift",
        name: "Gift",
        random: false,
        outputName: "Gift",
        outputItemId: 3,
        state: "almost",
        slots: [
          { itemId: 1, name: "A", count: 1, have: 0, short: 1 },
          { itemId: 2, name: "B", count: 1, have: 0, short: 1 },
        ],
      }),
    ],
    places: new Map(),
    coverageComplete: true,
  });
  const ordered = sortWorkshop(cards, "steps");
  assert.equal(ordered[0]?.id, "recipe:8");
});

function refinement(input: {
  recipeId: number;
  outputName: string;
  canMake: number;
  ingredients: Array<{ id: number; name: string; need: number; owned: number; short: number }>;
}): RefinementView {
  return {
    recipeId: input.recipeId,
    outputId: input.recipeId + 100,
    outputName: input.outputName,
    outputIcon: null,
    outputCount: 1,
    canMake: input.canMake,
    usesShard: false,
    kind: "refinement",
    ingredients: input.ingredients.map((row) => ({ ...row, icon: null })),
  };
}

function forgeMatch(input: {
  id: string;
  name: string;
  random: boolean;
  outputName: string | null;
  outputItemId: number | null;
  state: ForgeMatch["state"];
  slots?: ForgeMatch["slots"];
}): ForgeMatch {
  const slots = input.slots ?? [];
  return {
    recipe: {
      id: input.id,
      name: input.name,
      outputItemId: input.outputItemId,
      outputName: input.outputName,
      random: input.random,
      slots,
      restriction: null,
      source: "fixture",
      verifiedOn: "2026-12-07",
    },
    state: input.state,
    missingSlots: slots.filter((slot) => slot.short > 0).length,
    missingUnits: slots.reduce((sum, slot) => sum + slot.short, 0),
    slots,
    chain: null,
  };
}
