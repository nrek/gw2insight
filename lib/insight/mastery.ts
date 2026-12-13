export type Activity = "puzzle" | "story" | "fractal" | "dive" | "dungeon" | "boss" | "other";
export type Party = "solo" | "group" | "either";
export type Timing = "timed" | "anytime";
export type MasteryStatus = "complete" | "in-progress" | "eligible" | "gated" | "unknown";
export type MasteryGameMode =
  | "PvE Open World"
  | "PvE Instance"
  | "PvE Story"
  | "PvE General";

export function masteryGameMode(activity: Activity): MasteryGameMode {
  switch (activity) {
    case "puzzle":
    case "dive":
    case "boss":
      return "PvE Open World";
    case "fractal":
    case "dungeon":
      return "PvE Instance";
    case "story":
      return "PvE Story";
    default:
      return "PvE General";
  }
}

export type MasteryOpportunity = {
  achievementId: number;
  name: string;
  region: string;
  masteryPointId: number | null;
  points: number;
  requirement: string;
  tierCount: number | null;
  map: string;
  waypointName: string | null;
  chatLink: string | null;
  access: string;
  activity: Activity;
  party: Party;
  timing: Timing;
  linkedBossId: string | null;
  wiki: string;
  entrance: string;
  solution: string | null;
  source: string;
};

