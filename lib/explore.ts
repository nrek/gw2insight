export type ExploreStep = {
  objectiveIndex?: number;
  group: string;
  title: string;
  detail: string;
};

export type ExploreFacet = {
  id: string;
  group: string;
  name: string;
  summary: string;
  benefit: string;
  next: string;
  permission: string | null;
  prompt: string | null;
  steps: ExploreStep[];
};

const MANUAL = {
  confirm: {
    group: "Do now",
    title: "Confirm it is still open",
    detail: "This app does not sync this progress yet.",
  },
  note: {
    group: "Get next",
    title: "Note what is still missing",
    detail: "Write the requirement you see in game.",
  },
  finish: {
    group: "Blocked",
    title: "Finish the next contribution",
    detail: "Check this off when that part is done.",
  },
} as const;

function manual(
  id: string,
  group: string,
  name: string,
  summary: string,
  benefit: string,
  next: string,
): ExploreFacet {
  return {
    id,
    group,
    name,
    summary,
    benefit,
    next,
    permission: null,
    prompt: null,
    steps: [MANUAL.confirm, MANUAL.note, MANUAL.finish],
  };
}

const FACETS: ExploreFacet[] = [
  manual(
    "builds-note",
    "Character builds and gear",
    "Write down a build",
    "A place to track a build you already chose.",
    "A note for this character. It does not compare gear.",
    "Name the build and the next piece you still need.",
  ),
  {
    id: "craft-armorsmith-400",
    group: "Crafting",
    name: "Armorsmith to 400",
    summary: "The armorsmith route this app can already turn into a material list.",
    benefit: "Raises Armorsmith. Needs, shopping, and the recipe checklist use that route.",
    next: "Craft the next recipe on the checklist.",
    permission: null,
    prompt: "Armorsmith to 400",
    steps: [],
  },
  manual(
    "mastery-note",
    "Masteries",
    "Train a mastery",
    "Track one mastery line you want to finish.",
    "Mastery points and experience are not synced yet.",
    "Name the mastery and the point you still need.",
  ),
  manual(
    "mounts-note",
    "Mounts",
    "Unlock or train a mount",
    "Track a mount unlock or mastery checkpoint with the route you verified in game.",
    "Mount unlock progress is not exposed consistently enough to infer completion.",
    "Name the mount and the next verified requirement.",
  ),
  manual(
    "story-note",
    "Story and maps",
    "Finish a story chapter",
    "Track a chapter or a map you are working through.",
    "Story progress is not synced yet.",
    "Name the chapter and the next instance.",
  ),
  manual(
    "achievement-note",
    "Achievements and collections",
    "Finish a collection",
    "Track a collection by hand. A near-complete one in the snapshot is listed on its own.",
    "The whole account, once a collection is credited. This card is the manual note.",
    "Name the collection and the next missing piece.",
  ),
  manual(
    "legendary-note",
    "Legendaries",
    "Work on a legendary",
    "Search Explore for a legendary weapon by name or type to track its recipe.",
    "Use this manual goal for other legendary projects.",
    "Name the legendary and the next gift or collection.",
  ),
  manual(
    "wardrobe-note",
    "Wardrobe and unlocks",
    "Unlock a skin",
    "Track a wardrobe unlock.",
    "Unlocks a skin. Wardrobe data is not synced yet.",
    "Name the skin and where it comes from.",
  ),
  {
    id: "guild-treasure-trove",
    group: "Guild progression",
    name: "Treasure Trove",
    summary: "A guild upgrade that raises the guild gold cap.",
    benefit: "Benefits your guild. It raises how much gold the guild can hold.",
    next: "Contribute the influence or favor shown in the guild panel. That cost is not synced.",
    permission: "guilds",
    prompt: null,
    steps: [
      {
        group: "Do now",
        title: "Confirm Treasure Trove is still locked",
        detail: "Guild progress is not synced yet. Look in the guild panel.",
      },
      {
        group: "Get next",
        title: "Note the influence or favor still required",
        detail: "Write the cost you see. This app does not invent that number.",
      },
      {
        group: "Blocked",
        title: "Make the contribution",
        detail: "The higher gold cap applies to the whole guild once the upgrade finishes.",
      },
    ],
  },
  {
    id: "guild-banquet",
    group: "Guild progression",
    name: "Guild Banquet",
    summary: "A guild hall decoration that can be activated for nearby members.",
    benefit:
      "Benefits your guild. Activating a banquet grants nourishment to members nearby in the guild hall.",
    next: "Unlock the decoration, then a member with permission activates a banquet.",
    permission: "guilds",
    prompt: null,
    steps: [
      {
        group: "Do now",
        title: "Confirm the banquet decoration is still locked",
        detail: "Guild progress is not synced yet. Look in the guild panel.",
      },
      {
        group: "Get next",
        title: "Note the influence or favor still required",
        detail: "Write the cost you see. This app does not invent that number.",
      },
      {
        group: "Blocked",
        title: "Activate a banquet in the hall",
        detail: "Members nearby get the nourishment. The buff itself is not synced.",
      },
    ],
  },
  {
    id: "guild-vault",
    group: "Guild progression",
    name: "Guild Vault",
    summary: "A guild upgrade that adds shared bank space.",
    benefit: "Benefits your guild. It adds space in the guild vault.",
    next: "Contribute the influence or favor shown in the guild panel. That cost is not synced.",
    permission: "guilds",
    prompt: null,
    steps: [
      {
        group: "Do now",
        title: "Confirm the next vault upgrade is still locked",
        detail: "Guild progress is not synced yet. Look in the guild panel.",
      },
      {
        group: "Get next",
        title: "Note the influence or favor still required",
        detail: "Write the cost you see. This app does not invent that number.",
      },
      {
        group: "Blocked",
        title: "Make the contribution",
        detail: "The extra vault space belongs to the guild once the upgrade finishes.",
      },
    ],
  },
  manual(
    "fractal-note",
    "Fractals",
    "Clear a fractal tier",
    "Track a fractal tier you are working on.",
    "Fractal progress is not synced yet.",
    "Name the tier and the next scale.",
  ),
  manual(
    "strike-note",
    "Raids and strikes",
    "Clear a strike or raid",
    "Track one encounter.",
    "Raid and strike clears are not synced yet.",
    "Name the encounter and what is still locked.",
  ),
  manual(
    "raid-note",
    "Raids",
    "Clear a raid encounter",
    "Track one wing, encounter, or raid reward milestone.",
    "Raid clear history is not synced yet.",
    "Name the encounter and its next blocker.",
  ),
  manual(
    "dungeon-note",
    "Dungeons",
    "Finish a dungeon path",
    "Track one dungeon path.",
    "Dungeon clears are not synced yet.",
    "Name the path.",
  ),
  manual(
    "pvp-note",
    "PvP",
    "Finish a PvP goal",
    "Track a PvP league, reward track, or personal milestone by hand.",
    "PvP progress is not synced yet.",
    "Name the league, reward track, or objective.",
  ),
  manual(
    "wvw-note",
    "WvW",
    "Finish a WvW goal",
    "Track a WvW rank, reward track, or objective separately from PvP.",
    "WvW progress is not synced yet.",
    "Name the reward track, rank, or objective.",
  ),
  manual(
    "vault-note",
    "Wizard's Vault and dailies",
    "Clear the Wizard's Vault chests",
    "Today already lists the account's open vault objectives.",
    "The daily chest completes at 4 and the weekly chest at 6. Astral Acclaim is the reward.",
    "Finish the open objectives on Today.",
  ),
  manual(
    "event-note",
    "World events",
    "Catch a world event",
    "Track an event you want to be there for.",
    "Event timers are not synced yet.",
    "Name the event and the map.",
  ),
  manual(
    "loose-ends-note",
    "Loose Ends",
    "Finish a loose end",
    "Track cleanup work that has no reliable account endpoint.",
    "This task stays player-confirmed instead of being inferred.",
    "Name the loose end and its next concrete action.",
  ),
  manual(
    "time-gate-note",
    "Time Gates",
    "Track a time-gated requirement",
    "Track a gated ingredient or reset only after confirming its source schedule.",
    "Unsupported reset timing remains unknown.",
    "Name the requirement and its next verified reset.",
  ),
  manual(
    "gather-note",
    "Gathering",
    "Gather a route",
    "Track a gathering route.",
    "Node routes are not calculated yet.",
    "Name the material and the map.",
  ),
  manual(
    "economy-note",
    "Economy",
    "Watch a market goal",
    "Track something you want to buy or sell.",
    "Inventory value is on the Inventory page. This goal does not place orders.",
    "Name the item and whether you are buying or selling.",
  ),
];

export function listFacets() {
  return FACETS;
}

export function facetById(id: string) {
  return FACETS.find((facet) => facet.id === id) ?? null;
}

export function filterFacets(facets: ExploreFacet[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return facets;
  return facets.filter((facet) =>
    [facet.group, facet.name, facet.summary, facet.benefit]
      .join(" ")
      .toLowerCase()
      .includes(needle),
  );
}

export function permissionBlock(permissions: string[], needed: string | null) {
  if (!needed || permissions.length === 0 || permissions.includes(needed)) return null;
  return `Missing permission: ${needed}.`;
}