export const MASTERY_CATALOG: MasteryOpportunity[] = [
  {
    achievementId: 367,
    name: "Hidden Garden",
    region: "Tyria",
    masteryPointId: 211,
    points: 1,
    requirement: "Complete the jumping puzzle.",
    tierCount: 1,
    map: "Mount Maelstrom, Dierdre's Steps",
    waypointName:
      "Criterion Waypoint, Avernan Waypoint, Oxbow Isle Waypoint, or Irwin Isle Waypoint",
    chatLink: null,
    access:
      "Four keeper events in Mount Maelstrom open a portal into Dierdre's Steps for about a minute. The keepers are soloable. A griffon route from the volcano is also described on the wiki. Map completion is a separate signal and does not retire this achievement.",
    activity: "puzzle",
    party: "solo",
    timing: "timed",
    linkedBossId: null,
    wiki: "https://wiki.guildwars2.com/wiki/Hidden_Garden",
    entrance:
      "Earth keeper is southeast of Criterion Waypoint. Light is north then slightly west of Avernan Waypoint. Waves is north of Oxbow Isle Waypoint. Wind is southeast of Irwin Isle Waypoint.",
    solution:
      "The wiki walkthrough collects four cantles and opens the Sylvan Chest. That solution stays behind an explicit reveal.",
    source: "https://api.guildwars2.com/v2/achievements?ids=367",
  },
  {
    achievementId: 910,
    name: "Tequatl the Sunless",
    region: "Tyria",
    masteryPointId: 247,
    points: 1,
    requirement: "Complete  Tequatl achievement.",
    tierCount: 10,
    map: "Sparkfly Fen, Splintered Coast",
    waypointName: null,
    chatLink: null,
    access:
      "Group event on the verified Tequatl schedule. The API requirement text leaves the tier number blank; the tier record says 10.",
    activity: "boss",
    party: "group",
    timing: "timed",
    linkedBossId: "tequatl_the_sunless",
    wiki: "https://wiki.guildwars2.com/wiki/Tequatl_the_Sunless",
    entrance:
      "Splintered Coast in Sparkfly Fen. The wiki schedule table did not include a waypoint chat link in the sourced text.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=910",
  },
  {
    achievementId: 690,
    name: "Master of Heroics",
    region: "Tyria",
    masteryPointId: 32,
    points: 1,
    requirement: "Reach level 80 with one character on your account.",
    tierCount: null,
    map: "Any",
    waypointName: null,
    chatLink: null,
    access: "Anytime. No event window.",
    activity: "other",
    party: "solo",
    timing: "anytime",
    linkedBossId: null,
    wiki: "https://wiki.guildwars2.com/wiki/Mastery_point",
    entrance: "Play one character to 80.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=690",
  },
  {
    achievementId: 335,
    name: "Dive Master",
    region: "Tyria",
    masteryPointId: 202,
    points: 1,
    requirement: "Find and use  diving locations.",
    tierCount: null,
    map: "Several Central Tyria maps",
    waypointName: null,
    chatLink: null,
    access: "Anytime diving spots. The catalog does not list every spot.",
    activity: "dive",
    party: "solo",
    timing: "anytime",
    linkedBossId: null,
    wiki: "https://wiki.guildwars2.com/wiki/Dive_Master",
    entrance: "Open the wiki for the spot list. This catalog does not copy every location.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=335",
  },
  {
    achievementId: 80,
    name: "A Friend In Deed",
    region: "Tyria",
    masteryPointId: 228,
    points: 1,
    requirement:
      'Complete the story step "Attempted Deicide," "Evacuation," "Set to Blow," "The Lost Chieftain\'s Return," or "Unholy Grounds."',
    tierCount: null,
    map: "Personal story",
    waypointName: null,
    chatLink: null,
    access:
      "Story progress gates the step. If the account record does not say which step is open, the status stays unknown rather than eligible.",
    activity: "story",
    party: "either",
    timing: "anytime",
    linkedBossId: null,
    wiki: "https://wiki.guildwars2.com/wiki/A_Friend_In_Deed",
    entrance: "Continue the personal story until one of the named steps is offered.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=80",
  },
  // Event-sequence mastery points. Verified against the wiki Bosses/Tequatl/Triple Trouble
  // achievement categories and /v2/achievements rewards of type "Mastery".
  {
    achievementId: 900,
    name: "Slaughter in the Swamp",
    region: "Tyria",
    masteryPointId: 267,
    points: 1,
    requirement: "Defeat Tequatl the Sunless.",
    tierCount: 1,
    map: "Sparkfly Fen, Splintered Coast",
    waypointName: null,
    chatLink: null,
    access: "Group event on the verified Tequatl schedule. One successful kill completes this.",
    activity: "boss",
    party: "group",
    timing: "timed",
    linkedBossId: "tequatl_the_sunless",
    wiki: "https://wiki.guildwars2.com/wiki/Slaughter_in_the_Swamp",
    entrance: "Splintered Coast in Sparkfly Fen, on the wiki Tequatl schedule.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=900",
  },
  {
    achievementId: 2202,
    name: "Karka Queen Killer",
    region: "Tyria",
    masteryPointId: 268,
    points: 1,
    requirement: "Defeat a legendary karka queen on Southsun Cove.",
    tierCount: 1,
    map: "Southsun Cove, Driftglass Springs",
    waypointName: null,
    chatLink: null,
    access:
      "Group event on the verified Karka Queen schedule. The settler events must hold all four camps before she spawns.",
    activity: "boss",
    party: "group",
    timing: "timed",
    linkedBossId: "karka_queen",
    wiki: "https://wiki.guildwars2.com/wiki/Karka_Queen_Killer",
    entrance: "Southsun Cove on the wiki Karka Queen schedule.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=2202",
  },
  {
    achievementId: 1342,
    name: "Triple Trouble",
    region: "Tyria",
    masteryPointId: 276,
    points: 1,
    requirement: "Complete 10 great jungle wurm achievements in Bloodtide Coast.",
    tierCount: 10,
    map: "Bloodtide Coast, Firth of Revanion",
    waypointName: null,
    chatLink: null,
    access:
      "Meta achievement over the Evolved Jungle Wurm event sequence. Runs on the verified Triple Trouble schedule.",
    activity: "boss",
    party: "group",
    timing: "timed",
    linkedBossId: "triple_trouble_wurm",
    wiki: "https://wiki.guildwars2.com/wiki/Triple_Trouble",
    entrance: "Firth of Revanion in Bloodtide Coast, on the wiki Triple Trouble schedule.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=1342",
  },
  {
    achievementId: 1459,
    name: "Wurmicidal Maniac",
    region: "Tyria",
    masteryPointId: 232,
    points: 1,
    requirement:
      "Successfully decapitate the great jungle wurm in Bloodtide Coast and defeat all three of its heads.",
    tierCount: 1,
    map: "Bloodtide Coast, Firth of Revanion",
    waypointName: null,
    chatLink: null,
    access:
      "Requires a full Triple Trouble success: all three heads decapitated and killed in one event. Does not count toward the Triple Trouble meta achievement.",
    activity: "boss",
    party: "group",
    timing: "timed",
    linkedBossId: "triple_trouble_wurm",
    wiki: "https://wiki.guildwars2.com/wiki/Wurmicidal_Maniac",
    entrance: "Firth of Revanion in Bloodtide Coast, on the wiki Triple Trouble schedule.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=1459",
  },
  {
    achievementId: 2474,
    name: "Amber Wurmslayer",
    region: "Tyria",
    masteryPointId: 226,
    points: 1,
    requirement: "Kill the amber head of the great jungle wurm in Bloodtide Coast.",
    tierCount: 1,
    map: "Bloodtide Coast, Firth of Revanion",
    waypointName: null,
    chatLink: null,
    access:
      "Part of the Evolved Jungle Wurm event sequence. The amber head must be decapitated and its wurm killed.",
    activity: "boss",
    party: "group",
    timing: "timed",
    linkedBossId: "triple_trouble_wurm",
    wiki: "https://wiki.guildwars2.com/wiki/Amber_Wurmslayer",
    entrance: "Amber site in Firth of Revanion, on the wiki Triple Trouble schedule.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=2474",
  },
  {
    achievementId: 2620,
    name: "Cobalt Wurmslayer",
    region: "Tyria",
    masteryPointId: 280,
    points: 1,
    requirement: "Kill the cobalt head of the great jungle wurm in Bloodtide Coast.",
    tierCount: 1,
    map: "Bloodtide Coast, Firth of Revanion",
    waypointName: null,
    chatLink: null,
    access:
      "Part of the Evolved Jungle Wurm event sequence. The cobalt head must be decapitated and its wurm killed.",
    activity: "boss",
    party: "group",
    timing: "timed",
    linkedBossId: "triple_trouble_wurm",
    wiki: "https://wiki.guildwars2.com/wiki/Cobalt_Wurmslayer",
    entrance: "Cobalt site in Firth of Revanion, on the wiki Triple Trouble schedule.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=2620",
  },
  {
    achievementId: 2169,
    name: "Crimson Wurmslayer",
    region: "Tyria",
    masteryPointId: 239,
    points: 1,
    requirement: "Kill the crimson head of the great jungle wurm in Bloodtide Coast.",
    tierCount: 1,
    map: "Bloodtide Coast, Firth of Revanion",
    waypointName: null,
    chatLink: null,
    access:
      "Part of the Evolved Jungle Wurm event sequence. The crimson head must be decapitated and its wurm killed.",
    activity: "boss",
    party: "group",
    timing: "timed",
    linkedBossId: "triple_trouble_wurm",
    wiki: "https://wiki.guildwars2.com/wiki/Crimson_Wurmslayer",
    entrance: "Crimson site in Firth of Revanion, on the wiki Triple Trouble schedule.",
    solution: null,
    source: "https://api.guildwars2.com/v2/achievements?ids=2169",
  },
];

export type AccountAchievement = {
  id: number;
  done?: boolean;
  current?: number;
  max?: number;
};

export type ScoredOpportunity = MasteryOpportunity & {
  status: MasteryStatus;
  current: number | null;
  max: number | null;
};

export function scoreMastery(input: {
  catalog?: MasteryOpportunity[];
  progress: AccountAchievement[] | null;
  progressKnown: boolean;
  region?: string;
  mapComplete?: Record<number, boolean>;
  filters?: {
    party?: Party | "any";
    timing?: Timing | "any";
    activity?: Activity | "any";
    hideComplete?: boolean;
  };
}): ScoredOpportunity[] {
  const catalog = input.catalog ?? MASTERY_CATALOG;
  const region = input.region ?? "Tyria";
  const progress = new Map((input.progress ?? []).map((row) => [row.id, row]));
  const filters = input.filters ?? {};
  const rows: ScoredOpportunity[] = [];
  for (const entry of catalog) {
    if (entry.region !== region) continue;
    if (
      filters.party &&
      filters.party !== "any" &&
      entry.party !== "either" &&
      entry.party !== filters.party
    )
      continue;
    if (filters.timing && filters.timing !== "any" && entry.timing !== filters.timing) continue;
    if (filters.activity && filters.activity !== "any" && entry.activity !== filters.activity)
      continue;
    const mapDone = input.mapComplete?.[entry.achievementId] === true;
    void mapDone;
    const row = progress.get(entry.achievementId);
    let status: MasteryStatus = "unknown";
    if (!input.progressKnown) status = "unknown";
    else if (!row) status = entry.activity === "story" ? "gated" : "eligible";
    else if (row.done) status = "complete";
    else if ((row.current ?? 0) > 0) status = "in-progress";
    else if (entry.activity === "story") status = "gated";
    else status = "eligible";
    if (filters.hideComplete !== false && status === "complete") continue;
    rows.push({
      ...entry,
      status,
      current: row?.current ?? null,
      max: row?.max ?? entry.tierCount,
    });
  }
  const rank: Record<MasteryStatus, number> = {
    eligible: 0,
    "in-progress": 1,
    unknown: 2,
    gated: 3,
    complete: 4,
  };
  rows.sort((a, b) => rank[a.status] - rank[b.status] || a.name.localeCompare(b.name));
  return rows;
}
