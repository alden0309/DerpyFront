// Derpy Conquest: the shapes of the map, the game state, player commands
// and what the game reports back. The state is plain JSON so the server can
// save it, send it to players as-is, and players' browsers can run the same
// queries on their copy.

export type Terrain =
  | "plains"
  | "forest"
  | "hills"
  | "mountains"
  | "jungle"
  | "desert"
  | "marsh"
  | "tundra";

/** Everything the colonies make, eat, wear, ship and shoot. */
export type Good =
  | "grain"
  | "fish"
  | "furs"
  | "tobacco"
  | "sugar"
  | "timber"
  | "silver"
  | "tools"
  | "guns"
  | "cloth";

export const GOODS: readonly Good[] = [
  "grain",
  "fish",
  "furs",
  "tobacco",
  "sugar",
  "timber",
  "silver",
  "tools",
  "guns",
  "cloth",
];

/** Goods that come out of the land (a province's resource is one of these). */
export type RawGood =
  | "grain"
  | "fish"
  | "furs"
  | "tobacco"
  | "sugar"
  | "timber"
  | "silver";

/** The old map's goods, as written in americas.json. */
export type MapGood = RawGood | "cotton" | "cattle";

/** A neighbour: [province, km between them, crosses a river, across a strait]. */
export type Neighbour = [number, number, number, number];

export interface ProvinceDef {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Where the name and armies are drawn, in map units. */
  x: number;
  y: number;
  terrain: Terrain;
  good: MapGood;
  areaKm2: number;
  coastal: boolean;
  /** Who holds it at the start: a power or native nation key, or null. */
  owner: string | null;
  nb: Neighbour[];
  /** Coastal provinces reachable by sea: [province, km], nearest first. */
  sea: [number, number][];
  /** Off the board: drawn dark, never travelled to or held (WORLD r11: Alaska). */
  closed?: boolean;
}

export interface PowerDef {
  id: string;
  name: string;
  adjective: string;
  color: string;
  provinces: number[];
}

export interface NativeDef {
  id: string;
  name: string;
  color: string;
  horse: boolean;
  strong: boolean;
  provinces: number[];
}

export interface MapDef {
  version: number;
  width: number;
  height: number;
  /** The longest crossing an army can make by sea. */
  seaLaneKm: number;
  provinces: ProvinceDef[];
  powers: PowerDef[];
  natives: NativeDef[];
}

// ---------------------------------------------------------------- explaining

/** One cause of a number: "+3 Governor's stewardship". */
export interface Part {
  label: string;
  value: number;
  /** A multiplier (×1.2) rather than an amount added. */
  mul?: boolean;
  /** LEDGER (r15): a stable key for a month's money line (the same as its flow's). */
  key?: string;
  /** LEDGER (r15): a line that runs on luck: `value` is what's expected, from lo to hi. */
  chance?: [number, number];
}

/** A number together with everything that made it. */
export interface Breakdown {
  total: number;
  parts: Part[];
}

// ---------------------------------------------------------------- characters

export type Stat = "dip" | "mar" | "ste" | "int" | "lea";
export const STATS: readonly Stat[] = ["dip", "mar", "ste", "int", "lea"];
export type Stats = Record<Stat, number>;

export type TraitId =
  | "ambitious"
  | "content"
  | "honest"
  | "deceitful"
  | "brave"
  | "craven"
  | "greedy"
  | "generous"
  | "diligent"
  | "lazy"
  | "zealous"
  | "tolerant"
  | "just"
  | "cruel"
  | "robust"
  | "sickly"
  | "educated"
  | "charming"
  // Picked up in a life rather than chosen at birth.
  | "strong"
  | "shrewd"
  | "drunkard"
  | "scarred"
  | "famous"
  | "wounded"
  | "gouty";

export type Seat = "treasurer" | "marshal" | "envoy" | "spymaster" | "chaplain";
export const SEATS: readonly Seat[] = [
  "treasurer",
  "marshal",
  "envoy",
  "spymaster",
  "chaplain",
];

export type Ambition = "governorship" | "wealth" | "glory" | "faith" | "peace";

export type SchemeKind = "slander" | "embezzle" | "incite" | "murder";

export interface Scheme {
  kind: SchemeKind;
  /** Whose governor it's aimed at. */
  target: number;
  started: number;
  /** 0 to 100; it happens at 100. */
  progress: number;
  /** Found out: the governor knows, and can act. */
  exposed: boolean;
}

/** PEOPLE (r27): a month's prayers so far (Prayer.ts): which month, and the stress they've eased. */
export interface PrayerMonth {
  /** The month: year × 12 + month. */
  m: number;
  eased: number;
  n: number;
}

export interface Life {
  /** PEOPLE (r27): this month's prayers (absent in older saves: none yet). */
  prayed?: PrayerMonth;
}

/**
 * PEOPLE (r27): how long and how often someone has met a played character in
 * person (Regard.ts): the history that lets favours count for more.
 */
export interface Acquaintance {
  /** The played character met. */
  of: number;
  /** The day you first met in person. */
  since: number;
  /** Days you've met in person. */
  n: number;
  /** Months in which you've met (a sustained acquaintance, not one meeting long ago). */
  months: number;
  /** The last month you met (year × 12 + month), and the last day. */
  lastM: number;
  last: number;
}

export interface Character {
  /** PEOPLE (r27): the played characters they've met in person, and how often. */
  acq?: Acquaintance[];
}

export interface GameState {
  /**
   * PEOPLE (r27): the day acquaintances began to be kept: 0 in a game begun
   * with them; in an older save, the day it was loaded (whoever remembered
   * you then counts as long known).
   */
  acqFrom?: number;
}

/** Something a character remembers about another, for or against. */
export interface Memory {
  /** Who it's about (character id), or -1 for the governor's office. */
  of: number;
  why: string;
  value: number;
  /** Day it's forgotten; 0 = never. */
  until: number;
  /** LIFE (r21): how many times it's been earned while it lasted (each counts for less). */
  n?: number;
}

export interface Character {
  id: number;
  first: string;
  family: string;
  /** Shown instead of a personal name (e.g. "the Mamanatowick"). */
  title: string | null;
  female: boolean;
  /** Day they were born (negative: before 1 January 1607). */
  born: number;
  nation: number;
  culture: string;
  religion: Religion;
  stats: Stats;
  traits: TraitId[];
  alive: boolean;
  died: { day: number; cause: string } | null;
  spouse: number;
  father: number;
  mother: number;
  children: number[];
  ambition: Ambition | null;
  scheme: Scheme | null;
  memories: Memory[];
  /** Days a marriage or birth last happened, to space them. */
  lastBirth: number;
  /** A governor the player made (not generated). */
  made: boolean;
  /** The likeness the player chose for them (index into the first portraits; unused since). */
  face?: number;
  /** Where they live, if not at their nation's capital (locals, families). */
  home?: number;
  /** What a local does for a living (the tavern keeper, the sergeant). */
  role?: RoleId;
  /** Gone to Europe for good: out of the Americas. */
  abroad?: boolean; /** How they look, if a player drew it or it came down their family (else generated). */
  look?: import("./Appearance").Appearance;
  /** Wave 2 (r11): tongues learned beyond their people's and their work's (a hired interpreter's). */
  learned?: Record<TongueId, TongueLevel>;
  /** HOME (r12): what a parent taught them at home, by skill (carried into an heir's skills). */
  taught?: Partial<Record<Skill, number>>;
  /** EDU (r13): school, an apprenticeship or college: what they're at now, and what's done. */
  edu?: Schooling;
  /** LABOUR (r15): held in bondage, bound by indenture, fled, or freed. */
  bond?: BondMark;
  /** TOWNS (r17): lately come to the town (or set up house there): when, from where, as what. */
  came?: TownCame;
}

// ---------------------------------------------------------------- lives

/** What a played character is good at, 0 to 20, learned by doing. */
export type Skill =
  | "fighting"
  | "leadership"
  | "persuasion"
  | "trade"
  | "craft"
  | "farming"
  | "seamanship"
  | "woodcraft"
  | "letters"
  | "faith"
  | "medicine"
  | "stealth";

export const SKILLS: readonly Skill[] = [
  "fighting",
  "leadership",
  "persuasion",
  "trade",
  "craft",
  "farming",
  "seamanship",
  "woodcraft",
  "letters",
  "faith",
  "medicine",
  "stealth",
];

export type Skills = Record<Skill, number>;

/** Where in a province something can be done. */
export type PlaceKind =
  | "tavern"
  | "market"
  | "church"
  | "councilfire"
  | "docks"
  | "fort"
  | "workshop"
  | "press"
  | "fields"
  | "governor"
  | "village"
  | "woods"
  | "apothecary"
  /** Your own house, where your family is (only in your home province). */
  | "home"
  // LIFE (r11): the watch-house and gaol; the thieves' den (found, not seen).
  | "gaol"
  | "den"
  // LIFE (r21): the bawdy house, in a great port or a capital.
  | "bawdy";

/** A trade with a ladder to climb. */
export type JobKind =
  | "farmer"
  | "millhand"
  | "newsman"
  | "soldier"
  | "sailor"
  | "clerk"
  | "official"
  | "law"
  | "craftsman"
  | "trapper"
  | "servant"
  | "preacher"
  | "physician"
  | "innkeeper"
  | "hunter"
  | "warrior"
  | "grower"
  | "healer"
  | "trader"
  | "speaker"
  | "maker"
  // LIFE (r11): more trades, the law, arms, the wrong side of the law.
  | R11JobKind;

/** What the people of a place do, and so what they can offer you. */
export type RoleId =
  | "innkeeper"
  | "preacher"
  | "merchant"
  | "captain"
  | "sergeant"
  | "master"
  | "printer"
  | "planter"
  | "physician"
  | "official"
  | "lawyer"
  | "sachem"
  | "healer"
  | "hunter"
  | "elder"
  | "trader"
  | "maker"
  | "warleader"
  // Common folk, so the fort, the docks and the fields aren't empty.
  | "soldier"
  | "sailor"
  | "labourer"
  | "youngwarrior"
  // LIFE (r11): the high constable at the gaol; the fence at the den.
  | "constable"
  | "fence";

export type BackgroundId =
  | "farmer"
  | "millhand"
  | "newsman"
  | "soldier"
  | "sailor"
  | "clerk"
  | "craftsman"
  | "trapper"
  | "servant"
  | "preacher"
  | "physician"
  | "lawyer"
  | "gentry"
  | "hunter"
  | "warrior"
  | "grower"
  | "healer"
  | "trader"
  | "speaker"
  | "maker"
  // LIFE (r11): more ways to have been brought up.
  | R11BackgroundId;

export type Lifestyle =
  | "frugal"
  | "modest"
  | "comfortable"
  | "genteel"
  | "grand";

/** Things a character keeps that aren't property: a horse, good tools, a pew. */
export type KitKey = "tools" | "horse" | "carriage" | "pew";

/** Money put out to work: a cargo ventured on a ship, shares in a company. */
export interface Venture {
  id: number;
  kind: "cargo" | "shares";
  /** What was put in. */
  stake: number;
  /** What it's worth now (shares go up and down; a cargo is at sea). */
  value: number;
  /** Bought or sent. */
  day: number;
  /** A cargo comes home (or doesn't) on this day; shares: -1. */
  due: number;
  /** "Tobacco for London", "the South Sea Company". */
  name: string;
}

export interface Job {
  kind: JobKind;
  /** Rung on the ladder, 0 first. */
  rank: number;
  /** Where the post is. */
  prov: number;
  place: PlaceKind;
  /** Who took you on (a character), or -1. */
  employer: number;
  /** The nation served (soldiers, officials), or -1. */
  nation: number;
  /** The army a soldier marches with, or -1 (in garrison). */
  army: number;
  since: number;
  /** Months worked in this rank (promotion needs some). */
  months: number;
  /** Months away from the post in a row (two and you're let go). */
  away: number;
  /** Indentured servants: the day the indenture is served. */
  until?: number;
  /** Your own farm, shop, press, ship or trapline: nobody's hand but yours. */
  own?: boolean;
  /** Days worked at the post this month (wages are paid by them). */
  worked?: number;
  /** Days in a row away from the post (too many and you're let go). */
  awayDays?: number;
  /** LEDGER (r15): days worked in the month just reckoned (a business is minded by them). */
  lastWorked?: number;
  /** SHIPS (r21): a place in a player's outfit (a ship's company), whose role and pay they set. */
  berth?: Berth;
  /** WORK (r21): notice given: the day you leave, and the working days done of it at your post. */
  notice?: { until: number; done: number };
}

/** On the road (or at sea): the hops still to go, like an army's march. */
export interface Travel {
  dest: number;
  /** Provinces still ahead, next first. */
  path: number[];
  /** For each hop in `path`: by sea. */
  sea: boolean[];
  /** Day you left `prov` for path[0], and the day you reach it. */
  depart: number;
  arrive: number;
  /** The whole journey's cost, already paid. */
  cost: number;
  /** LIFE (r11): sailing in your own boat (its id); it stays where you land. */
  boat?: number;
  /** SEA (r15): aboard a cruise or a voyage (its id): the ship carries you, not your own feet. */
  ship?: number;
  /** SHIPS (r21): going with someone (a travelling party's leader, or a ship of a player's): you go where they go. */
  with?: { seat: string; boat?: number };
  /** GOV (r21): with an expedition (its id): the party carries you (Expeditions.ts). */
  exped?: number;
}

export interface JournalEntry {
  day: number;
  text: string;
  tone?: "good" | "bad";
  /** The character it happened to (lives span generations). */
  c: number;
  /** LEDGER (r15): news of your own affairs (a boat home, a cargo sold), not the world's. */
  aff?: AffairKind;
  /** INTRIGUE (r15): a secret (a plot, a private letter): only this life's own player is sent it. */
  sec?: true;
}

export type MilestoneKind =
  | "born"
  | "begin"
  | "job"
  | "promoted"
  | "married"
  | "child"
  | "moved"
  | "voyage"
  | "battle"
  | "wounded"
  | "renown"
  | "office"
  | "movement"
  | "rising"
  | "europe"
  | "died"
  | "heir"
  | "takeover"
  | "watching"
  | "end"
  // LIFE (r11): a conviction at the quarter sessions.
  | "convicted"
  // STORY (r17): the rest of what a life is remembered for. Any kind not
  // listed in StoryCore's table is still shown, with a plain seal and its text.
  | "fight"
  | "duel"
  | "crime"
  | "arrest"
  | "trial"
  | "escape"
  | "prize"
  | "storm"
  | "wreck"
  | "business"
  | "company"
  | "election"
  | "petition"
  | "plot"
  | "school"
  | "freed"
  | "dice"
  | "achievement"
  | "find"
  | "loss"
  | "home"
  // WAR (r17): the town you live in changed hands (taken, ceded, retaken).
  | "taken";

export interface LifeMilestone {
  day: number;
  kind: MilestoneKind;
  c: number;
  text: string;
  /** Where it happened. */
  p?: number;
  /** STORY (r17): how it went, when the kind alone doesn't say (a duel lost). */
  tone?: "good" | "bad";
  /** STORY (r17): one of the great moments of a life, drawn larger in the story. */
  big?: true;
  /** STORY (r17): known only to this life's own player (a plot of yours): never sent to others. */
  sec?: true;
}

/** Someone you owe, and by when. */
export interface Debt {
  to: number;
  amount: number;
  due: number;
}

/** An event in a life waiting for a choice. */
export interface LifeEventPending {
  id: number;
  key: string;
  day: number;
  title: string;
  body: string;
  choices: EventChoice[];
  ctx: Record<string, number>;
  /** Day it's decided for you (the first choice it can take). */
  expires: number;
  /** The backdrop for its scene (a place, "road", "deck", "battle"...). */
  scene?: string;
  /** The other character in it, or -1. */
  c?: number;
}

/** Totals over a whole line of characters, for the story and the coins. */
export interface LifeTally {
  /** Days lived as a played character, all generations together. */
  days: number;
  jobs: number;
  promotions: number;
  /** Highest rung reached on any ladder (0, 1, 2…). */
  topRank: number;
  /** Highest office: 0 none, 1 assembly or council fire, 2 council, 3 governor or sachem. */
  topOffice: number;
  peakRenown: number;
  peakPurse: number;
  earned: number;
  children: number;
  marriages: number;
  battles: number;
  battlesWon: number;
  wounds: number;
  events: number;
  generations: number;
  takeovers: number;
  provinces: number;
  risings: number;
  risingsWon: number;
  elections: number;
  /** Ambitions fulfilled. */
  ambitions?: number;
  /** Went to Europe, and why. */
  europe: EuropeWhy | null;
  /** STORY (r17): the story's moments of each kind, all told (the story keeps the greatest of them). */
  kinds?: Record<string, number>;
}

export type Tincture =
  | "or"
  | "argent"
  | "gules"
  | "azure"
  | "vert"
  | "sable"
  | "purpure"
  | "tenne";

export type Division =
  | "plain"
  | "pale"
  | "fess"
  | "bend"
  | "chevron"
  | "quarterly"
  | "saltire"
  | "cross"
  | "chief";

export type Charge =
  | "none"
  | "star"
  | "lion"
  | "fleur"
  | "anchor"
  | "tree"
  | "ship"
  | "key"
  | "crescent"
  | "heart"
  | "bird"
  | "wheat"
  | "tower"
  | "sword"
  | "beaver"
  | "turtle"
  | "wolf"
  | "bear"
  | "deer"
  | "feather";

/** A family's arms (or a native clan's sign). */
export interface Sigil {
  field: Tincture;
  division: Division;
  tincture: Tincture;
  charge: Charge;
  chargeTincture: Tincture;
}

export type Tie = "friend" | "rival" | "lover" | "mentor" | "nemesis";

/** What just happened, for the scene the browser shows: an act, an interaction, an event answered. */
export interface Outcome {
  /** Counts up, so a browser knows a new one has come. */
  n: number;
  kind: "act" | "person" | "event" | "proposal";
  key: string;
  title: string;
  /** The backdrop: a place kind or "road", "deck", "battle"... */
  scene: string;
  /** The other character in the scene, or -1. */
  c: number;
  /** It went your way (true), didn't (false), or there was no question (null). */
  ok: boolean | null;
  /** What it came to, as written in the journal. */
  lines: string[];
  /** What changed: "+3 renown", "−5 coins"... */
  fx?: string[];
  /** The choice made, when an event was answered. */
  choice?: string;
  day: number;
}

export type PropertyKind = "house" | "land" | "business";

/** Something a character owns: a house, land, or a business with hands. */
export interface Property {
  id: number;
  kind: PropertyKind;
  prov: number;
  /** Houses 1 (cottage) to 4 (mansion); land in lots of ten acres; businesses 1 to 3. */
  level: number;
  /** A business: the trade it's in, and where it's worked. */
  job?: JobKind;
  place?: PlaceKind;
  /** Hired hands (character ids). */
  hands: number[];
  since: number;
  name: string;
  /** HOME (r12): rooms and grounds added to a house. */
  rooms?: HomeRoomId[];
  /** HOME (r12): how well a house is furnished, 0 (bare) to 3. */
  furnish?: number;
  /** HOME (r12): servants kept in a house. */
  servants?: ServantKind[];
  /** HOME (r12): goods and wares kept in a house (by good or ware id). */
  store?: Partial<Record<string, number>>;
  /** HOME (r12): a house let to a tenant. */
  let?: HouseLet | null;
  /** HOME (r12): lodgers taken into a house. */
  lodgers?: number;
  /** HOME (r12): a house rented by the month, not owned. */
  leased?: boolean;
  /** BUSINESS (r15): a business's own state (custom, months open, manager, books). */
  biz?: BizState;
}

/** A goal a character has set themselves. */
export interface AmbitionState {
  key: string;
  since: number;
  /** What it's measured against (the rank, renown or purse when it was set). */
  base: number;
  /** A skill or other choice it's about, if any. */
  arg?: string;
}

export type EuropeWhy =
  | "fortune"
  | "parliament"
  | "army"
  | "recalled"
  | "exile";

/**
 * A player's life in the world: the character they play now, and everything
 * a character sheet holds. Kept per seat across heirs and takeovers, so the
 * line's journal and story run on.
 */
export interface Life {
  seat: string;
  /** The player's name. */
  name: string;
  /** The character played now, or -1 while watching. */
  c: number;
  /** Characters this seat has played, in order. */
  line: number[];
  /** Power or native nation key they began as. */
  origin: string;
  background: BackgroundId;
  /** The province they're in (or leaving, while travelling). */
  prov: number;
  /** Where they (and their family) live. */
  home: number;
  travel: Travel | null;
  job: Job | null;
  purse: number;
  health: number;
  stress: number;
  renown: number;
  /** Standing with the crown (or the elders): letters, service, gifts. */
  favor: number;
  skills: Skills;
  xp: Skills;
  lifestyle: Lifestyle;
  /** Goods carried to sell elsewhere. */
  goods: Partial<Record<Good, number>>;
  /** The child named heir, or -1 for the eldest. */
  heir: number;
  /** Leave a third of the purse to a surviving spouse. */
  shareWithSpouse: boolean;
  sigil: Sigil;
  /** The colour of the portrait's frame ribbon and dress. */
  frame: string;
  motto: string;
  /** A patron who speaks for you (a character), or -1. */
  patron: number;
  journal: JournalEntry[];
  milestones: LifeMilestone[];
  /** Pending events with choices. */
  events: LifeEventPending[];
  /** Day each event, action or person-action may happen again. */
  cooldowns: Record<string, number>;
  /** People met, most recent last. */
  met: number[];
  /** Friends, rivals and lovers of the character played now. */
  ties: Record<number, Tie>;
  debts: Debt[];
  /** Provinces visited, in the order first seen. */
  visited: number[];
  /** Where they were: a point at every arrival (for the story map). */
  trail: { day: number; p: number; c: number }[];
  /** Standing for the assembly: whose, and the points won campaigning. */
  campaign: { nation: number; points: number } | null;
  /** An invitation to Europe waiting for an answer. */
  invite: { why: EuropeWhy; until: number } | null;
  /** Watching the world: the line has ended, until a takeover or a new life. */
  watching: boolean;
  /** Why the last character's story ended, while watching. */
  ended: { day: number; why: string } | null;
  /** The game day this seat first played. */
  joined: number;
  tally: LifeTally;
  /** Where in the province they are (the tavern, the church, at home). */
  area?: PlaceKind;
  /** The last thing that happened, for the scene. */
  outcome?: Outcome | null;
  property?: Property[];
  /** Kept things, and the day each was got (tools wear out). */
  kit?: Partial<Record<KitKey, number>>;
  /** Money put out to work. */
  ventures?: Venture[];
  /** Months in a row lived beneath your station (people talk). */
  beneath?: number;
  ambition?: AmbitionState | null;
  /** Ambitions fulfilled, by key, in order. */
  ambitionsDone?: string[];
  /** WORLD r11: provinces this line knows (explored), sorted; visited ones count too. */
  known?: number[];
  /** WORLD r11: who held each known province when it was last seen (-1 open country). */
  seenOwner?: Record<number, number>;
  /** WORLD r11: leads heard of in the papers and the taverns. */
  leads?: LifeLead[];
  /** WORLD r11: culture goods carried to sell (they count against the loads you can carry). */
  wares?: Partial<Record<WareId, number>>;
  /** LIFE (r11): how your work runs itself. */
  work?: WorkState;
  /** LIFE (r11): your name with the law and the underworld. */
  crime?: CrimeState;
  /** LIFE (r11): people in your service. */
  people?: Follower[];
  /** HIRING (cq-trade): notices you've put up for places to fill (Notices.ts). */
  notices?: JobNotice[];
  /** LIFE (r11): a company of your own under arms. */
  company?: Company | null;
  /** LIFE (r11): contracts offered to you, and those you've taken. */
  contracts?: Contract[];
  /** LIFE (r11): boats you own, each where you left it. */
  boats?: Boat[];
  /** LIFE (r11): counts up whenever something needs you (it stops a skip ahead). */
  wake?: number;
  /** LIFE (r11): what last needed you. */
  wakeWhy?: string;
  /** SOCIETY (r11): tongues learned by the character played now (points, 100 a level). */
  tongues?: { c: number; pts: Record<TongueId, number> };
  /** SOCIETY (r11): letters written and received. */
  post?: Letter[];
  /** SOCIETY (r11): lovers outside a marriage. */
  affairs?: Affair[];
  /** SOCIETY (r11): other people's secrets you know. */
  secrets?: Secret[];
  /** SOCIETY (r11): a scandal people are talking about. */
  scandal?: { until: number; text: string } | null;
  /** SOCIETY (r11): a settlement being got up. */
  founding?: Founding | null;
  /** SOCIETY (r11): a nation waiting for you to set up its government. */
  constitute?: { n: number; until: number; free: boolean } | null;
  /** MAP (r12): achievements earned in this game, by key: the day. */
  achieved?: Record<string, number>;
  /** MAP (r12): counts some achievements wait on (days at sea, on a winter road). */
  achCount?: Record<string, number>;
  /** LEDGER (r15): the month's books so far (every coin in and out, by where it came from). */
  books?: MonthBooks;
  /** LEDGER (r15): the last months' statements, newest last. */
  statements?: Statement[];
  /** EVENTS (r15): how often each event (and each trade's matter) has come to this line. */
  evSeen?: EventsSeen;
  /** INTRIGUE (r15): on the way to a gathering you said yes to (and home after). */
  attend?: Attendance | null;
  /** LABOUR (r15): those held in bondage or bound by indenture, and how they're kept. */
  bondage?: Bondage;
  /** CHAMBER (r16): small talk kept fresh: the lines said lately, the last levee's faces. */
  chatter?: Chatter;
  /** POLLS (r16): the canvass at a poll you stand in, its last result, your seat's record, your paper's puffing. */
  polls?: PollsLife;
  /** CHAIR (r16): the road to the chair (steps reached), the house, following the government, marks of greatness. */
  chair?: LifeChair;
  /** ECON (r17): leave from your work (or a county office): granted, overstayed, asked. */
  leave?: LeaveState;
  /** LIFE (r21): the skill scale, study, marks (a coward, the pox), the bawdy house. */
  r21?: LifeR21;
  /** SHIPS (r21): travelling with another player (their seat): you go where they go. */
  party?: Party | null;
  /** SHIPS (r21): landed on a shore with no port; the ship that brought you lies off it a while. */
  lying?: Lying | null;
  /** LEGACY (r21): each character of the line as their part in it ended (Legacy.ts). */
  legacy?: LifeLegacy;
  /** LABOUR2 (r21): a house in the intercolonial trade in people (BondTrade.ts). */
  bondTrade?: TradeHouse | null;
  /** DLC (r21): what this seat's account owns of Conquest's DLC (set by the server). */
  dlc?: LifeDlc;
  /** DLC (r21): your part in the 1776 campaign: a commission, spying. */
  r76?: LifeR76;
  /** DLC (r21): the legends you've heard of and how far you've followed them (yours alone). */
  legends?: LegendsState;
}

/** A character a player designs before they begin (or drop into a world). */
export interface LifePlan {
  /** Power or native nation key. */
  origin: string;
  /** Province index to begin in, held by that nation. */
  home: number;
  first: string;
  family: string;
  female: boolean;
  /** 16 to 40. */
  age: number;
  religion: Religion;
  face: number;
  /** How they look (Appearance.ts); generated if absent. */
  look?: import("./Appearance").Appearance;
  sigil: Sigil;
  frame: string;
  motto: string;
  background: BackgroundId;
  /** Attributes: 5 each to start, points moved between them. */
  stats: Stats;
  /** Points bought on top of the background. */
  skills: Partial<Record<Skill, number>>;
  traits: TraitId[];
}

// ---------------------------------------------------------------- movements and politics

export type MovementGoal =
  | "reform"
  | "overthrow"
  | "independence"
  | "expel"
  // WAR (r17): a town's rising against its foreign rulers: back to its old
  // owner, or a free town of its own.
  | "restore"
  | "free";

export interface Movement {
  id: number;
  /** "bacon", "liberty"... or "own" for one a character founded. */
  key: string;
  name: string;
  goal: MovementGoal;
  /** The nation it means to change, or to drive out. */
  against: number;
  /** A native movement: the people it fights for (a nation index), or -1. */
  people: number;
  /** Where it has its followers. */
  region: number[];
  founded: number;
  /** Who leads it (a character), or -1. */
  leader: number;
  members: number[];
  /** How many ordinary people back it, 0 to 100. */
  support: number;
  /** Muskets and powder put by. */
  arms: number;
  status: "brewing" | "risen" | "won" | "crushed" | "faded";
  /** The rebel host while risen (a nation index), or -1. */
  rebels: number;
  rose: number;
  ended: number;
  /** A historical movement rises by itself around this day, or -1. */
  due: number;
  /** It fades if it hasn't risen by this day. */
  fades: number;
  text: string;
}

/** A colony's (or native nation's) government that players can join. */
export interface Polity {
  nation: number;
  /** "House of Burgesses", "the council fire". */
  name: string;
  /** Members of the assembly (character ids). */
  assembly: number[];
  seats: number;
  /** Day of the next election. */
  election: number;
  /** Standing at the next election: characters and their campaign points. */
  candidates: {
    c: number;
    points: number;
    /** POLLS (r16): a challenger put up against a player: the day he began canvassing. */
    since?: number;
  }[];
}

// ---------------------------------------------------------------- people

export type PopClass =
  | "laborers"
  | "artisans"
  | "merchants"
  | "gentry"
  | "clergy"
  | "tribe";

export const POP_CLASSES: readonly PopClass[] = [
  "laborers",
  "artisans",
  "merchants",
  "gentry",
  "clergy",
  "tribe",
];

export type Religion =
  | "anglican"
  | "puritan"
  | "catholic"
  | "reformed"
  | "lutheran"
  | "native";

export interface Pop {
  cls: PopClass;
  culture: string;
  religion: Religion;
  size: number;
  /** Savings in gold. */
  wealth: number;
  /** Share of needs met last month: [food, everyday, luxury], 0 to 1. */
  met: [number, number, number];
  /** Income last month, in gold. */
  income: number;
}

// ---------------------------------------------------------------- places

export type BuildingKind =
  | "farm"
  | "plantation"
  | "tradingpost"
  | "mine"
  | "lumbercamp"
  | "port"
  | "fort"
  | "smithy"
  | "gunsmith"
  | "weaver"
  | "church"
  | "courthouse";

/** A temporary effect from an event or decision. */
export interface Modifier {
  key: string;
  label: string;
  until: number;
  fx: Partial<Record<ModFx, number>>;
}

export type ModFx =
  | "unrest"
  | "production"
  | "tax"
  | "favor"
  | "colonists"
  | "admin"
  | "morale"
  | "growth"
  | "disease"
  | "opinion"
  | "autonomy";

export interface Province {
  /** Nation index, or -1 for open wilderness. */
  owner: number;
  /** A nation at war with the owner holding it, or -1. */
  occupier: number;
  pops: Pop[];
  /** Building levels. */
  b: Partial<Record<BuildingKind, number>>;
  build: { kind: BuildingKind; start: number; done: number } | null;
  /** A colony being founded: by whom, and the days it started and is done. */
  colony: { by: number; start: number; done: number } | null;
  recruits: { type: RegType; start: number; done: number }[];
  /** A siege under way: by whom, and how far along (0 to 100). */
  siege: { by: number; start: number; progress: number } | null;
  /** 0 to 100; revolt at 100. Set monthly from its causes. */
  unrest: number;
  /** War damage, 0 to 1; production is cut by it, and it heals. */
  devastation: number;
  /** Day it's fully part of its owner's realm; 0 if it is. */
  integrate: number;
  /** How worn out the fur grounds are, 0 to 1. */
  depletion: number;
  /** A palisade outpost someone built here (it may not own the land). */
  outpost: { by: number; since: number } | null;
  /** A rich seam, run or soil: +50% of its good. Found by exploring. */
  rich: boolean;
  /** What it made last month (for the economy view). */
  made: Partial<Record<Good, number>>;
  mods: Modifier[];
}

// ---------------------------------------------------------------- nations

export interface Market {
  /** Price of each good this month. */
  price: Record<Good, number>;
  /** In the warehouses, carried into next month. */
  stock: Record<Good, number>;
  /** Last month: made here, shipped in, and traded in from natives. */
  supply: Record<Good, number>;
  /** Last month: wanted by people, workshops and soldiers. */
  demand: Record<Good, number>;
  /** Last month, good by good: where it came from and where it went. */
  flow: GoodsFlow;
}

/** A month of goods: made here, used up (eaten, worn out, spoiled, built with), came in, went out. */
export interface GoodsFlow {
  made: Record<Good, number>;
  used: Record<Good, number>;
  /** Shipped in from Europe, traded in from natives or other nations. */
  came: Record<Good, number>;
  /** Shipped to Europe, traded away. */
  went: Record<Good, number>;
}

/** Ships crossing the Atlantic for one of the colonies. */
export interface Convoy {
  id: number;
  /** Port it sails from or back to. */
  port: number;
  /** Heading for Europe (true) or home to the colony (false). */
  out: boolean;
  departed: number;
  arrive: number;
  cargo: Partial<Record<Good, number>>;
  /** What the cargo cost in the colony (out) or in Europe (home). */
  paid: number;
  /** Outbound: what to buy in Europe for the trip home. */
  orders: Partial<Record<Good, number>>;
  /** Goods the governor bought in Europe (already paid for). */
  ordered?: boolean;
}

export interface LedgerLine {
  label: string;
  value: number;
}

export interface Ledger {
  income: LedgerLine[];
  spending: LedgerLine[];
  net: number;
}

export interface NationStats {
  coloniesFounded: number;
  battlesWon: number;
  battlesLost: number;
  provincesConquered: number;
  provincesLost: number;
  goldEarned: number;
  remitted: number;
  peakProvinces: number;
  peakPeople: number;
  landBought: number;
  /** Provinces held when the game began. */
  startProvinces: number;
}

export type TaxLevel = 0 | 1 | 2;

/** What the crown wants from a colony right now. */
export interface CrownDemand {
  key: "money" | "war" | "mission" | "levy";
  label: string;
  /** Gold, or a nation to fight, or a province for a mission. */
  amount: number;
  target: number;
  made: number;
  due: number;
}

export interface EventChoice {
  label: string;
  /** What it does, in words. */
  tip: string;
}

export interface PendingEvent {
  id: number;
  key: string;
  day: number;
  /** Day the council decides for you (the first choice) if you haven't. */
  expires: number;
  title: string;
  body: string;
  choices: EventChoice[];
  ctx: Record<string, number>;
}

/** A party sent into the wilds: to survey land, or to build an outpost. */
export interface Mission {
  id: number;
  kind: "explore" | "outpost";
  /** The character leading it. */
  leader: number;
  /** Where they set out from, and where they're going. */
  from: number;
  target: number;
  start: number;
  /** Day they reach the target, and the day they're home again. */
  arrive: number;
  home: number;
  /** Heading out, or on the way back. */
  stage: "out" | "back";
  /** Men in the party; hardship thins it, and at 0 it's lost. */
  men: number;
  /** Set when something on the way has already happened. */
  incident: boolean;
  /** The way there, province by province (from first, target last). */
  route: number[];
  /** For each hop of the route: by boat (true) or on foot. */
  sea: boolean[];
  /** Days each hop takes. */
  legs: number[];
}

/** One year's mark in a nation's history, for the end-of-game chart. */
export interface YearMark {
  year: number;
  provinces: number;
  settlers: number;
  gold: number;
  score: number;
}

/** Goods and gold changing hands between two nations. */
export interface TradeTerms {
  /** What the proposer hands over. */
  give: Partial<Record<Good, number>>;
  /** What the proposer gets. */
  get: Partial<Record<Good, number>>;
  /** Gold the proposer pays (negative: the other side pays). */
  gold: number;
}

export interface TradeOffer {
  id: number;
  from: number;
  to: number;
  day: number;
  terms: TradeTerms;
}

// DLC (r21): 1776, "1776: The Revolution" (Campaign1776.ts).
export type StartYear = 1607 | 1650 | 1700 | 1776;

export type NationKind = "power" | "native" | "crown" | "rebels";

export interface Nation {
  id: number;
  key: string;
  /**
   * A crown only enters play to crush a colony's rebellion; rebels are a
   * movement's host under arms. Both have armies and no land of their own.
   */
  kind: NationKind;
  name: string;
  adjective: string;
  color: string;
  alive: boolean;
  /** Crowns: the colony they rule; rebels: the nation they rose against (-1 otherwise). */
  colony: number;
  /** Rebels: their movement's id. */
  movement?: number;
  /** The seat of the human playing it, or null for the computer. */
  player: string | null;
  playerName: string | null;
  culture: string;
  religion: Religion;
  /** Governor (powers) or chief (natives): a character id. */
  ruler: number;
  heir: number;
  council: Record<Seat, number>;
  /** Notables at court who could serve or scheme. */
  court: number[];
  gold: number;
  capital: number;
  horse: boolean;
  strong: boolean;

  // Powers.
  favor: number;
  autonomy: number;
  /** Share of income sent home to the crown, 0 to 0.5. */
  remit: number;
  independent: boolean;
  /** At war with its own crown for independence. */
  rebelling: boolean;
  rebellion: {
    since: number;
    /** Armies the crown has sent, and how many were beaten. */
    expeditions: number;
    beaten: number;
    /** Day the crown took the capital, or -1. */
    capitalLost: number;
  } | null;
  /** Royal honours: 0 none, 1 knight, 2 baronet, 3 baron, 4 earl. */
  title: number;
  tax: TaxLevel;
  /** Goods the governor won't let leave, or come in. */
  noExport: Good[];
  noImport: Good[];
  market: Market;
  convoys: Convoy[];
  /** Day the last convoy sailed for Europe. */
  lastConvoy: number;
  colonists: number;
  nextColonist: number;
  demand: CrownDemand | null;
  warExhaustion: number;

  /** How it feels about every other nation (memories, newest last). */
  relations: Record<number, Memory[]>;
  mods: Modifier[];
  events: PendingEvent[];
  /** Provinces this colony has surveyed (it knows what they yield). */
  explored: number[];
  /** Expeditions and outpost parties out in the wilds. */
  missions: Mission[];
  /** Natives: the colony they pay tribute to, or -1. */
  overlord: number;
  /** Laws a governor has passed (keys). */
  laws?: string[];
  /** SOCIETY (r11): a flag its founders made (else the crown's or the people's). */
  flag?: NationFlag;
  /** SOCIETY (r11): the form of government its founders chose. */
  gov?: GovForm;
  /** SOCIETY (r11): founded by a player's settlement or set up after a rising. */
  founded?: number;
  /** The big moments of its history, for the end of the game. */
  milestones: GameEvent[];
  /** How it stood on each 1 January. */
  yearly: YearMark[];
  /** Day each event key may fire again. */
  cooldowns: Record<string, number>;
  ledger: Ledger;
  stats: NationStats;
  /** Victory points, updated monthly. */
  score: number;
  /** CHAIR (r16): the governor's commission and its term, the lieutenant governor, a petition for his recall, the house's address. */
  chair?: ChairState;
  /** GOV (r21): the governor's desk: duties, a building programme, native affairs, the militia, a motion to break with the crown. */
  desk?: GovDesk;
  /** DLC (r21): the 1776 campaign's record, kept on the United Colonies. */
  r76?: Campaign76;
}

// ---------------------------------------------------------------- armies

export type RegType =
  | "militia"
  | "regulars"
  | "dragoons"
  | "artillery"
  | "warriors"
  | "riders";

export interface Regiment {
  type: RegType;
  men: number;
  /** 0 (broken) to 1 (fresh). */
  morale: number;
  /** The province the men were drafted from (they go home when disbanded). */
  home: number;
  /** CROWN (r18): the crown's own from Europe: "war" go home at the peace; "fort" keep a fortress. */
  crown?: "war" | "fort";
}

export interface Army {
  id: number;
  owner: number;
  /** Where it is, or where it's leaving from while on the move. */
  prov: number;
  regs: Regiment[];
  /** Provinces still to go to, next first. */
  path: number[];
  /** Day it left `prov` for path[0], or -1 when not moving. */
  depart: number;
  /** Day it reaches path[0]. */
  arrive: number;
  /** The current hop is by sea. */
  sea: boolean;
  /** Fleeing a lost battle: won't fight until it gets where it's going. */
  retreating: boolean;
  /** Day it arrived where it is (decides who defends in a battle). */
  arrived: number;
  /** Where it came from (-1 if raised here), for river crossings. */
  from: number;
  /** Leading it: a character, or -1. */
  commander: number;
  /** Food on hand, 0 (starving) to 1 (full wagons). */
  supply: number;
}

// ---------------------------------------------------------------- diplomacy

export interface War {
  a: number;
  b: number;
  /** Who declared it. */
  by: number;
  start: number;
  /** Why, in words ("Land encroachment", "War in Europe"). */
  why: string;
  /** Battles won and men lost by each side: [a's, b's]. */
  won: [number, number];
  lost: [number, number];
  /** Declared by the crowns in Europe. */
  europe: boolean;
}

export interface Truce {
  a: number;
  b: number;
  until: number;
}

export type TreatyKind = "trade" | "alliance" | "access";

export interface Treaty {
  kind: TreatyKind;
  a: number;
  b: number;
  since: number;
}

/** What a peace would settle: provinces each side hands over, and gold. */
export interface PeaceTerms {
  /** Provinces the receiver gives to the proposer. */
  take: number[];
  /** Provinces the proposer gives back to the receiver. */
  give: number[];
  /** Gold the receiver pays (negative: the proposer pays). */
  gold: number;
  /** A native receiver becomes the proposer's tributary. */
  subjugate?: boolean;
}

export interface PeaceOffer {
  id: number;
  from: number;
  to: number;
  day: number;
  terms: PeaceTerms;
}

export interface Marriage {
  a: number;
  b: number;
  day: number;
}

// ---------------------------------------------------------------- battles

export interface BattleFactor {
  label: string;
  /** Multiplier on that side's strength: 1.2 = +20%. */
  value: number;
}

export interface BattleSide {
  nations: number[];
  commander: string | null;
  regs: Partial<Record<RegType, number>>;
  men: number;
  lost: number;
  moraleEnd: number;
  factors: BattleFactor[];
  /** Fighting strength at the start: men × training × morale × factors. */
  power: number;
}

export interface BattleReport {
  id: number;
  day: number;
  prov: number;
  attacker: BattleSide;
  defender: BattleSide;
  /** Each day's fighting: what each side lost. */
  rounds: { lost: [number, number]; note: string | null }[];
  /** 0: the attacker won; 1: the defender held. */
  winner: 0 | 1;
  /** Luck with a name: the weather and commanders' moments. */
  luck: string[];
  outcome: "retreated" | "destroyed";
}

// ---------------------------------------------------------------- events

export type GameEvent =
  | { k: "colony"; day: number; n: number; p: number }
  | {
      k: "built";
      day: number;
      n: number;
      p: number;
      b: BuildingKind;
      lvl: number;
    }
  | { k: "raised"; day: number; n: number; p: number; t: RegType }
  | {
      k: "battle";
      day: number;
      id: number;
      p: number;
      a: number[];
      d: number[];
      w: 0 | 1;
    }
  | { k: "siege"; day: number; n: number; p: number; from: number }
  | { k: "occupied"; day: number; n: number; p: number; from: number }
  | { k: "freed"; day: number; n: number; p: number }
  | { k: "ceded"; day: number; n: number; p: number; from: number }
  | { k: "razed"; day: number; n: number; p: number; from: number }
  | { k: "war"; day: number; n: number; on: number; why: string }
  | { k: "peace"; day: number; n: number; with: number }
  | { k: "offer"; day: number; n: number; to: number }
  | { k: "refused"; day: number; n: number; by: number }
  | { k: "treaty"; day: number; n: number; with: number; t: TreatyKind }
  | { k: "untreaty"; day: number; n: number; with: number; t: TreatyKind }
  | {
      k: "bought";
      day: number;
      n: number;
      p: number;
      from: number;
      gold: number;
    }
  | { k: "gift"; day: number; n: number; to: number; gold: number }
  | { k: "fallen"; day: number; n: number; by: number }
  | { k: "colonists"; day: number; n: number; count: number }
  | { k: "convoy"; day: number; n: number; out: boolean; gold: number }
  | { k: "revolt"; day: number; n: number; p: number }
  | { k: "died"; day: number; n: number; c: number; cause: string }
  | { k: "born"; day: number; n: number; c: number }
  | { k: "married"; day: number; n: number; a: number; b: number }
  | { k: "succession"; day: number; n: number; c: number; how: string }
  | {
      k: "scheme";
      day: number;
      n: number;
      c: number;
      s: SchemeKind;
      done: boolean;
    }
  | { k: "story"; day: number; n: number; title: string; text: string }
  | { k: "crown"; day: number; n: number; text: string }
  | { k: "europe"; day: number; a: number; b: number; war: boolean }
  | { k: "independence"; day: number; n: number; won: boolean | null }
  | { k: "over"; day: number; winner: number }
  | {
      k: "mission";
      day: number;
      n: number;
      p: number;
      kind: "explore" | "outpost";
      /** "back" (home safe), "done" (arrived), "lost" (never came back). */
      result: "done" | "back" | "lost";
      c: number;
      text: string;
    }
  | {
      k: "deal";
      day: number;
      n: number;
      with: number;
      status: "done" | "refused" | "offered";
      terms: TradeTerms;
    }
  | { k: "tributary"; day: number; n: number; by: number; free: boolean }
  | { k: "abandoned"; day: number; n: number; p: number }
  | {
      k: "news";
      day: number;
      n: number;
      text: string;
      p?: number;
      /** Only news to the nation's own people (an election). */
      local?: boolean;
    }
  | {
      k: "ordered";
      day: number;
      n: number;
      goods: Partial<Record<Good, number>>;
      gold: number;
    };

// ---------------------------------------------------------------- the game

export type Difficulty = "easy" | "normal" | "hard";

export interface GameSettings {
  /** The game ends on 1 January of this year (1776). */
  endYear: number;
  difficulty: Difficulty;
  seed: number;
  /** The year it begins (1 January); 1607 if not given. */
  start?: StartYear;
}

/** A player at the start: the character they made. */
export interface PlayerSeat {
  seat: string;
  name: string;
  plan: LifePlan;
}

export interface Europe {
  /** Price of each good on the home markets. */
  price: Record<Good, number>;
  /** How much of each good reached Europe lately (prices sag under it). */
  glut: Record<Good, number>;
  /** Tension between the crowns, by power index pair "a-b", 0 to 100. */
  tension: Record<string, number>;
  /** Crowns at war in Europe: "a-b" pairs and when it started. */
  wars: Record<string, number>;
}

export interface GameState {
  version: number;
  settings: GameSettings;
  /** Days since 1 January 1607. */
  day: number;
  /** The day the game began. */
  startDay: number;
  endDay: number;
  rng: number;
  nextId: number;
  provinces: Province[];
  nations: Nation[];
  chars: Record<number, Character>;
  armies: Army[];
  wars: War[];
  truces: Truce[];
  treaties: Treaty[];
  offers: PeaceOffer[];
  /** Trade proposals waiting on another player. */
  deals: TradeOffer[];
  europe: Europe;
  /** Most recent battles, newest last. */
  battles: BattleReport[];
  over: boolean;
  winner: number;
  /** The players' lives, one per seat that has played. */
  lives: Life[];
  /** Townsfolk met in each province (character ids), seeded on a first visit. */
  locals: Record<number, number[]>;
  movements: Movement[];
  /** Assemblies and councils, by nation index. */
  polities: Record<number, Polity>;
  /** People on the road between towns (merchants, preachers, messengers). */
  travellers?: Traveller[];
  /** What people are saying, spreading out from where it happened. */
  rumours?: Rumour[];
  /** WORLD r11: each province's own market, where anyone has traded or something has shaken it. */
  markets?: Record<number, ProvMarket>;
  /** WORLD r11: stories going round (gold, wrecks, treasure), true or not. */
  leads?: WorldLead[];
  /** SOCIETY (r11): local offices and gatherings. */
  society?: SocietyState;
  /** POWER (r12): the council, bills, trials and newspapers. */
  power?: PowerState;
  /** PARTNERS (r13): firms, and the articles going between partners. */
  partners?: PartnersState;
  /** DICE (r14): the tables of Liar's dice in the taverns. */
  dice?: DiceState;
  /** EVENTS (r21): the tables of vingt-et-un in the taverns. */
  cards?: CardsState;
  /** SEA (r15): the hurricanes, cruises and voyages, and privateers fitting out. */
  sea?: SeaState;
  /** INTRIGUE (r15): schemes, kept lovers, betrothals and guards. */
  intrigue?: IntrigueState;
  /** ECON (r17): bonds between people (each player is sent only their own). */
  loans?: LoanState;
  /** TOWNS (r17): newcomers, what was ruined, and the towns' public works. */
  towns?: TownsState;
  /** WAR (r17): claims on lost towns, and towns in a ferment under foreign rule. */
  reclaim?: ReclaimState;
  /** CROWN (r18): regiments from Europe, fortress garrisons, petitions for an expedition. */
  crown?: CrownState;
  /** GOV (r21): expeditions under way, past, and petitions for grants. */
  exped?: ExpedState;
}

export type TravellerKind =
  | "merchant"
  | "trader"
  | "preacher"
  | "pedlar"
  | "official"
  | "messenger"
  | "family"
  | "drover"
  | "envoy";

export type TravelMode = "foot" | "wagon" | "pack" | "horse" | "ship" | "canoe";

/** Someone of the world on a journey, stopping a while, then going home. */
export interface Traveller {
  id: number;
  c: number;
  kind: TravellerKind;
  mode: TravelMode;
  home: number;
  /** Where they are (or are leaving, while on the road). */
  prov: number;
  path: number[];
  sea: boolean[];
  /** On the road: the day they left `prov` and the day they reach path[0]; -1 when stopped. */
  depart: number;
  arrive: number;
  /** Stopped: the day they move on. */
  until: number;
  dest: number;
  /** On the way home. */
  back: boolean;
  /** A letter for a player: their seat, and the event it brings. */
  letter?: { seat: string; key: string; from: number };
}

/** Talk that spreads from where something happened, at a rider's pace. */
export interface Rumour {
  id: number;
  day: number;
  p: number;
  text: string;
  /** Who it's about, or -1. */
  about: number;
  tone?: "good" | "bad";
  /** Wave 2 (r11): a story behind a lead (heard by listening, not in the news). */
  lead?: boolean;
  /** Wave 2 (r11): the town's own business (a poll): news only in that town. */
  local?: boolean;
}

// ---------------------------------------------------------------- commands

export type Command =
  | { k: "colonize"; p: number }
  | { k: "build"; p: number; b: BuildingKind }
  | { k: "recruit"; p: number; t: RegType }
  | { k: "move"; a: number; to: number }
  | { k: "stop"; a: number }
  | { k: "split"; a: number }
  | { k: "merge"; a: number; b: number }
  | { k: "disband"; a: number }
  | { k: "lead"; a: number; c: number }
  | { k: "war"; n: number }
  | { k: "peace"; n: number; terms: PeaceTerms }
  | { k: "answer"; offer: number; yes: boolean }
  | { k: "treaty"; n: number; t: TreatyKind }
  | { k: "untreaty"; n: number; t: TreatyKind }
  | { k: "gift"; n: number; gold: number }
  | { k: "buy"; p: number }
  | { k: "tax"; level: TaxLevel }
  | { k: "remit"; share: number }
  | { k: "ban"; good: Good; export: boolean; on: boolean }
  | { k: "appoint"; seat: Seat; c: number }
  | { k: "dismiss"; seat: Seat }
  | { k: "marry"; a: number; b: number }
  | { k: "confront"; c: number }
  | { k: "event"; id: number; choice: number }
  | { k: "demand"; pay: boolean }
  | { k: "independence" }
  | { k: "expedition"; c: number; p: number }
  | { k: "outpost"; c: number; p: number }
  | { k: "deal"; n: number; terms: TradeTerms }
  | { k: "dealAnswer"; deal: number; yes: boolean }
  | { k: "order"; goods: Partial<Record<Good, number>> }
  | { k: "abandon"; p: number }
  | { k: "tribute"; n: number }
  | { k: "release"; n: number };

/** Things done to or with another person. */
export type PersonAct =
  | "talk"
  | "flatter"
  | "insult"
  | "work"
  | "borrow"
  | "gift"
  | "befriend"
  | "court"
  | "propose"
  | "rumour"
  | "duel"
  | "recruit"
  | "patron"
  | "bribe"
  | "join"
  | "mentor"
  | "promote"
  | "quit"
  | "hire"
  | "trade"
  // SOCIETY (r11)
  | "tryst"
  | "pry"
  | "blackmail"
  | "seek"
  | "tongue"
  | "settle";

export const PERSON_ACTS: readonly PersonAct[] = [
  "talk",
  "flatter",
  "gift",
  "befriend",
  "mentor",
  "court",
  "propose",
  "work",
  "promote",
  "quit",
  "hire",
  "trade",
  "borrow",
  "patron",
  "bribe",
  "recruit",
  "join",
  "rumour",
  "insult",
  "duel",
  // SOCIETY (r11)
  "tryst",
  "tongue",
  "seek",
  "settle",
  "pry",
  "blackmail",
];

/** The few things a governor (or sachem) decides for their nation. */
export type GovLever =
  | { l: "tax"; level: TaxLevel }
  | { l: "raise"; p: number }
  | { l: "build"; p: number; b: BuildingKind }
  | { l: "war"; n: number }
  | { l: "peace"; n: number }
  | { l: "remit"; share: number }
  /** Pass or repeal a law. */
  | { l: "law"; law: string; on: boolean }
  /** Put someone on the council. */
  | { l: "appoint"; seat: Seat; c: number }
  /** Pay for a public work. */
  | { l: "project"; key: string; p: number };

export type MovementAct = "join" | "leave" | "found" | "rise" | "lead";

/** What a player's character can do; the server runs these for their seat. */
export type LifeCommand =
  /** Set out for a province (by sea from a port where it's quicker). */
  | { k: "travel"; to: number; bySea?: boolean }
  /** Stop at the next place on the road. */
  | { k: "halt" }
  /** Something to do at a place here (pray, stand a round, write a pamphlet). */
  | { k: "act"; place: PlaceKind; act: string; arg?: number }
  /** Take a job a place here offers. */
  | { k: "job"; place: PlaceKind; job: JobKind }
  | { k: "quit"; how?: "now" | "notice" | "stay" } // WORK (r21): at once, with notice, or take it back
  | {
      k: "person";
      c: number;
      act: PersonAct;
      arg?: number;
      /** Trading with another player: goods for coins. */
      good?: Good;
      qty?: number;
    }
  | { k: "lifestyle"; v: Lifestyle }
  | { k: "heir"; c: number }
  | { k: "will"; share: boolean }
  | { k: "event"; id: number; choice: number }
  /** Buy (qty > 0) or sell (qty < 0) goods at the market here. */
  | { k: "trade"; good: Good; qty: number }
  | { k: "repay"; to: number }
  /** Watching: become someone in the world. */
  | { k: "takeover"; c: number }
  /** Go into a place here (the tavern, the church, home). */
  | { k: "enter"; area: PlaceKind }
  /** Set yourself a goal (or give it up with null). */
  | { k: "ambition"; key: string | null; arg?: string }
  /** Buy, improve or sell property; let a hand go. */
  | {
      k: "property";
      act:
        | "house"
        | "land"
        | "expand"
        | "sell"
        | "dismiss"
        | "endow"
        /** Sell shares (a venture), or sell off a kept thing. */
        | "cash"
        | "unkit";
      /** The kept thing to sell off. */
      kit?: KitKey;
      id?: number;
      c?: number;
      what?: string;
    }
  /** The army you command: split it, merge another into it, raise volunteers, storm a siege. */
  | {
      k: "army";
      act: "split" | "merge" | "recruit" | "assault";
      b?: number;
    }
  /** Take command of an army (or -1 to give it up). */
  | { k: "command"; army: number }
  /** March the army you command. */
  | { k: "march"; to: number }
  | {
      k: "movement";
      act: MovementAct;
      id?: number;
      goal?: MovementGoal;
      name?: string;
    }
  /** Stand for the assembly at the next election. */
  | { k: "stand" }
  | { k: "gov"; lever: GovLever }
  /** Sail for Europe (taking the heir, or leaving them to carry on). */
  | { k: "europe"; takeHeir: boolean }
  /** Turn down an invitation to Europe. */
  | { k: "decline" }
  // WORLD (r11): the province market, leads, gifts of goods.
  /** Buy (qty > 0) or sell (qty < 0) a good or a ware at the market here. */
  | { k: "market"; item: TradeItem; qty: number }
  /** Work a lead here (prospect, pan, dive...), or forget it. */
  | { k: "lead"; id: number; act: LeadAct | "drop" }
  /** Present a load of goods to the council or the elders here (native gift-giving). */
  | { k: "present"; item: TradeItem }
  // ---- ART (r11)
  /** Sit for a new likeness: a portrait from the gallery, tuned (Appearance.ts). */
  | { k: "likeness"; look: import("./Appearance").Appearance }
  // LIFE (r11): work that runs itself, trades taken up, crime and the law,
  // your people, your boats, contracts.
  | { k: "effort"; v: Effort }
  | { k: "takeup"; job: JobKind; place: PlaceKind }
  | { k: "crime"; act: string; c?: number; arg?: number }
  | { k: "law"; act: string; c?: number; arg?: number }
  | {
      k: "people";
      act: string;
      id?: number;
      c?: number;
      arg?: number;
      to?: number;
      kind?: string;
    }
  | {
      k: "boat";
      act: string;
      id?: number;
      kind?: string;
      arg?: number;
      use?: string;
      name?: string;
    }
  | { k: "sail"; to: number; boat: number }
  // HIRING (cq-trade): notices for places to fill (Notices.ts).
  | {
      k: "notice";
      /** post, withdraw, take, decline. */
      act: string;
      for?: NoticeFor;
      role?: string;
      pay?: number;
      need?: number;
      /** The notice, and an applicant to it. */
      id?: number;
      app?: number;
    }
  | { k: "contract"; act: string; id: number; arg?: number }
  // SOCIETY (r11): letters, gatherings, local office, tongues, settlements.
  | SocietyCommand
  // POWER (r12): offices' powers, the council, bills, trials and the press.
  | PowerCommand
  // HOME (r12): the household: rooms, servants, letting, family time, the house you live in.
  | HomeCommand
  // EDU (r13): the children sent to school, bound apprentice, or to college.
  | EduCommand
  // PARTNERS (r13): business partnerships.
  | PartnersCommand
  // DICE (r14): Liar's dice in the tavern.
  | DiceCommand
  // BUSINESS (r15): a business of your own, its hands and manager; a trading company.
  | BusinessCommand
  // SEA (r15): cruises, voyages, the privateering company.
  | SeaCommand
  // INTRIGUE (r15): seduction, plots, betrothals and weddings, private letters.
  | IntrigueCommand
  // LABOUR (r15): bondage, treated as history.
  | LabourCommand
  // POLLS (r16): money spent on a poll (treating, the sheriff, a patron).
  | PollsCommand
  // CHAIR (r16): the governor's chair: a petition for his recall, the house's
  // address, the lieutenancy, following the government, marks of greatness.
  | ChairCommand
  // ECON (r17): bonds (lending and borrowing on terms), leave from work,
  // a merchant's venture for home.
  | EconCommand
  // TOWNS (r17): the town's public works: propose, petition, vote, subscribe.
  | TownsCommand
  // WAR (r17): a town under foreign rule: stirring it up, its plot.
  | ReclaimCommand
  // CROWN (r18): a petition to the crown for an expedition to retake a town.
  | CrownCommand
  // LIFE (r21): positions for your own people, the bawdy house.
  | LifeR21Command
  // SHIPS (r21): a ship's company, charters, refits, her stays; travelling parties.
  | ShipCommand
  | PartyCommand
  // WORK (r21): a business's staff; partnership offers; the work itself.
  | WorkR21Command
  // EVENTS (r21): vingt-et-un at the tavern.
  | CardsCommand
  // GOV (r21): expeditions; the governor's desk and a motion to break with the crown.
  | ExpedCommand
  | DeskCommand
  // LABOUR2 (r21): an overseer; those held at your businesses; a house in the trade.
  | Labour2Command
  // DLC (r21): the 1776 campaign; Legends.
  | DlcCommand
  // CQTUT (r26): a first life's lessons.
  | TutorialCommand
  // CQFAM (r27): a child heir's guardian, and the years skipped to coming of age.
  | WardCommand
  // CQFAM (r27): which of the colonies you rule the government pages are for.
  | { k: "govern"; n: number };

/** What changed since the last delta, for sending to players. */
export interface GameDelta {
  day: number;
  prov?: Record<number, Province>;
  /** Changed armies; null means it's gone. */
  armies?: Record<number, Army | null>;
  nations?: Record<number, Nation>;
  chars?: Record<number, Character>;
  wars?: War[];
  truces?: Truce[];
  treaties?: Treaty[];
  offers?: PeaceOffer[];
  deals?: TradeOffer[];
  europe?: Europe;
  battles?: BattleReport[];
  events?: GameEvent[];
  over?: { winner: number };
  /** Lives that changed, by seat. */
  lives?: Record<string, Life>;
  /** Provinces whose townsfolk changed. */
  locals?: Record<number, number[]>;
  movements?: Movement[];
  polities?: Record<number, Polity>;
  travellers?: Traveller[];
  rumours?: Rumour[];
  /** WORLD r11: markets that changed; null means it's back to normal. */
  markets?: Record<number, ProvMarket | null>;
  /** WORLD r11: the leads going round, when any changed. */
  leads?: WorldLead[];
  /** WORLD r11: only the changed fields of provinces, nations and lives already sent. */
  provPatch?: Record<number, Partial<Province>>;
  nationPatch?: Record<number, Partial<Nation>>;
  lifePatch?: Record<string, Partial<Life>>;
  /** SOCIETY (r11): offices and gatherings that changed. */
  society?: SocietyDelta;
  /** POWER (r12): the council, trials and papers that changed. */
  power?: PowerDelta;
  /** PARTNERS (r13): firms and offers that changed. */
  partners?: PartnersDelta;
  /** DICE (r14): the tables, when any changed (each player's copy hides the others' dice). */
  dice?: DiceState;
  /** EVENTS (r21): the card tables, when any changed (each player's copy hides the others' cards). */
  cards?: CardsState;
  /** SEA (r15): the hurricanes, cruises and voyages, when any changed. */
  sea?: SeaState;
  /** INTRIGUE (r15): when any changed (each player's copy holds only their own schemes). */
  intrigue?: IntrigueState;
  /** ECON (r17): bonds, when any changed (each player's copy holds only their own). */
  loans?: LoanState;
  /** TOWNS (r17): newcomers, ruins and public works, when any of them changed. */
  towns?: TownsDelta;
  /** WAR (r17): claims and towns in a ferment, when any changed (nothing in it is secret). */
  reclaim?: ReclaimState;
  /** CROWN (r18): when any changed (a petition is its colony's secret until it sails). */
  crown?: CrownState;
  /** GOV (r21): expeditions, when any changed (redacted per seat: `expedDeltaForSeat`). */
  exped?: ExpedState;
}

// ---- WORLD (r11)

/** Culture-specific goods, on top of the colonies' ten goods (Wares.ts). */
export type WareId =
  | "woollens"
  | "brandy"
  | "wine"
  | "cochineal"
  | "chocolate"
  | "finecloth"
  | "spices"
  | "gin"
  | "brazilwood"
  | "iron"
  | "wampum"
  | "maize"
  | "deerskins"
  | "canoes"
  | "pottery"
  | "robes";

/** Anything bought and sold at a market: one of the ten goods, or a ware. */
export type TradeItem = Good | WareId;

/** A sudden turn in a market: a poor harvest, a glut, a scare, a strike nearby. */
export interface MarketShock {
  /** What it touches: an item, "food", or "all". */
  item: TradeItem | "food" | "all";
  /** Price multiplier while it lasts. */
  mul: number;
  until: number;
  why: string;
}

/** A province's own market: what's been bought and sold there lately. */
export interface ProvMarket {
  /**
   * Loads sold in (positive, a glut) or bought out (negative) by players and
   * traders, as of day `d`; it eases back to nothing as the town eats, makes
   * and ships things.
   */
  net: Partial<Record<TradeItem, number>>;
  d: number;
  /** Prices at the start of each recent month, oldest first (up to 6). */
  hist?: Partial<Record<TradeItem, number[]>>;
  shocks?: MarketShock[];
}

export type LeadKind =
  | "gold"
  | "silver"
  | "wreck"
  | "mine"
  | "treasure"
  | "land"
  | "crew"
  | "outlaw"
  | "furs"
  | "pearls"
  | "inheritance"
  | "spring";

/** Ways of working a lead once you're there. */
export type LeadAct =
  | "prospect"
  | "pan"
  | "mine"
  | "dive"
  | "dig"
  | "search"
  | "survey";

/** A story going round: gold in the hills, a wreck on the reef. Some are true. */
export interface WorldLead {
  id: number;
  kind: LeadKind;
  p: number;
  day: number;
  /** Talk of it dies away after this day. */
  until: number;
  text: string;
  /** The chance it's true, as first told (0 to 1). */
  odds: number;
  /** Decided the first time anyone works it properly (null until then). */
  real: boolean | null;
  /** What there is to be had, in coins, if it's real. */
  worth: number;
  /** Taken so far, by everyone. */
  taken: number;
  /** Others who've heard and come (they take their share). */
  rush: number;
  /** The day a strike set off a rush, if it did. */
  boom?: number;
  /** Someone in it (an outlaw, an heir), or -1. */
  c: number;
}

/** A lead a life has heard of, and how it's going. */
export interface LifeLead {
  /** The world lead's id. */
  id: number;
  heard: number;
  /** Where you heard it: "the gazette", "talk at the tavern"... */
  from: string;
  /** How far you believe it, 0 to 100 (wiser readers judge closer to the truth). */
  trust: number;
  status: "open" | "working" | "found" | "dry" | "done" | "faded";
  /** Working it now: how, and the day it's done. */
  work?: { act: LeadAct; until: number };
  tries: number;
  /** What came of it last time. */
  note?: string;
}

// ---- ART (r11)
// The portrait gallery's kinds of sitter and a character's look live in
// Sitters.ts and Appearance.ts; `Character.look` and `LifePlan.look` hold a
// look (a gallery portrait and its tuning).

// ---- LIFE (r11)

/** The trades, offices of the law and lines of work added in round 11. */
export type R11JobKind =
  | "blacksmith"
  | "cooper"
  | "tanner"
  | "ropewalker"
  | "shipwright"
  | "carpenter"
  | "miller"
  | "brewer"
  | "distiller"
  | "fisherman"
  | "whaler"
  | "surveyor"
  | "schoolmaster"
  | "midwife"
  | "apothecary"
  | "shopkeeper"
  | "interpreter"
  | "guide"
  | "counsellor"
  | "watch"
  | "militia"
  | "thieftaker"
  | "thief"
  | "fence"
  | "smuggler"
  | "highwayman"
  | "counterfeiter"
  | "pirate";

export type R11BackgroundId =
  | "blacksmith"
  | "cooper"
  | "tanner"
  | "ropewalker"
  | "shipwright"
  | "carpenter"
  | "miller"
  | "brewer"
  | "distiller"
  | "fisherman"
  | "whaler"
  | "surveyor"
  | "schoolmaster"
  | "midwife"
  | "apothecary"
  | "shopkeeper"
  | "tapster"
  | "watchman"
  | "militiaman"
  | "thieftaker"
  | "pickpocket"
  | "smuggler"
  | "footpad"
  | "coiner"
  | "pirate"
  | "guide"
  | "interpreter";

/** How hard you go at your work, day in, day out. */
export type Effort = "shirk" | "steady" | "hard" | "overtime";

/** Your work running itself while you're at your post. */
export interface WorkState {
  effort: Effort;
  /** The day the last matter at work came up. */
  matter?: number;
  /** Shirking: days you got away with it this month, and the last day you were caught. */
  caught?: number;
  /** A task taken on: its key, the day it's due, and what it pays. */
  task?: { key: string; due: number; pay: number; skill: Skill } | null;
  /** WORK (r21): the duty you've put yourself to at work (DutiesData.ts), or the usual. */
  duty?: string;
}

/** Someone the law wants: a rogue with a price on their head. */
export interface Wanted {
  c: number;
  /** Province last seen in. */
  p: number;
  crime: string;
  bounty: number;
  since: number;
}

/** A conviction on the record. */
export interface Conviction {
  day: number;
  crime: string;
  sentence: string;
  p: number;
}

/** Your name with the law and the underworld. */
export interface CrimeState {
  /** How well the underworld knows you, 0 to 100. */
  notoriety: number;
  /** How hard each nation's law is looking for you (by nation index), 0 to 100. */
  heat: Record<number, number>;
  /** Provinces whose den you know. */
  dens: number[];
  record: Conviction[];
  /** In the gaol: where, until when, why, and whether the trial is still to come. */
  jail: {
    p: number;
    until: number;
    charge: string;
    grade: number;
    trial: boolean;
    nation: number;
  } | null;
  /** Burned on the thumb: the mark of a felon spared. */
  branded?: boolean;
  /** Bound and shipped away: until when. */
  transported?: number;
  /** For a lawman: rogues taken up, and bribes taken. */
  arrests?: number;
  bribes?: number;
}

export type FollowerKind =
  | "clerk"
  | "hand"
  | "sword"
  | "rogue"
  | "mate"
  | "guide"
  | "officer"
  // Wave 2 (r11): speaks for you across a barrier.
  | "interpreter"
  // LIFE (r21): learned people for your household (a physician, a tutor).
  | "physician"
  | "tutor";

/** What one of your people is doing while not at your side. */
export interface FollowerTask {
  kind: "trade" | "job" | "boat" | "wait";
  /** Where they are, and the day they're back (or the job's done). */
  p: number;
  back: number;
  /** Trading: the money they took; a band's job: what it is; a boat: its id. */
  stake?: number;
  what?: string;
  boat?: number;
  /** Go again when they're back. */
  repeat?: boolean;
  /**
   * COFFERS (cq-trade): trading again, the stake you set: each time they set
   * out it's topped back up to this from your purse, and what comes back over
   * it stays yours. (Older saves have none: the stake they carry stands in.)
   */
  target?: number;
}

/** HIRING (cq-trade): who a notice is for: your own people, the household's overseer, or a place in an outfit of yours (a ship, a business). */
export type NoticeFor =
  | { kind: "people" }
  | { kind: "overseer" }
  | { kind: string; id: number };

/** HIRING (cq-trade): a notice for a place to fill, in the gazettes and up about the town. */
export interface JobNotice {
  id: number;
  for: NoticeFor;
  /** The place: a ladder's role ("captain"), a kind of follower ("clerk"), or "overseer". */
  role: string;
  /** Coins a month offered, and the least skill (or fitness for the role) you'll take. */
  pay: number;
  need: number;
  /** Where they're to come to. */
  p: number;
  posted: number;
  /** The last day you did anything about it (it lapses when nobody has for long). */
  acted: number;
  apps: JobApplicant[];
  /** Taken down or filled: no more letters (those sent for still come). */
  closed?: boolean;
}

/** HIRING (cq-trade): someone who's written in answer to a notice. */
export interface JobApplicant {
  id: number;
  first: string;
  family: string;
  female: boolean;
  born: number;
  stats: Record<Stat, number>;
  /** Where they write from, and their people there. */
  from: number;
  nation: number;
  /** Their fitness for the place, and what they ask a month. */
  fit: number;
  ask: number;
  wrote: number;
  /** A line of their letter. */
  note: string;
  /** An overseer's way with the work (Labour2.ts). */
  manner?: OverseerManner;
  /** Sent for: the day they arrive (on the way till then). */
  comes?: number;
}

/** Someone in your service: a real character, with wages, loyalty and work of their own. */
export interface Follower {
  id: number;
  c: number;
  kind: FollowerKind;
  rank: number;
  /** Coins a month, or (rogues) a share of the take. */
  wage: number;
  share: number;
  /** 0 to 100: below 20 they may leave, or worse. */
  loyalty: number;
  joined: number;
  task: FollowerTask | null;
  /** Months unpaid. */
  owed?: number;
  /** What they've done for you (trips, jobs, fights). */
  deeds?: number;
  /** LIFE (r21): the position you've given them (a bodyguard, a steward...). */
  post?: PostKey;
}

/** A company of your own under arms: raised, paid and led by you. */
export interface Company {
  name: string;
  kind: "militia" | "rangers" | "regulars" | "warriors";
  men: number;
  /** 0 to 1: how well drilled. */
  drill: number;
  /** 0 to 1. */
  morale: number;
  raised: number;
  /** Taken the field: the army it marches as, or -1. */
  army: number;
  /** Months unpaid. */
  owed?: number;
  /** In the field in wartime, paid by the colony rather than you. */
  inPay?: boolean;
}

export type ContractKind =
  | "escort"
  | "outlaws"
  | "guard"
  | "raid"
  | "explore"
  | "find"
  | "bounty";

/** Work for a sword (or a company) for hire. */
export interface Contract {
  id: number;
  kind: ContractKind;
  /** Who offers it. */
  giver: number;
  /** Where it was offered, and where it's done. */
  from: number;
  target: number;
  pay: number;
  /** Done by this day, or forfeit. */
  due: number;
  /** Strength of the opposition (0 for none). */
  foe: number;
  title: string;
  text: string;
  status: "offered" | "taken" | "done" | "failed";
  /** Guard: days still to stand; the person to escort or find. */
  stay?: number;
  c?: number;
  /** Offered until this day. */
  until: number;
}

export type BoatKind =
  | "canoe"
  | "shallop"
  | "sloop"
  | "schooner"
  | "brig"
  | "ship";

export type BoatUse =
  | "idle"
  | "fishing"
  | "whaling"
  | "trading"
  | "smuggling"
  | "privateering";

/** A boat of your own: it stays in the port where you left it. */
export interface Boat {
  id: number;
  kind: BoatKind;
  name: string;
  /** The port (or shore) where it lies. */
  prov: number;
  /** 0 (a wreck) to 100. */
  condition: number;
  /** Hands aboard (paid by you), and how they feel, 0 to 100. */
  crew: number;
  morale: number;
  use: BoatUse;
  bought: number;
  /** Months the crew's gone unpaid. */
  owed?: number;
  /** A quirk of a second-hand boat ("leaks", "quick"). */
  quirk?: string;
  /** Away on its own work with a skipper (a follower id), back on this day. */
  away?: { back: number; skipper: number; p: number } | null;
  /** SEA (r15): a letter of marque for her (a governor's commission): whose, and from when. */
  marque?: { nation: number; day: number } | null;
  /** SHIPS (r21): her company taken on by name (a role and pay each). */
  roster?: Roster;
  /** SHIPS (r21): the charter she's on. */
  charter?: ShipJob | null;
  /** SHIPS (r21): under way with her own master (nobody of yours need be aboard). */
  way?: ShipWay | null;
  /** SHIPS (r21): stopped at a port on the way (the voyage resumes if it's under two months). */
  stay?: ShipStay | null;
  /** SHIPS (r21): her log, newest last. */
  log?: { day: number; text: string }[];
  /** SHIPS (r21): her name on the waterfront, 0 to 100 (50: nobody knows her yet). */
  rep?: number;
  /** SHIPS (r21): refits done to her (copper, sails, guns, cabins). */
  refits?: RefitKey[];
  /** SHIPS (r21): lying where there's no port: at anchor offshore, or beached. */
  moor?: "anchor" | "beach";
  /** SHIPS (r21): voyages and charters made, all told. */
  voyages?: number;
}

// ---- SOCIETY (r11)
// Lovers outside a marriage, letters to anyone, local offices, tongues,
// gatherings, and new settlements and nations.

/** A tongue people speak (see Tongues.ts for the list). */
export type TongueId = string;

/** How well a tongue is known: none, a few words, conversational, fluent. */
export type TongueLevel = 0 | 1 | 2 | 3;

export type LetterKind =
  | "friendly"
  | "favour"
  | "business"
  | "love"
  | "marriage"
  | "threat"
  | "recommend"
  | "petition"
  | "invite"
  | "introduce"
  | "reply"
  | "blackmail"
  | "news"
  // PARTNERS (r13): articles of copartnership, sent and answered by post.
  | "articles"
  // INTRIGUE (r15): a letter to another player in your own words.
  | "personal";

/** A letter written, carried and (perhaps) answered. */
export interface Letter {
  id: number;
  kind: LetterKind;
  /** Writer and reader (character ids). */
  from: number;
  to: number;
  /** Where it set out from, and where it's bound. */
  origin: number;
  dest: number;
  sent: number;
  /** The day it's read (or was to be). */
  arrive: number;
  /** Some of the way by ship (and so it may be lost). */
  bySea: boolean;
  status: "transit" | "delivered" | "lost";
  /** What it says. */
  text: string;
  /** Coins asked or offered, an office or gathering id, a petition's kind. */
  arg?: number;
  /** Who it's about (a recommendation, an introduction). */
  about?: number;
  /** A letter answering this one. */
  re?: number;
  /** It wants a yes or no from its reader. */
  ask?: boolean;
  /** The answer, once given: yes or no, the reasons, and the words. */
  answer?: { yes: boolean; why: Breakdown; text: string; day: number };
  /** Read by its reader (a player). */
  read?: boolean;
  /** Its reader (a player) has answered, or let it lapse. */
  done?: boolean;
  /** INTRIGUE (r15): a private letter's subject line, if it has one. */
  subject?: string;
}

/** A love outside a marriage, and what's known of it. */
export interface Affair {
  /** The lover. */
  c: number;
  since: number;
  /** 0 to 100: how much people suspect; found out at 100 (or by bad luck). */
  exposure: number;
  /** Found out: by your spouse, theirs, or the whole town. */
  known: ("spouse" | "theirs" | "town")[];
  /** Children of it. */
  kids: number[];
  /** Last secret meeting. */
  met: number;
  /** Someone who knows and wants paying for silence, or -1. */
  blackmailer: number;
  /** It's over (kept a while for the record). */
  ended?: number;
}

/** Something someone would rather nobody knew, and you do. */
export interface Secret {
  of: number;
  /** A lover, or -1. */
  with: number;
  kind: "affair" | "child" | "debt" | "crime";
  learned: number;
  /** The last day they paid you to keep quiet. */
  paid?: number;
}

export type OfficeKey =
  | "watch"
  | "constable"
  | "selectman"
  | "mayor"
  | "justice"
  | "sheriff"
  | "lieutenant"
  | "burgess"
  | "collector"
  | "warden"
  | "council"
  | "warcaptain"
  | "speaker"
  | "sachem"
  | "clanmother"
  | "founder";

/** An office in a town or county (or a native town). */
export interface LocalOffice {
  id: number;
  key: OfficeKey;
  prov: number;
  /** The nation it serves (offices fall vacant when the land changes hands). */
  nation: number;
  /** Who holds it, or -1. */
  holder: number;
  since: number;
  /** Elected: the day of the next election; appointed: -1. */
  election: number;
  /** Standing at the next election (players), with their points. */
  candidates: { c: number; points: number }[];
  /** The last day its holder did its duty. */
  duty: number;
  /**
   * CQFAM (r27): a settlement's proprietorship, its founder gone, held for
   * the player's line (its seat) until the heir comes of age.
   */
  trust?: string;
}

export type GatheringKind =
  | "dinner"
  | "feast"
  | "ball"
  | "cards"
  | "hunt"
  | "social"
  | "frolic"
  | "raising"
  | "wedding"
  | "christening"
  | "funeral"
  | "nfeast"
  | "dance"
  | "council"
  | "greencorn";

/** A dinner, a ball, a wedding: a host, a place, a day and the guests. */
export interface Gathering {
  id: number;
  kind: GatheringKind;
  host: number;
  prov: number;
  venue: PlaceKind;
  day: number;
  /** 1 modest, 2 handsome, 3 grand. */
  scale: number;
  /** What it cost the host. */
  cost: number;
  invited: number[];
  /** Answers: who comes, and the main reason either way. */
  rsvp: Record<number, { yes: boolean; why: string }>;
  /** A wedding's couple, a christening's child, a funeral's dead. */
  about: number[];
  status: "planned" | "on" | "held" | "cancelled";
  /** How it's going: 0 middling, up is good. */
  mood: number;
  /** Turns played (sub-event keys), so none comes twice. */
  played: string[];
  /** Players taking part (seats) and the turns each has still to play. */
  turns: Record<string, number>;
  /** What happened, for the record. */
  lines: string[];
  /** INTRIGUE (r15): a wedding planned from a betrothal (its id), made at its vows. */
  bet?: number;
  /** INTRIGUE (r15): the turns the couple play on the day (else the host's by scale). */
  turnsHost?: number;
}

/** A settlement being got up: where, under whose leave, who's coming. */
export interface Founding {
  target: number;
  /** The governor's leave, or none (squatters). */
  charter: "granted" | "none";
  /** Your own colony, answering to nobody. */
  independent: boolean;
  /** Heads of household who've agreed to come. */
  settlers: number[];
  /** Acres offered each family: 0 none, 1 fifty, 2 a hundred, 3 two hundred and their passage. */
  terms: number;
  /** Coins laid out on supplies. */
  supplies: number;
  stage: "planning" | "underway";
  since: number;
  /** GOV (r21): planted for another crown (that colony's index). */
  under?: number;
}

export type GovForm = "republic" | "commonwealth" | "confederacy" | "kingdom";

/** A new nation's flag: a field, a division in a second colour, a charge. */
export interface NationFlag {
  field: string;
  division:
    | "plain"
    | "pale"
    | "fess"
    | "bend"
    | "cross"
    | "saltire"
    | "canton"
    | "triband"
    | "stripes"
    // DLC (r21): the flags of 1776 (Campaign1776.ts): the British union of
    // 1606, the Continental Colours, the Stars and Stripes of 1777.
    | "union"
    | "continental"
    | "starsstripes";
  second: string;
  charge: Charge;
  chargeColor: string;
}

/** Everything of society kept outside the lives. */
export interface SocietyState {
  /** Town and county offices, by province. */
  offices: Record<number, LocalOffice[]>;
  gatherings: Gathering[];
}

/** What changed in society since the last delta. */
export interface SocietyDelta {
  offices?: Record<number, LocalOffice[]>;
  gatherings?: Gathering[];
}

/** A command for letters, gatherings, offices, tongues and settlements. */
export interface SocietyCommand {
  k: "society";
  act: string;
  id?: number;
  c?: number;
  kind?: string;
  arg?: number;
  about?: number;
  p?: number;
  venue?: PlaceKind;
  /** Days from now. */
  days?: number;
  yes?: boolean;
  list?: number[];
  name?: string;
  adjective?: string;
  color?: string;
  flag?: NationFlag;
  gov?: GovForm;
  offices?: Partial<Record<Seat, number>>;
  free?: boolean;
  /** GOV (r21): plant it for another crown (that colony's index). */
  crown?: number;
}

// ---- POWER (r12)
// One political office at a time; real powers for the county and colony
// offices; the governor's council with its portfolios, votes and factions;
// the assembly's bills; trials played out as scenes; newspapers.

/** The governor's council: the five old seats and three of the colony's own. */
export type CouncilSeat = Seat | "attorney" | "surveyor" | "speaker";

/** A measure put to the council: who brought it, and how each voted. */
export interface CouncilMatter {
  id: number;
  /** What it does if carried (a key of Council.ts MEASURES). */
  key: string;
  title: string;
  text: string;
  /** Who brought it (a character); the governor's own if it's the ruler. */
  by: number;
  /** A province, a nation or a person it's about, or -1. */
  arg: number;
  day: number;
  /** The council divides on this day. */
  until: number;
  /** Character id: 1 aye, -1 no, 0 abstained. */
  votes: Record<number, number>;
  status: "open" | "carried" | "lost";
  /** FIXES (r15): carried, but it couldn't be done (why: "Needs 50 gold."). */
  undone?: string;
}

/** A bill before the colony's assembly. */
export interface Bill {
  id: number;
  key: string;
  title: string;
  /** The member who brought it in. */
  by: number;
  /** The county it's for, or -1. */
  p: number;
  day: number;
  /** Debated in the house, then the governor's assent, then law (or lost, or vetoed). */
  stage: "house" | "governor" | "law" | "lost" | "vetoed";
  /** The day the house divides, or the governor must answer by. */
  until: number;
  ayes: number;
  noes: number;
}

/** A colony's (or native nation's) council beyond the five seats. */
export interface Cabinet {
  n: number;
  /** The colony's own three seats (character ids, -1 empty). */
  attorney: number;
  surveyor: number;
  speaker: number;
  /** How the governor favours each councillor, 0 to 100. */
  favour: Record<number, number>;
  /** Which side each sits with: the governor's friends, or the country party. */
  faction: Record<number, "court" | "country">;
  matters: CouncilMatter[];
  bills: Bill[];
  /** Proclamations in force: key, and the day each lapses. */
  proclaimed: Record<string, number>;
  /** The assembly sent home until this day. */
  prorogued?: number;
  /** A councillor under a cloud: character id, and the day it lifts. */
  scandal: Record<number, number>;
  /** The governor's salary withheld by the assembly until this day. */
  unpaid?: number;
  /** Members who've put their names forward for the speaker's chair. */
  speakerBid?: number[];
  /** Votes the speaker has brought round, by bill id. */
  steer?: Record<number, number>;
  /** The computer's councillors: when each of their powers may be used again. */
  last?: Record<string, number>;
  /** Players' votes with (+) and against (−) the governor: their party. */
  record?: Record<number, number>;
  /** CHAMBER (r16): each kind of business, the day it last came before the council (none twice in a year). */
  docket?: Record<string, number>;
  /** CHAMBER (r16): how each player stands with each faction, and why. */
  stand?: Record<number, Partial<Record<FactionKey, FactionMark>>>;
  /** CHAMBER (r16): councillors' work still to come to something, and what it came to lately. */
  later?: LaterWork[];
  /** CHAMBER (r16): the assembly's session this year (or last). */
  session?: HouseSession;
  /** CHAMBER (r16): the great questions of the last few sessions, newest last. */
  sessions?: string[];
}

export type TrialKind =
  | "crime"
  | "accused"
  | "libel"
  | "sedition"
  | "debt"
  | "duel"
  | "witchcraft"
  | "heresy"
  | "presentment"
  | "corruption";

/** A case at law, heard in scenes: the charge, the witnesses, the plea, the jury, the verdict. */
export interface Trial {
  id: number;
  kind: TrialKind;
  /** Who's tried, who brought it (-1 the Crown), who sits in judgment (-1 the bench). */
  defendant: number;
  accuser: number;
  judge: number;
  p: number;
  nation: number;
  charge: string;
  /** How grave: 1 a fine, 2 the whip, 3 transportation, 4 a hanging matter. */
  grade: number;
  /** The case against, the defence, and how the jury leans (points). */
  evidence: number;
  defence: number;
  sympathy: number;
  /** 0 the charge, 1 the witnesses, 2 the plea, 3 the jury, 4 the verdict, 5 done. */
  stage: number;
  /** Seats this stage still waits on. */
  waiting: string[];
  /** The day the stage moves on whether or not they've answered. */
  until: number;
  plea?: "guilty" | "not" | "clergy" | "confess" | "truth" | "mercy";
  counsel?: boolean;
  /** Coins put in the judge's way. */
  bribe?: number;
  verdict?: "guilty" | "acquitted";
  /** The court asked mercy in the sentence. */
  lighter?: boolean;
  sentence?: string;
  /** The sentence (or the acquittal) has been carried out. */
  done?: boolean;
  /** What happened, in order, for the record. */
  lines: string[];
  day: number;
  /** ECON (r17): a suit on a bond: the sum at issue (settling it pays this, and costs). */
  sum?: number;
}

/** What a paper prints about someone or something. */
export interface Piece {
  /** "c" a person, "m" a cause, "g" a governor (nation), "s" the sale of a paper. */
  on: "c" | "m" | "g";
  id: number;
  /** For (1) or against (-1). */
  side: number;
  head: string;
  /** How hard it landed. */
  force: number;
  day: number;
}

/** A newspaper and its press. */
export interface Paper {
  id: number;
  name: string;
  /** Owner (a character), the town it's printed in, and its nation. */
  owner: number;
  p: number;
  nation: number;
  founded: number;
  /** Its line: for the governor, its own, or the country party's. */
  stance: "court" | "independent" | "country";
  /** Writers it pays (character ids). */
  writers: number[];
  readers: number;
  /** How far it's believed, 0 to 100. */
  credit: number;
  /** Licensed by the governor (where the law wants a licence). */
  licensed: boolean;
  /** Shut by the governor until this day. */
  shut?: number;
  /** Pieces waiting for the next issue, and those in the last few. */
  next: Piece[];
  printed: Piece[];
  /** The day of the last issue. */
  issued: number;
  /** Coins it made last month (after wages). */
  income?: number;
}

/** Everything of the POWER track kept in the game. */
export interface PowerState {
  cabinets: Record<number, Cabinet>;
  trials: Trial[];
  papers: Paper[];
  /** What the papers (and sheriffs) have done for or against a person at the polls, and when it fades. */
  sway: Record<number, { v: number; until: number }>;
  /** Debts gone unpaid: "seat:lender" → months in default. */
  dunned: Record<string, number>;
}

/** What changed in it since the last delta. */
export interface PowerDelta {
  cabinets?: Record<number, Cabinet>;
  trials?: Trial[];
  papers?: Paper[];
  sway?: Record<number, { v: number; until: number }>;
}

/** A command for offices' powers, the council, the assembly, trials and the press. */
export interface PowerCommand {
  k: "power";
  act: string;
  id?: number;
  c?: number;
  p?: number;
  n?: number;
  arg?: number;
  key?: string;
  seat?: CouncilSeat;
  side?: number;
  on?: "c" | "m" | "g";
  name?: string;
  stance?: Paper["stance"];
  yes?: boolean;
}

// ---- HOME (r12)
// The household (your house, its rooms, servants, lettings and stores),
// duels played out as scenes, and the family tree.

/** Rooms and grounds a house can have added. */
export type HomeRoomId =
  | "parlour"
  | "garden"
  | "kitchen"
  | "study"
  | "nursery"
  | "stable"
  | "store"
  | "quarters";

/** Servants a household can keep. */
export type ServantKind =
  | "maid"
  | "cook"
  | "manservant"
  | "nurse"
  | "groom"
  | "gardener";

/** A house let to a tenant: since when, and the rent a month. */
export interface HouseLet {
  since: number;
  rent: number;
}

/** A command for the household (Household.ts). */
export interface HomeCommand {
  k: "home";
  /**
   * buy, lease, room, furnish, servant, dismiss, let, unlet, lodger,
   * nolodger, store, take, evening, spouse, children, teach, study, rest,
   * move, giveup.
   */
  act: string;
  /** The house (a property id), when not the one here. */
  id?: number;
  /** A level (a house to buy, furnishing), or how many. */
  arg?: number;
  /** A room, a servant, a skill. */
  kind?: string;
  /** A child, for teaching. */
  c?: number;
  /** A good or ware to store or take, and how many loads. */
  item?: string;
  qty?: number;
}

/** What a duel left behind, for the law (and trials) to take up. */
export interface DuelAftermath {
  day: number;
  /** Where it was fought, and whose law runs there. */
  prov: number;
  nation: number;
  /** Who called whom out. */
  challenger: number;
  challenged: number;
  weapon: "swords" | "pistols";
  /** Who died of it, or -1. */
  dead: number;
  /** Who was wounded, if anyone. */
  wounded: number[];
}

// ---- MAP (r12)
// Harbours, sea lanes and the seasons need no state of their own (they come
// from the map and the date); a life's achievements are `Life.achieved` and
// `Life.achCount` (Achievements.ts).

// ---- EDU (r13)
// Children sent to a dame school, a grammar school, a convent or a tutor;
// bound apprentice by indenture to a master in a trade; sent to college at
// home or abroad; or, among the native peoples, taught by the elders, the
// hunters, the makers and the healers (or at a mission school). It lives on
// the child (`Character.edu`), so a computer family's children have it too.

/** What sort of learning: a school, an apprenticeship, a college, or a people's own way. */
export type EduKind = "school" | "apprentice" | "college" | "path";

/** What a child is at now. */
export interface EduNow {
  kind: EduKind;
  /** The school, the trade (calling), the college or the path (EduData.ts). */
  key: string;
  /** Where: a province, or -1 over the sea (a college in Europe, Lima). */
  at: number;
  /** The master or mistress, the tutor, the elder (a character), or -1. */
  by: number;
  since: number;
  /** The day it's done: the indenture served, the degree taken. */
  until: number;
  /** Lives away from home: with the master, at college, at a convent. */
  away: boolean;
  /** Coins a month (tuition and board), paid by the seat that sent them; 0 for computer families. */
  fee: number;
  /** The player's seat that pays for it (a child of theirs, or a brother or sister of the heir). */
  seat?: string;
  /** College: entered as a servitor (0), a commoner (1) or a gentleman-commoner (2); and the course. */
  rank?: number;
  course?: string;
  /** How it's going: a hard master or a wretched time −2, a good one +2. */
  mood: number;
  /** Scrapes, complaints, a flight: trouble had. */
  trouble?: number;
  /** Months the fees have gone unpaid. */
  owed?: number;
  /** The last letter home (day). */
  wrote?: number;
  /** How much of the course has been learned already, 0 to 1 (a player's child learns month by month). */
  got?: number;
}

/** Something finished (or left), for the record. */
export interface EduDone {
  kind: EduKind;
  key: string;
  at: number;
  by: number;
  from: number;
  to: number;
  /** Served the whole term or took the degree (false: left early). */
  done: boolean;
  /** Why it ended early: "ran away", "sent down", "came home as heir". */
  why?: string;
  course?: string;
}

/** A child's schooling: what they're at, what's done, and what it taught them. */
export interface Schooling {
  now: EduNow | null;
  past: EduDone[];
  /** Skill points learned (fractions kept); an heir starts with them. */
  pts: Partial<Record<Skill, number>>;
  /** Trades whose apprenticeship was served: taken on as a journeyman. */
  papers?: JobKind[];
  /** The college that gave them a degree, and the course read there. */
  degree?: string;
  course?: string;
  /** Friends made at college or at the bench (character ids). */
  mates?: number[];
}

/** A command for the children's schooling (Edu.ts). */
export interface EduCommand {
  k: "edu";
  /** school, bind, college, path, home (bring them home). */
  act: string;
  /** The child. */
  c: number;
  /** The school, the trade, the college or the path. */
  key?: string;
  /** Where (a province), and with whom (a master or mistress). */
  p?: number;
  by?: number;
  /** College: how entered (0 servitor, 1 commoner, 2 gentleman-commoner) and the course. */
  rank?: number;
  course?: string;
}

// ---- PARTNERS (r13)
// Business partnerships, in the period's way: articles of copartnership
// between two or more partners (players or not), each with a share of the
// profit and loss, a capital account, and a role (the managing partner does
// the work and keeps the books; a silent partner only puts in money). A
// firm ("Ashby & Cole") holds a business (any trade's shop, inn, farm, mill,
// press, ship or trading post), a newspaper, or only its cargoes; its books
// are kept monthly; its partners vote on what it does.

/** The managing partner does the work and keeps the books; a silent one puts in money. */
export type FirmRole = "managing" | "silent";

/** What a firm holds: a business, a newspaper (kept by its owner), or only cargoes. */
export type FirmHold =
  | "biz"
  | "paper"
  | "venture"
  // BUSINESS (r15): a trading company for particular goods.
  | "company"
  // SEA (r15): a privateer, fitted out under a letter of marque.
  | "privateer";

/** One partner in a firm. */
export interface FirmPartner {
  c: number;
  /** Percent of the profit and loss; a firm's partners make 100. */
  share: number;
  role: FirmRole;
  /** Their capital account: what they put in (a winding up returns it first). */
  capital: number;
  since: number;
  /** Profit paid them so far. */
  drawn: number;
  /** Kept out of the books, unknown to the others, so far. */
  skim?: number;
  /** A managing partner keeping a second set of books. */
  cooking?: boolean;
  /** Found out: the sum they were caught with (it counts against them). */
  caught?: number;
  /** Died: the day, until the share has passed to an heir. */
  dead?: number;
}

/** The business a firm holds: a trade's shop, inn, farm, mill, press, ship or post. */
export interface FirmBiz {
  job: JobKind;
  place: PlaceKind;
  /** 1 to 3, as a business of one's own. */
  level: number;
  /** Hands at work. */
  hands: number;
  name: string;
  /** BUSINESS (r15): the town's custom as the month began, months open, the climate. */
  st?: BizState;
}

/** A month in a firm's books. */
export interface FirmMonth {
  day: number;
  /** Takings (with a cargo come home, or a paper's sales). */
  takings: number;
  /** Wages, upkeep, excise and interest (and a cargo lost). */
  costs: number;
  /** Divided among the partners (or, if less than nothing, called from them). */
  profit: number;
  note?: string;
}

/** What can be put to the partners. */
export type FirmDecisionKey =
  | "expand"
  | "loan"
  | "repay"
  | "goods"
  | "call"
  | "admit"
  | "buyout"
  | "manager"
  | "sell";

/** A matter put to the partners: who put it, and how each voted. */
export interface FirmDecision {
  id: number;
  key: FirmDecisionKey;
  /** Who put it. */
  by: number;
  /** Coins (a loan, a cargo, a call), or a share in percent (a newcomer's). */
  arg: number;
  /** The partner (or newcomer) it's about, or -1. */
  c: number;
  /** A newcomer's capital. */
  cap?: number;
  day: number;
  /** Decided by this day (the silent count against it). */
  until: number;
  /** Character id: 1 aye, -1 no. */
  votes: Record<number, number>;
  /** A computer partner's reason, by character id. */
  why?: Record<number, string>;
  status: "open" | "carried" | "lost";
}

/** One side of the articles. */
export interface FirmSide {
  c: number;
  /** Percent. */
  share: number;
  /** Coins put in at signing. */
  cap: number;
  role: FirmRole;
}

/** The terms of articles of copartnership. */
export interface FirmTerms {
  hold: FirmHold;
  /** Who brings the business or the paper (a character), or -1 (founded together, or cargoes). */
  holder: number;
  /** The property or paper brought, or -1 (a new business, or a computer character's own trade). */
  id: number;
  /** The business's trade (brought or founded). */
  job?: JobKind;
  /** A business founded together: how big, 1 to 3. */
  level?: number;
  /** Where the firm is. */
  prov: number;
  /** The one who first proposed, and the other. */
  sides: [FirmSide, FirmSide];
  /** Decisions by a majority of the shares, or only all together. */
  rule: "majority" | "unanimous";
  /** Who drew up the articles (an attorney or a law clerk), or -1. */
  lawyer: number;
  name: string;
  /** BUSINESS (r15): a trading company's line of trade. */
  co?: CompanyPlan;
  /** WORK (r21): the buy-out clause: a partner holding more than half may buy another out at a fair price, or sell up, without their consent. */
  clause?: boolean;
}

/** Articles put to someone: in person, or on their way by post. */
export interface FirmOffer {
  id: number;
  /** Who put these terms, and who's to answer them. */
  from: number;
  to: number;
  terms: FirmTerms;
  /** A firm taking in a new partner, or -1. */
  firm: number;
  day: number;
  /** The letter carrying the terms (or the computer's answer), or -1 in person. */
  letter: number;
  /** Counter-offers so far. */
  round: number;
  status: "post" | "open" | "answered" | "signed" | "refused" | "lapsed";
  /** A computer character's answer by post: yes or no, while it travels back. */
  yes?: boolean;
  /** Who paid the lawyer (the clauses lean their way). */
  drafted?: number;
}

/** A firm: its partners, its business, its chest and its books. */
export interface Firm {
  id: number;
  name: string;
  hold: FirmHold;
  biz: FirmBiz | null;
  /** A newspaper held (kept by its owner, the profit shared). */
  paper?: number;
  prov: number;
  partners: FirmPartner[];
  /** The firm's own money, not divided. */
  chest: number;
  /** What it has borrowed. */
  debt: number;
  rule: "majority" | "unanimous";
  /** Who drew up the articles, and for whom. */
  lawyer: number;
  drafted: number;
  founded: number;
  status: "trading" | "dissolved";
  /** A cargo at sea: the stake, the day it's due, what it is. */
  cargo: { stake: number; due: number; name: string } | null;
  books: FirmMonth[];
  decisions: FirmDecision[];
  /** The firm's story. */
  lines: { day: number; text: string }[];
  /** A suit at law between partners, waiting on the verdict. */
  suit?: { trial: number; by: number; against: number; sum: number } | null;
  /** A partner's share seized by their creditors, waiting to be sold. */
  seized?: { c: number; price: number; day: number } | null;
  /** The business it lost (a ship taken or wrecked), which it may fit out again. */
  lost?: { job: JobKind; place: PlaceKind; name: string } | null;
  /** The last day it was told the enemy held its town. */
  held?: number;
  /** Wound up on this day. */
  ended?: number;
  /** BUSINESS (r15): a trading company's trade, factors and voyages. */
  co?: CompanyState;
  /** SEA (r15): a privateering company's ship, her commission and her cruises. */
  sea?: PrivateerFit | null;
  /** WORK (r21): the articles' buy-out clause (FirmTerms.clause). */
  clause?: boolean;
  /** WORK (r21): offers between its partners: to buy a share, to sell one, to sell up. */
  bids?: FirmBid[];
}

/** Everything of the PARTNERS track kept in the game. */
export interface PartnersState {
  firms: Firm[];
  offers: FirmOffer[];
}

/** What changed in it since the last delta. */
export interface PartnersDelta {
  firms?: Firm[];
  offers?: FirmOffer[];
}

/** A command for partnerships (Partners.ts). */
export interface PartnersCommand {
  k: "partners";
  /** propose, sign, refuse, counter, vote, decide, books, name. */
  act: string;
  /** A firm or an offer. */
  id?: number;
  /** A decision. */
  d?: number;
  c?: number;
  arg?: number;
  cap?: number;
  key?: string;
  yes?: boolean;
  name?: string;
  terms?: FirmTerms;
  /** In person, or by post. */
  post?: boolean;
  /** A counter-offer: the counterer's share and capital, and the other's capital. */
  share?: number;
  mine?: number;
  theirs?: number;
}

// ---- DICE (r14)
// Liar's dice in the tavern: two to six at a table, five dice each under a
// cup, bidding in turn on how many of a face lie under all the cups (ones
// are wild), until someone calls "Liar!". The loser of each call gives up a
// die; the last with dice takes the pot. Players and the town's people sit
// together; every player's copy of the game hides everyone's dice but their
// own until the cups are lifted (the server's per-seat view, DiceCore.ts).

/** A bid: so many dice showing a face (2 to 6: ones are wild and never bid). */
export interface DiceBid {
  q: number;
  f: number;
}

/** Someone at a table. */
export interface DiceSeat {
  c: number;
  /** A player's seat in the room; absent for a computer character. */
  seat?: string;
  /** The dice under their cup this round: hidden from everyone else until the cups are lifted. */
  dice: number[];
  /** How many dice they have left (anyone can see how full a cup is). */
  n: number;
  /** In the game; out of dice; or gone from the table (the buy-in forfeit). */
  state: "in" | "out" | "gone";
  /** Asked to leave mid-round: they go when the cups are next lifted. */
  quitting?: boolean;
  /** Rounds they've sat through. */
  rounds: number;
  /** What they put in, and what went on tick (a drunkard's credit). */
  paid: number;
  tick?: number;
}

/** What happened at a table, in order, for the browser to play back. */
export interface DiceAct {
  /** Counts up through the table's life. */
  n: number;
  k:
    | "sit"
    | "refuse"
    | "roll"
    | "bid"
    | "liar"
    | "reveal"
    | "out"
    | "gone"
    | "void"
    | "win";
  /** Who did it. */
  c: number;
  round: number;
  bid?: DiceBid;
  /** What a computer player said, and how they looked saying it. */
  say?: string;
  mood?: "neutral" | "smile" | "frown" | "angry" | "worried";
  /** Made for them: a player who stalled or went away (the smallest raise, or a call). */
  auto?: boolean;
  /** reveal: every cup lifted, the count of the bid's face (wilds too), who bid it, who lost a die. */
  cups?: Record<number, number[]>;
  count?: number;
  bidder?: number;
  loser?: number;
  /** roll: how many dice each had at the start of the round. */
  ns?: Record<number, number>;
  /** Whose turn it is after this. */
  turn?: number;
  /** refuse: why (a computer character's reasons, in brief). */
  why?: string;
  /**
   * EVENTS (r21): "Spot on!": a call that the bid is exactly right (on the
   * call, k "liar", and on its reveal). Exact, the caller wins back a die
   * (`gain`, up to five); wrong, the caller loses one (`loser`).
   */
  spot?: true;
  gain?: number;
}

/** A computer player's face read by a player at the table (only that player sees it). */
export interface DiceTell {
  /** The bid it came with (DiceAct.n). */
  n: number;
  /** Who read it, and whose face. */
  to: number;
  by: number;
  text: string;
}

/** At the end of a table: what it came to for each player (coins, stress, experience, opinions). */
export interface DiceResult {
  winner: number;
  pot: number;
  /** By character: lines such as "+20 coins", "+5 Hal Cole (A good night at the dice)". */
  fx: Record<number, string[]>;
}

/** A table of Liar's dice in a tavern. */
export interface DiceTable {
  id: number;
  prov: number;
  /** Who opened it (a player's character). */
  host: number;
  /** The buy-in, and the pot it makes. */
  stake: number;
  pot: number;
  /** Gathering (open: anyone may still sit down), playing, or done. */
  status: "open" | "playing" | "done";
  seats: DiceSeat[];
  /** Players asked who haven't answered yet (characters). */
  asked: number[];
  round: number;
  /** Whose turn: an index into seats. */
  turn: number;
  /** The bid standing, and who made it; null at the start of a round. */
  bid: DiceBid | null;
  by: number;
  acts: DiceAct[];
  tells: DiceTell[];
  /** Counts every move: the server's clock for a stalling player goes by it. */
  seq: number;
  opened: number;
  started?: number;
  ended?: number;
  result?: DiceResult;
  /** The table's own dice (seeded when it opens). Never sent to a player. */
  rng: number;
}

/** Everything of the DICE track kept in the game. */
export interface DiceState {
  tables: DiceTable[];
}

/** A command for Liar's dice (Dice.ts). */
export interface DiceCommand {
  k: "dice";
  /** open, ask, join, start, bid, liar, spot (EVENTS r21), leave, auto, again. */
  act: string;
  /** The table. */
  id?: number;
  /** open: the stake, and who's asked to sit down (characters). */
  stake?: number;
  ask?: number[];
  /** A bid: how many, of which face. */
  q?: number;
  f?: number;
}

// ---- LEDGER (r15)
// Money made plain: the month's books and statements, news of your own
// affairs kept apart from the world's, and the things of yours out working.

/** What of a player's own affairs a journal entry is news of. */
export type AffairKind =
  | "sea" // SEA (r15): a cruise or a voyage
  | "boat"
  | "cargo"
  | "shares"
  | "trader"
  | "band"
  | "people"
  | "company"
  | "firm"
  | "paper"
  | "property"
  | "contract"
  | "loan" // ECON (r17): money lent on bond
  | "statement"
  | "statement"
  // WAR (r17): a rising you're sworn to (its plot, its night, its end).
  | "cause"
  // CROWN (r18): a petition to the crown for an expedition, and the expedition.
  | "expedition";

/** One line of a month's books: coins in (+) or out (−) from one source. */
export interface BookLine {
  /** A stable key for the source ("b:12" a boat's crew and keep, "m:Living"). */
  k: string;
  /** What it was, in words. */
  l: string;
  /** Coins in (+) or out (−), summed over the month. */
  v: number;
  /** Settled at the month's turn (wages, keep, rents). */
  t?: 1;
  /** Ran on luck (a voyage, a cargo, a dividend, the rents). */
  c?: 1;
}

/** The month's books so far. */
export interface MonthBooks {
  /** The day the month's books were opened, and the purse then. */
  from: number;
  open: number;
  lines: BookLine[];
  /** What the month's turn was expected to bring, all told (the forecast as it began). */
  expected?: number;
  /** The forecast as the turn began, by key (for "expected" beside "came to"). */
  exp?: Record<string, number>;
}

/** A month's statement, closed at the month's turn. */
export interface Statement extends MonthBooks {
  /** The day it was closed, and the purse then. */
  to: number;
  close: number;
}

/** Something of yours out working, for the tracker (Estate › Ledger). */
export interface AffairItem {
  kind: AffairKind;
  /** A stable id ("b:12"). */
  id: string;
  /** "The Swallow", "A cargo of tobacco for London". */
  title: string;
  /** What it's doing: "fishing off Marblehead, with Richard as skipper". */
  what: string;
  /** How it stands, in a word or two: "at work", "at sea", "idle", "unpaid". */
  status: string;
  /** Bad news waiting on it (short-handed, unpaid, a disloyal clerk). */
  warn?: string;
  /** Where it is (a province). */
  p?: number;
  /** The day it's due back or home. */
  due?: number;
  /** What it costs a month (negative), if anything. */
  cost?: number;
  /** What it's expected to bring: a month (or a trip, or when it's home), with the range. */
  expected?: {
    value: number;
    lo: number;
    hi: number;
    per: "month" | "trip" | "home";
  };
  /** The page that manages it. */
  go?: { tab: string; sub?: string };
}

// ---- EVENTS (r15)

/** Where an event is drawn from: the daily draw, the road, the sea, or raised by the game. */
export type EventPool = "any" | "road" | "sea" | "raised";

/**
 * How many times each event has come to a line, by key (and, for matters at
 * work and big jobs, by trade and variant): an event's weight fades with each
 * showing, so what hasn't happened yet comes first. Kept through heirs.
 */
export type EventsSeen = Record<string, number>;

// ---- BUSINESS (r15)
// A business that pays when it's run sensibly, and says plainly why when it
// doesn't: the town's custom and its rivals, the season, the months it takes
// to build custom, who minds it; its own books month by month; a manager put
// in; and a trading company for particular goods.

/** A business's own state: what the town's custom was as the month began, and its books. */
export interface BizState {
  /** The town's custom free for it, in hands' worth, as the month began. */
  custom?: number;
  /** A northern (or temperate) town: the winter takes custom down. */
  north?: boolean;
  /** Months open, while its custom is still building (gone once it's built). */
  months?: number;
  /** Hands taken on from the town's labouring folk (besides those taken on by name). */
  extra?: number;
  /** Take on and let go hands from the town each month, as they pay. */
  auto?: boolean;
  /** A manager put in to mind it (one of your people, by their id in your service). */
  mgr?: number;
  /** The last months' accounts, newest last. */
  acct?: BizMonth[];
  /** The day it last warned of losses. */
  warned?: number;
  /** WORK (r21): its staff taken on by name (a role and pay each), as a ship's company (Hiring.ts). */
  roster?: Roster;
  /** LABOUR2 (r21): those of the household held in bondage (or bound by indenture) who work here, by character. */
  bound?: number[];
}

/** One month of a business's account. */
export interface BizMonth {
  day: number;
  takings: number;
  wages: number;
  upkeep: number;
  excise: number;
  /** A manager's wage. */
  mgr?: number;
  /** WORK (r21): its staff's pay. */
  staff?: number;
  /** LABOUR2 (r21): the keep of those of your household held in bondage who work there. */
  bound?: number;
  profit: number;
  hands: number;
  /** Who minded it: 1 in person, 2 a manager, 0 nobody. */
  minded: 0 | 1 | 2;
}

/** What a trading company trades, and where: set at its founding, changed by its manager. */
export interface CompanyPlan {
  /** The goods it buys and sells (a market good or ware). */
  item: TradeItem;
  /** The port it buys at. */
  from: number;
  /** Where it sells: a port, or -1 for Europe (London, Amsterdam, La Rochelle...). */
  to: number;
  /** Loads a cargo (ECON r17: 0 sends nothing out, when it brings goods home). */
  loads: number;
  /** Months between sailings. */
  every: number;
  /** ECON (r17): goods bought at the far port and brought home (none if absent). */
  back?: TradeItem;
  /** ECON (r17): loads of them (the outward loads if absent). */
  backLoads?: number;
  /** ECON (r17): a homeward leg in the ship chartered for the round voyage (its freight is less). */
  round?: boolean;
}

/** A company's cargo at sea. */
export interface CompanyVoyage {
  id: number;
  item: TradeItem;
  loads: number;
  /** What it cost to buy, ship and insure. */
  cost: number;
  from: number;
  to: number;
  sailed: number;
  due: number;
  /** ECON (r17): the leg: outward from its port, or homeward with the return cargo. */
  leg?: "out" | "back";
}

/** A trading company: its line of trade, its voyages, its record. */
export interface CompanyState {
  plan: CompanyPlan;
  /** The day the next cargo sails. */
  next: number;
  voyages: CompanyVoyage[];
  /** Voyages made, and those lost (wrecked, taken or seized). */
  made: number;
  lost: number;
  /** The day its factors last held a cargo back because prices wouldn't pay. */
  held?: number;
  /** This month so far: sales, the cost of the cargoes that came home (or didn't), and what happened. */
  sales?: number;
  closed?: number;
  notes?: string[];
  /** ECON (r17): each leg's record, outward and homeward. */
  legs?: CompanyLegs;
}

/** A command for a business of your own, or a trading company (Business.ts, Company.ts). */
export interface BusinessCommand {
  k: "business";
  /** found, hand, unhand, manager, unmanager, company, plan, sail. */
  act: string;
  /** A property (a business) or a firm. */
  id?: number;
  job?: JobKind;
  level?: number;
  /** A character (a hand to let go), or one of your people (a manager). */
  c?: number;
  plan?: CompanyPlan;
  /** A company's chest at its founding. */
  cap?: number;
}

// ---- SEA (r15)
// To sea in person. Cruises: a privateer under a letter of marque, or a
// pirate on the account, sailing from port to the hunting grounds and home
// with the players aboard (each one's `travel.ship` is the cruise): sails
// sighted, chases, boardings and prizes, sold at the prize court or to a
// fence. Voyages: the trades that travel (a merchant's run to the islands, a
// whaling voyage, the fur brigade to the posts, a survey in the
// backcountry). The privateering company (a firm: FirmHold "privateer").
// And the hurricanes, crossing the map by the day.

/** A hurricane, from the tropical Atlantic or the Caribbean, moving by the day. */
export interface Storm {
  id: number;
  /** As the islands named them: the saint of the day it was first seen. */
  name: string;
  born: number;
  /** Its eye; where it heads (degrees: 0 north, 90 east, 270 west); how fast (km a day). */
  lat: number;
  lon: number;
  dir: number;
  km: number;
  /** 1 (a gale) to 5 (the greatest storms); 0 blown out. */
  force: number;
  /** As strong as it will grow over warm water. */
  peak: number;
  /** Where its eye was each day, oldest first ([lat, lon]). */
  track: [number, number][];
  /** Its way: recurving north and north-east, west into the Gulf, or up the coast. */
  bent: "recurve" | "gulf" | "coast";
  /** The latitude it turns north at. */
  turn: number;
  /** Provinces it has struck, and seats it has warned (each once). */
  struck: number[];
  warned: string[];
  /** The day it blew itself out (it fades from the map after). */
  ended?: number;
}

/** A privateer's commission (from a governor), or none: a pirate. */
export type CruiseFlag = "privateer" | "pirate";

/** Aboard as captain, an officer (a lieutenant, the quartermaster), or a hand. */
export type CruiseRole = "captain" | "officer" | "crew";

/** A player aboard a cruise. */
export interface Hand {
  seat: string;
  c: number;
  role: CruiseRole;
  joined: number;
}

/** A ship taken. */
export interface Prize {
  id: number;
  /** "the Nuestra Señora del Rosario". */
  name: string;
  /** Her rig: a sloop, a schooner, a snow, a ship, a galleon. */
  kind: string;
  /** Whose she was (a nation), or -1. */
  flag: number;
  /** What she and her cargo should fetch at a fair sale. */
  value: number;
  day: number;
  /** Sent in with a prize crew (sold when the cruise is home), or her plunder only (carried). */
  how: "sent" | "plunder";
  /** A lawful prize under the commission (an enemy's, in wartime), or piracy. */
  lawful: boolean;
  status: "at sea" | "home" | "retaken" | "sold";
  /** What it fetched, once sold. */
  sold?: number;
}

/** The matter before the ship: a sail sighted, alongside, taken, or a man-of-war. */
export interface Encounter {
  kind: string;
  flag: number;
  guns: number;
  value: number;
  name: string;
  stage: "sighted" | "alongside" | "taken" | "warship";
  day: number;
}

/** A ship's way across the map: where she is, and the hops ahead (by sea, or on the rivers). */
export interface Underway {
  prov: number;
  path: number[];
  sea: boolean[];
  /** Left `prov` on this day; makes path[0] on that one. */
  depart: number;
  arrive: number;
}

/** A cruise: a ship out after prizes, with players aboard. */
export interface Cruise {
  id: number;
  flag: CruiseFlag;
  /** The commission's nation (a privateer), or the nation she sailed from (a pirate). */
  nation: number;
  /** The ship: her name, rig, guns, men aboard (all told), hull and spirit (0 to 100). */
  ship: string;
  kind: BoatKind;
  guns: number;
  men: number;
  hull: number;
  morale: number;
  /** Whose she is: an outfit of the town's merchants (or the pirates' own), a player's boat, a company. */
  owner: "outfit" | "boat" | "firm";
  boat?: { seat: string; id: number };
  firm?: number;
  /** The captain (a character), or -1 for one of the computer's nobody knows (`cname`). */
  captain: number;
  cname: string;
  /** The players aboard. */
  hands: Hand[];
  /** Where she sailed from (and comes home to), and the hunting ground. */
  port: number;
  ground: string;
  /** The stations she cruises between on the ground. */
  stations: number[];
  phase: "fitting" | "out" | "hunting" | "home" | "selling" | "done" | "lost";
  way: Underway | null;
  /** She sails on this day; hunts until that one; the court (or the fence) settles on the next. */
  sails: number;
  until: number;
  court?: number;
  start: number;
  /** Chances at a sail so far on the ground. */
  chances: number;
  encounter: Encounter | null;
  prizes: Prize[];
  /** Days since the last prize (the men grow restless); scurvy's hold (0 to 100). */
  idle: number;
  scurvy: number;
  /** What she's done, newest last. */
  log: { day: number; text: string }[];
  /** How it ended. */
  end?: string;
  /** The offer at the quay she was fitted out from (so it isn't offered twice). */
  offer?: string;
  /** Letters from afar for those aboard, waiting till she makes port. */
  mail?: { seat: string; key: string; ctx: Record<string, number> }[];
  /** News of the peace reached her (prizes after it are restored to their owners). */
  peace?: number;
}

/** The trades that travel: a merchant's run, a whaling voyage, the fur brigade, a survey. */
export type VoyageKind = "merchant" | "whaling" | "furs" | "survey";

/** A player gone with their trade: out, at the far end, and home again. */
export interface Voyage {
  id: number;
  kind: VoyageKind;
  seat: string;
  c: number;
  /** The ship (or the brigade, or the survey party), and its master (a character, or -1). */
  ship: string;
  master: number;
  from: number;
  to: number;
  phase: "out" | "there" | "home" | "done";
  way: Underway | null;
  /** Sets off home from the far end on this day: be aboard. */
  sails: number;
  start: number;
  /** Coins put into a private venture (a sailor's privilege, the trade goods). */
  stake: number;
  /** What the voyage has made so far: barrels of oil, packs of fur, chains run. */
  take: number;
  log: { day: number; text: string }[];
  end?: string;
  /** Letters from afar waiting till you're ashore. */
  mail?: { key: string; ctx: Record<string, number> }[];
  /** Goods sent with the brigade while you stayed at home: it comes back on `sails`. */
  sent?: boolean;
  /** ECON (r17): a venture bought at the far port to sell at home. */
  back?: VoyageBack;
}

/** A privateering company's ship and her commission. */
export interface PrivateerFit {
  ship: string;
  kind: BoatKind;
  guns: number;
  hull: number;
  /** The letter of marque: whose, and from when; null without one. */
  commission: { nation: number; day: number } | null;
  /** Out on a cruise (its id), or -1 in port. */
  cruise: number;
  cruises: number;
  /** Prizes taken, and what the owners' half fetched, all told. */
  taken: number;
  fetched: number;
  /** Where she lies (a province). */
  at: number;
  /** Lost (taken, foundered): how. She's gone; the company may buy another. */
  lost?: string;
  /** This month's prize money in, and outfits laid out (for the books). */
  inMonth?: number;
  outMonth?: number;
}

/** A company being got up to fit out a privateer: who's put in what. */
export interface Subscription {
  id: number;
  /** Who's getting it up (a player's character), and where. */
  by: number;
  prov: number;
  name: string;
  /** The ship: new from the yard (her kind and price), or a boat of the getter-up's (put in at what she'd fetch). */
  kind: BoatKind;
  price: number;
  boat?: number;
  shipName: string;
  /** Who's put in what (characters; a boat put in counts at what she'd fetch), and who's been asked. */
  stakes: { c: number; coins: number; boat?: number }[];
  asked: number[];
  opened: number;
  until: number;
  status: "open" | "signed" | "lapsed";
}

/** Everything of the SEA track kept in the game. */
export interface SeaState {
  storms: Storm[];
  cruises: Cruise[];
  voyages: Voyage[];
  subs: Subscription[];
}

/** A command for the sea (Cruises.ts, Voyages.ts, Privateers.ts). */
export interface SeaCommand {
  k: "sea";
  /** What to do (Cruises.ts lists them). */
  act: string;
  id?: number;
  /** A hunting ground, a role, a ship's kind. */
  key?: string;
  arg?: number;
  c?: number;
  name?: string;
}

// ---- INTRIGUE (r15)
// Hearts and schemes: seduction (a lover, or someone kept), courting your own
// husband or wife, plots to kill, betrothals with a wedding planned as a
// gathering, the journey to a gathering you're asked to, and letters to other
// players in your own words. Schemes are secret: each player's copy of the
// game holds only their own (and any aimed at them that they've found out),
// and nobody but its writer and its reader ever receives a private letter
// (IntrigueCore.ts).

/** How a plot is to be done. */
export type PlotMethod =
  | "poison"
  | "cutthroat"
  | "ambush"
  | "accident"
  | "duel";

/** A scheme a player has going: winning someone, or having them killed. */
export interface IntrigueScheme {
  id: number;
  kind: "seduce" | "plot";
  /** The schemer: their seat and character. */
  seat: string;
  by: number;
  /** Whom it's aimed at. */
  target: number;
  /** Where it's being worked (the target must be within reach there). */
  p: number;
  started: number;
  /** Weeks gone, and weeks it needs before the moment comes. */
  week: number;
  weeks: number;
  /** Seduction: a lover, or someone kept at a monthly cost. */
  aim?: "lover" | "keep";
  /** A plot: how. */
  method?: PlotMethod;
  /** Accomplices drawn in (character ids). */
  helpers: number[];
  /** People who said no to joining it, and might talk. */
  leaks: number;
  /** The odds it runs on (the same ones shown before it began; redrawn when an accomplice joins). */
  odds: SchemeOdds;
  /** Coins laid out on it so far. */
  paid: number;
  status: "on" | "strike" | "done" | "failed" | "foiled" | "found" | "dropped";
  ended?: number;
  /** A player target: warnings sent, and whether they know who it is. */
  warned?: number;
  knows?: boolean;
  /** Weeks it has waited for its target to come back within reach. */
  waited?: number;
  /** What's happened, as the schemer knows it (newest last). */
  lines: string[];
}

/** What a scheme runs on: its chance at the end, and of being found out each week on the way. */
export interface SchemeOdds {
  /** Chance it comes off when the moment comes. */
  p: number;
  /** Chance each week it's found out before then. */
  d: number;
  /** A plot that fails (or succeeds) at the moment: chance it's traced to you. */
  f: number;
}

/** A lover kept at a monthly allowance: a mistress, or a kept man. */
export interface KeptLover {
  seat: string;
  by: number;
  c: number;
  since: number;
  /** Coins a month. */
  cost: number;
  /** Months the allowance has gone unpaid. */
  owed: number;
}

/** How a wedding is made, by the customs of the couple's faith. */
export type WeddingRite = "church" | "meeting" | "mass" | "home" | "fire";

/** Promised to marry: the banns, the plans, the day. */
export interface Betrothal {
  id: number;
  /** The one who asked, and the one who said yes. */
  a: number;
  b: number;
  since: number;
  status: "promised" | "planned" | "wed" | "broken";
  /** The wedding: its gathering, how, how grand (0 just the families), and whether by licence. */
  gat?: number;
  rite?: WeddingRite;
  tier?: number;
  licence?: boolean;
  /** The day set, and what was paid for it. */
  day?: number;
  paid?: number;
  /** Who broke it off, and when it ended. */
  by?: number;
  ended?: number;
  /** The vows said (the couple are married), and the dowry settled. */
  vows?: boolean;
  dowry?: boolean;
}

/** Everything of intrigue kept outside the lives. */
export interface IntrigueState {
  schemes: IntrigueScheme[];
  kept: KeptLover[];
  betrothals: Betrothal[];
  /** Men hired to watch over someone, by character: the day they're paid to. */
  guards: Record<number, number>;
}

/** A journey to a gathering you've said yes to: when to set out, and home after. */
export interface Attendance {
  /** The gathering. */
  g: number;
  /** Where you set out from (and come home to). */
  from: number;
  /** The day to set out by. */
  leave: number;
  /** Come home when it's over. */
  back: boolean;
  /** Set out, arrived, on the way home. */
  stage: "wait" | "going" | "there" | "home";
}

/** A command for seduction, plots, betrothals, weddings, journeys to gatherings and private letters. */
export interface IntrigueCommand {
  k: "intrigue";
  act: string;
  c?: number;
  id?: number;
  aim?: "lover" | "keep";
  method?: PlotMethod;
  rite?: WeddingRite;
  tier?: number;
  licence?: boolean;
  days?: number;
  list?: number[];
  back?: boolean;
  /** A letter in your own words. */
  subject?: string;
  body?: string;
  re?: number;
}

// ---- LABOUR (r15)
// Bondage, treated as history: enslaved people (named characters with
// families, held only where and when the law allowed it: BondLaw.ts),
// servants bound by indenture for a term, a household's policies, flight and
// risings, and freedom past the period's hurdles (BondCore.ts, Bondage.ts,
// BondEvents.ts).

/** Where someone held in bondage came from: a people of Africa, born in the Americas, or Europe (an indentured servant). */
export type BondOrigin =
  | "akan"
  | "igbo"
  | "kongo"
  | "mande"
  | "wolof"
  | "fon"
  | "yoruba"
  | "malagasy"
  | "creole"
  | "europe";

/** Held for life, bound by indenture, freed (or served out), or fled and not taken. */
export type BondStatus = "held" | "indenture" | "free" | "fled";

/** What someone is set to: the fields, the house, a trade in town, or nothing (a child, the old, the sick). */
export type BondWork =
  | "fields"
  | "house"
  | "craft"
  | "rest"
  // LABOUR2 (r21): at a business of the household's (BondMark.biz says which).
  | "biz";

/** Where a freedom seeker makes for (BondLaw.ts). */
export type BondRefuge =
  | "florida"
  | "swamp"
  | "nations"
  | "town"
  | "sea"
  | "maroons"
  | "dunmore"
  | "north";

/** A person's bondage (or freedom), kept on their character. */
export interface BondMark {
  status: BondStatus;
  /** The player's seat that holds them (or held them, once freed or fled). */
  seat?: string;
  /** Held on another estate, by someone unnamed (-1), or by a computer character. */
  by?: number;
  /** Where they live. */
  at: number;
  origin: BondOrigin;
  /** Their own faith (of their people), Islam, or Christian. */
  faith: "own" | "islam" | "christian";
  /** 0 to 100. */
  health: number;
  /** How they bear it, 0 (despair or fury) to 100. */
  mood: number;
  /** Fieldwork, housework and a trade, 0 to 10. */
  sk: { field: number; house: number; craft: number };
  work: BondWork;
  /** Coins saved toward their own freedom. */
  saved?: number;
  /** An indenture: served on this day. */
  until?: number;
  /** Grieving (someone sold away, a death) until this day. */
  grief?: number;
  /** What was paid for them. */
  paid?: number;
  /** The day they came into this household. */
  since: number;
  /** Reading (1), and writing too (2). */
  lit?: number;
  /** Named in the holder's will to be freed. */
  will?: boolean;
  /** A service the law could call meritorious (a fire put out, a life saved). */
  merit?: string;
  /** Fled: when, from whose household, where for, and how it ended. */
  fled?: {
    day: number;
    to: BondRefuge;
    /** Held, or under indenture, when they went. */
    was: "held" | "indenture";
    /** The day it's known how it ended. */
    due: number;
    /** What helped or hindered them on the way (a notice posted, a door opened), to the chance of freedom. */
    aid?: number;
    out?: "taken" | "free" | "returned";
  };
  /** Freed: when and how. */
  freed?: { day: number; how: string };
  /** The name they were given at birth, before an enslaver gave them another. */
  born?: string;
  /** LABOUR2 (r21): the business of the household's they work at (a property's id), with `work: "biz"`. */
  biz?: number;
}

/** How a household keeps those it holds: a few plain choices, each with its consequences. */
export interface BondPolicy {
  /** Provisions and clothes: scant, customary or ample. */
  food: 0 | 1 | 2;
  /** Quarters: rough cabins, customary quarters, sound houses. */
  housing: 0 | 1 | 2;
  /** The task system (a day's task, then their own time) or gangs under a driver. */
  regime: "task" | "gang";
  /** Never sell a family apart. */
  families: boolean;
  /** Passes to visit family on other estates. */
  passes: boolean;
  /** Religious instruction and baptism, if they want it. */
  church: boolean;
  /** Teaching letters, where the law allows it. */
  letters: boolean;
  /** Punishment: restraint, as the neighbours do, or harshly. */
  punish: 0 | 1 | 2;
}

/** One thing that happened in a household's bondage (a flight, a death, a birth, a freeing). */
export interface BondNote {
  day: number;
  /** What: "bought", "born", "died", "fled", "taken", "free", "freed", "sold", "rose", "served"... */
  k: string;
  /** Who. */
  c?: number;
  /** How many, or coins. */
  n?: number;
}

/** A petition to free someone, before whoever the law says decides it. */
export interface BondPetition {
  c: number;
  day: number;
  due: number;
  who: string;
  /** Its chance of being granted when it was filed. */
  odds: number;
  /** Filed by your executors, as your will asked. */
  will?: boolean;
}

/** A household's bondage: who it holds, how, and what has happened. */
export interface Bondage {
  /** Those held and those bound by indenture (characters). */
  people: number[];
  policy: BondPolicy;
  /** Where they live and work (your home when you bought them; they follow it where the law allows). */
  home: number;
  /** What has happened, newest last (the last 60). */
  log: BondNote[];
  /** Petitions to free someone, waiting on the council or the court. */
  petitions?: BondPetition[];
  /** Freed people the law has you pay a yearly allowance (New York, the act of 1712). */
  allowance?: number[];
  /** Bonds given for the freed (security the town may call on if they come to want). */
  bonds?: { c: number; sum: number }[];
  /** Lots at a sale bought already ("p:month:i"), so a lot is sold once. */
  bought?: string[];
  /** Freed by this household. */
  freed?: number[];
  /** LABOUR2 (r21): the overseer who manages the household for you (Overseer.ts). */
  overseer?: Overseer | null;
}

/** A command about those held in bondage or bound by indenture (Bondage.ts). */
export interface LabourCommand {
  k: "bond";
  /** buy, work, policy, free, will, sell, hear, purchase, release. */
  act: string;
  /** The person. */
  c?: number;
  /** A sale's lot ("p:month:i"), or "all" (with their family). */
  key?: string;
  /** A policy's name, or a kind of work. */
  kind?: string;
  arg?: number;
}

// ---- CHAMBER (r16)
// The council's varied business, factions that remember how you voted, the
// assembly's yearly session, a seat's work that comes to something later,
// and the small talk of the journal kept fresh.

/** A faction in a colony's politics: the two parties, and four interests. */
export type FactionKey =
  | "court"
  | "country"
  | "merchants"
  | "planters"
  | "frontier"
  | "clergy";

/** One thing a faction remembers of a player. */
export interface FactionWhy {
  /** "voted for presents for the Haudenosaunee". */
  t: string;
  v: number;
  day: number;
}

/** What a faction thinks of a player: how they stand (−40 to 40), and why (newest last). */
export interface FactionMark {
  v: number;
  why: FactionWhy[];
}

/** A councillor's work that comes to something later (a road surveyed opens, a mission takes root). */
export interface LaterWork {
  id: number;
  /** The seat power it came of ("survey", "treat"...). */
  key: string;
  /** Who did it (a character). */
  by: number;
  /** A province, a nation or -1. */
  arg: number;
  /** A second place or nation it touches (a road's province, the nation that watches), or -1. */
  arg2: number;
  /** When it was done, and when it comes to something. */
  day: number;
  due: number;
  /** Settled when it was done, on the chamber's own dice: whether it turns out well. */
  good: boolean;
  /** What it came to, once it has. */
  text?: string;
  tone?: "good" | "bad";
}

/** The assembly's session of a year: its great question and how the house divided. */
export interface HouseSession {
  id: number;
  year: number;
  /** The question (a key of Session.ts QUESTIONS). */
  key: string;
  /** A nation, a province or a person it's about, or -1. */
  arg: number;
  opened: number;
  /** The house divides on this day. */
  until: number;
  /** Players' stands: character id → the choice (0, 1, 2), or -1 for standing aside. */
  stands: Record<number, number>;
  /** How hard a player's speech pulls the members, in hundredths of a member's leaning: character id → pull. */
  swayed: Record<number, number>;
  /** How the house divided, choice by choice, and which carried (once divided). */
  votes?: number[];
  carried?: number;
  /** What came of it, in a line. */
  text?: string;
}

/** A life's small talk kept fresh. */
export interface Chatter {
  /** A line's (or a piece of news's) key → the day it was last said. */
  used: Record<string, number>;
  /** Lines of each kind written to the journal: kind → [the year, how many]. */
  n?: Record<string, [number, number]>;
  /** The faces at the last levee (character ids, sorted). */
  levee?: number[];
}

// ---- POLLS (r16)
// Elections that can be lost: the canvass week by week, money spent on a poll
// (treating, the sheriff's goodwill, a patron's price), computer rivals with
// patrons and money, the governor's interest; renown and favour on a curve,
// favour that slips in an unchanged seat; a paper that speaks for its owner.

/** One line of a candidate's standing at a poll, by a stable key. */
export interface PollLine {
  k: string;
  label: string;
  v: number;
}

/** A week of the canvass: your standing and the strongest rival's. */
export interface CanvassWeek {
  d: number;
  me: number;
  them: number;
}

/** A poll a player is standing in (or sitting for), as its canvass goes. */
export interface Canvass {
  /** "local": a county office (id is the office's); "assembly": the colony's house (id is the nation). */
  kind: "local" | "assembly";
  id: number;
  /** The county it's fought in. */
  p: number;
  /** The day of the count (as the poll stood when last looked at). */
  poll: number;
  /** When the canvass began. */
  since: number;
  /** The strongest rival as it stands (a character), or -1. */
  rival: number;
  /** Week by week, oldest first (the last 30). */
  weeks: CanvassWeek[];
  /** What moved it this week: the biggest changes, by line (+ for you). */
  moved: { label: string; v: number }[];
  /** Last week's lines (key to value), yours and the rival's, to see what moved. */
  lastMe: Record<string, number>;
  lastThem: Record<string, number>;
  /** Money spent on it, by kind ("treat", "sheriff", "patron"). */
  spent: Record<string, number>;
  /** Treating's points (they fade a little each week). */
  treat: number;
  /** The sheriff whose goodwill was bought (a character), or -1. */
  sheriff: number;
  /** A great man whose interest was bought (a character), or -1. */
  patron: number;
  /** The governor's friends work for (1) or against (-1) you, once they've been told. */
  gov?: number;
  /** A sitting member's (or holder's) own canvass points for the count ahead (they fade like any). */
  pts?: number;
}

/** How a poll you stood in came out, and why. */
export interface PollResult {
  day: number;
  kind: "local" | "assembly";
  title: string;
  won: boolean;
  me: number;
  them: number;
  /** Whoever beat you (or came nearest), or -1. */
  rival: number;
  /** The reasons, biggest first. */
  why: string[];
}

/** POLLS' bookkeeping on a life (all optional, so old saves load). */
export interface PollsLife {
  canvass?: Canvass | null;
  last?: PollResult | null;
  /** The seat held (a key), and since when. */
  seat?: string;
  seatSince?: number;
  /** The last yearly reckoning in the seat, and years in a row with nothing delivered. */
  reckoned?: number;
  idle?: number;
  /** The last thing delivered in office (a law, a work, a power carried), and when. */
  delivered?: number;
  deliveredWhat?: string;
  /** Your own paper's puffing of you: its county, how much, and until when. */
  puff?: { p: number; v: number; until: number } | null;
}

/** Money laid out on a poll you're standing in (Canvass.ts). */
export interface PollsCommand {
  k: "polls";
  /** "treat" the voters, the "sheriff"'s goodwill, a "patron"'s price. */
  act: "treat" | "sheriff" | "patron";
  /** The great man asked (for "patron"). */
  c?: number;
}

// ---- CHAIR (r16)
// The road to the governor's chair: the crown's commission and its term, the
// lieutenant governor, a petition to the crown for the governor's recall, the
// house's address against him (his salary withheld, supply refused), the
// capital's fall and following the government, and what a governor (or
// anyone rich) can buy to make a name that lasts.

/** A petition to the crown for the governor's recall, got up over months. */
export interface RecallPetition {
  id: number;
  /** Who got it up (a player's character or one of the computer's people). */
  by: number;
  since: number;
  /** The day it sails for London, and the day the crown's answer comes back. */
  sails: number;
  answer: number;
  stage: "gathering" | "sent";
  /** Councillors and members of the house who've put their names to it. */
  names: number[];
  /** Asked, and wouldn't (they aren't asked again). */
  refused: number[];
  /** Friends at court who'll speak for it (letters that landed). */
  court: number;
  /** The governor's own answer to it: how much his letters take off its chance. */
  defence: number;
}

/** The house's address against the governor: his salary, supply, or both. */
export interface Address {
  id: number;
  /** Who moved it (the speaker, or one of the computer's members). */
  by: number;
  day: number;
  salary: boolean;
  supply: boolean;
  /** The house divides on this day; carried, it stands until `until`. */
  divide: number;
  until: number;
  stage: "moved" | "carried" | "lost" | "yielded" | "dissolved" | "ended";
  ayes: number;
  noes: number;
  /** Players in the house besides its mover, and how they voted (1, -1, 0). */
  votes?: Record<number, number>;
  /** How the governor answered a carried address. */
  answer?: "yield" | "dissolve" | "hold";
  /** Carried by the house's yearly session (CHAMBER), not a division on the speaker's motion. */
  session?: boolean;
}

/** A colony's governorship: the commission, its lieutenant, and what's moving against him. */
export interface ChairState {
  /** Whose commission this is (a new governor gets a new one). */
  gov: number;
  /** The day it began, and the day it runs out (the crown renews it, or names another). */
  since: number;
  ends: number;
  /** Terms he's served in this chair (a renewal adds one). */
  terms: number;
  /** The lieutenant governor (a character id), or -1, and since when. */
  lt: number;
  ltSince: number;
  /** The lieutenant governor acts in his place until this day (laid up, or away). */
  acting?: number;
  /** A computer governor laid up (the gout, a fever) until this day. */
  laidUp?: number;
  /** A player governor out of his colony since this day. */
  away?: number;
  /** Grievances the crown has heard against him (an address carried, a petition near-run). */
  grievances: number;
  /** Towns his colony lost while he governed. */
  lost: number;
  /** A petition for his recall, gathering names or at sea. */
  petition?: RecallPetition | null;
  /** The house's address against him, moved or in force. */
  address?: Address | null;
  /** The last petition and address, for the record and their rests. */
  lastPetition?: { day: number; by: number; won: boolean } | null;
  lastAddress?: number;
  /** A player governor asked the crown for another term: how far it helps. */
  renewAsk?: number;
  /** The lieutenancy was offered to this player, until this day. */
  ltOffer?: { c: number; until: number } | null;
}

/** A life's part in the road to the chair. */
export interface LifeChair {
  /** The first day each step of the road was reached: name, county, court, house, council, lt, governor. */
  steps?: Record<string, number>;
  /** In the house since this day (the speaker's chair wants two years of it under 25). */
  houseSince?: number;
  /** Following the government: the new capital you're making for. */
  follow?: number;
  /** Living outside your colony since this day (its seats lapse after three months). */
  outside?: number;
  /** Marks of greatness, by key: the day each was had. */
  great?: Record<string, number>;
  /** A portrait's sitter (a character id): an heir sits for their own. */
  sitter?: Record<string, number>;
  /** Times each character of the line governed the colony (stints ended), by character id. */
  served?: Record<string, number>;
  /** Governor here lately: until this day the crown looks elsewhere for the chair. */
  lately?: number;
  /** The lieutenancy declined: not offered again until this day. */
  ltDeclined?: number;
  /** Petitions you got up that the crown threw out: the last day (a rest before another). */
  refused?: number;
}

/** A command about the governorship (Chair.ts) or marks of greatness (Grandeur.ts). */
export interface ChairCommand {
  k: "chair";
  /** petition, names, court, withdraw, address, vote, follow, great, lt. */
  act: string;
  /** A mark of greatness's key. */
  key?: string;
  c?: number;
  salary?: boolean;
  supply?: boolean;
  yes?: boolean;
  side?: number;
}

// ---- ECON (r17)
// Two-way trade (a company's return cargo, a sailor's venture for home),
// loans on terms (a bond: the sum, its term, interest at the lawful rate,
// reminders, calling it in, more time, default, forgiving it, taking it in
// kind, suing), and leave from your work.

/** One leg of a company's trade, all told: cargoes sent, what they cost and sold for. */
export interface CompanyLeg {
  n: number;
  cost: number;
  sale: number;
  /** Lost on the way (wrecked, taken or seized). */
  lost: number;
}

/** A company's two legs: outward from its port, and home with the return cargo. */
export interface CompanyLegs {
  out: CompanyLeg;
  back: CompanyLeg;
}

/** A merchant sailor's venture bought at the far port, to sell at home. */
export interface VoyageBack {
  item: TradeItem;
  /** Coins laid out, and the loads they bought there. */
  stake: number;
  loads: number;
  /** Where it was bought (the far port), and the day she sailed with it. */
  from: number;
  sailed: number;
}

/** Where a bond stands. */
export type LoanStatus =
  /** Offered or asked, waiting on the other player's answer. */
  | "offered"
  /** Running at interest until its day. */
  | "running"
  /** Fallen due: payable on demand (it runs on at interest until called). */
  | "due"
  /** Called in: the borrower must pay, ask for time, or say they can't. */
  | "called"
  /** More time granted, until `due`. */
  | "time"
  /** The borrower can't pay: the lender decides (forgive, in kind, sue, more time). */
  | "default"
  /** Before the court (a suit for debt). */
  | "court"
  | "closed";

/** A bond: money lent on terms, between two people. */
export interface Loan {
  id: number;
  /** Who lent, and who owes (characters). */
  lender: number;
  borrower: number;
  /** Players' seats among them (the bond follows the line through an heir). */
  ls?: string;
  bs?: string;
  /** The sum lent, and what's still owed of it. */
  sum: number;
  owed: number;
  /** Interest a year (0.06 for six in a hundred; 0, a friend's loan). */
  rate: number;
  /** Interest the borrower couldn't pay at a month's turn, owed with the rest. */
  arrears: number;
  /** Interest paid, all told. */
  paid: number;
  /** The day it was made, its term in months, and the day it falls due. */
  made: number;
  term: number;
  due: number;
  /** Where it was made (whose law it runs under). */
  p: number;
  status: LoanStatus;
  /** How it came about: a bond drawn up, by letter, a note of hand, a friend's loan, an old debt. */
  how: "bond" | "letter" | "note" | "friend" | "old";
  /** Who asked: the borrower (a loan sought) or the lender (a loan offered). */
  asked?: "borrower" | "lender";
  /** Times more time was granted. */
  grace: number;
  /** Reminders sent: 1 the month before it falls due, 2 on the day. */
  told: number;
  /** More time asked for (months), waiting on the lender. */
  ask?: number;
  /** A suit for debt (its trial). */
  trial?: number;
  /** How it ended, and when. */
  end?: "paid" | "forgiven" | "kind" | "judgment" | "lapsed" | "declined";
  ended?: number;
  /** Its history, oldest first (a few lines). */
  log: { day: number; text: string }[];
}

/** Every bond in the game (players' own; the computer's people's between themselves aren't kept). */
export interface LoanState {
  list: Loan[];
  /** The next bond's number: bonds count on their own, so making one moves nothing else's. */
  next?: number;
}

/** Leave from your work, or a county office. */
export interface Leave {
  /** The job, or a county office (its id). */
  of: "job" | number;
  from: number;
  /** The last day of it: be back at your post the day after. */
  until: number;
  /** Who gave it (a character), or -1. */
  by: number;
  /** On half pay (an officer's), or none. */
  half?: boolean;
  /** Overstayed: the day the warning came. */
  warned?: number;
  /** Gone from the post on it (so being back there ends it). */
  gone?: boolean;
  /** Over (back at the post, or the place lost). */
  ended?: number;
}

/** A life's leave: granted, and any request waiting on another player. */
export interface LeaveState {
  list: Leave[];
  /** Asked of a player master, who hasn't answered yet. */
  asked?: { of: "job" | number; days: number; day: number; to: number } | null;
  /** Refused: not asked again until this day (by what it was for). */
  refused?: Record<string, number>;
}

/** Bonds, leave, a venture for home (Loans.ts, Leave.ts, Company.ts, Voyages.ts). */
export interface EconCommand {
  k: "econ";
  /**
   * lend, borrow, accept, decline, repay, call, time, grant, refuse,
   * forgive, kind, sue, leave, back.
   */
  act: string;
  /** The other party (a character). */
  c?: number;
  /** A bond, or a voyage (a venture for home). */
  id?: number;
  sum?: number;
  /** A bond's term, or the months more asked or granted. */
  months?: number;
  /** Without interest (a friend's loan). */
  free?: boolean;
  /** Days of leave. */
  days?: number;
  /** Leave from a county office (its id); the job if absent. */
  of?: number;
  /** A venture for home: the goods. */
  item?: TradeItem;
}

// ---- TOWNS (r17)
// A town's people grow with it (newcomers by ship and road, households of
// their own, widows who keep house), and a town that's had nobody to marry
// for a year or two draws someone. When a town is taken its places are
// damaged or ruined, not wiped, and its own government (the county court,
// the town meeting, the cabildo, the council fire) builds, repairs and
// rebuilds its public works by vote, paid by a levy and a subscription.

/** How someone came to be among a town's households. */
export type TownCameHow =
  /** By ship: an immigrant family, a servant come out under indenture. */
  | "ship"
  /** Down the road from another town of the colony. */
  | "road"
  /** To kin here: a widow to her sister's, a niece to her uncle's. */
  | "kin"
  /** A child of the town, grown and married, with a household of their own. */
  | "grown"
  /** A widow or widower keeping house after the holder of a post died. */
  | "widow"
  /** The town's families already settled there when it was first known. */
  | "settled"
  /** A native town: kin from another town of the nation, or come to marry. */
  | "visit"
  | "marry";

export interface TownCame {
  day: number;
  how: TownCameHow;
  /** Where from, in words ("Bristol", "Jamestown", "the town of Coweta"). */
  from: string;
  /** What they are, for their card ("a cooper", "a widow", "in service"). */
  as: string;
}

/** An arrival, as the town heard of it. */
export interface TownArrival {
  day: number;
  /** The household's head, and everyone who came with them. */
  c: number;
  folk: number[];
  how: TownCameHow;
  text: string;
  /** A household that left the town, not one that came. */
  gone?: boolean;
}

/** The public works a town's government can build, repair or rebuild. */
export type TownWorkKey =
  | "wharf"
  | "church"
  | "markethouse"
  | "fort"
  | "school"
  | "road"
  | "warehouse"
  | "lighthouse"
  | "courthouse"
  | "landing"
  | "palisade"
  | "councilhouse"
  | "trail";

/** Something of a town's that was damaged or ruined. */
export interface TownRuin {
  key: TownWorkKey;
  /** Levels lost (of a building), or 1 for a work of the town's own. */
  lvl: number;
  day: number;
  /** The nation that did it, or -1. */
  by: number;
  how: "burned" | "abandoned";
}

export type TownWorkStage =
  | "proposed"
  | "carried"
  | "lost"
  | "building"
  | "done"
  | "lapsed";

export interface TownVote {
  c: number;
  /** 1 aye, -1 no, 0 stood aside (a player who didn't vote). */
  v: number;
  why: string;
}

/** A public work before a town's government, carried, building, or done. */
export interface TownWork {
  id: number;
  p: number;
  key: TownWorkKey;
  /** Repairing what was ruined (for half the cost), not building new. */
  repair: boolean;
  /** Who brought it (a member), or petitioned for it (anyone else). */
  by: number;
  petition: boolean;
  /** The nation that held the town when it was put. */
  nation: number;
  stage: TownWorkStage;
  day: number;
  /** The day the body sits on it. */
  sits: number;
  cost: number;
  /** What the levy raises (the rest is the subscription). */
  levy: number;
  /** Pledged by its mover with the proposal (paid when it carries). */
  pledge: number;
  /** Subscribed so far, by character id. */
  subs: Record<number, number>;
  /** Players' own votes, cast before the sitting (character id → 1 or -1). */
  cast: Record<number, number>;
  /** How the body voted, member by member, with their reasons. */
  votes?: TownVote[];
  ayes?: number;
  noes?: number;
  /** The chance it carried with, as it stood at the sitting. */
  odds?: number;
  /** The subscription stays open until this day (then a second levy). */
  until?: number;
  begun?: number;
  done?: number;
}

export interface TownsState {
  /** The town's people at the last month's turn (settlers, or a native town's). */
  seen: Record<number, number>;
  /** Grown since a household last came (arrivals come in proportion). */
  owed: Record<number, number>;
  /** Since when a town has had nobody to marry of each sex. */
  dry: Record<number, { w?: number; m?: number }>;
  /** Since when a player has had nobody here they could court, by seat. */
  lonely: Record<string, number>;
  /** Lately come, oldest first (the last few of each town). */
  came: Record<number, TownArrival[]>;
  /** What stood in each town (building levels), remembered. */
  built: Record<number, Partial<Record<BuildingKind, number>>>;
  /** Who held each town at the last look (a change is handled once). */
  held: Record<number, number>;
  ruins: Record<number, TownRuin[]>;
  /** Works before a town's government, carried, or building. */
  works: TownWork[];
  /** Works done, lost or lapsed, for the record (the last few of each town). */
  past: TownWork[];
  /** Works a town keeps of its own (not a building's level), and since when. */
  kept: Record<number, Partial<Record<TownWorkKey, number>>>;
}

/**
 * What the players are sent of it: the whole of it when any of it moved, as
 * the sea's is, so a player's copy is the server's to the last figure.
 */
export type TownsDelta = TownsState;

/** What the pages read of it. */
export type TownsView = Pick<
  TownsState,
  "came" | "ruins" | "works" | "past" | "kept"
>;

/** A command about a town's public works (Works.ts). */
export interface TownsCommand {
  k: "towns";
  /** propose, vote, subscribe, withdraw. */
  act: string;
  key?: TownWorkKey;
  id?: number;
  /** A vote: 1 aye, -1 no. */
  v?: number;
  /** Coins: a pledge with a proposal, or a subscription. */
  coins?: number;
}

// ---- WAR (r17)

/** WAR (r17): a part of a reckoning, for the page and its tooltips. */
export interface ReclaimPart {
  label: string;
  value: number;
}

/** WAR (r17): a nation's claim on a town it lost: it wants it back. */
export interface Claim {
  p: number;
  /** The nation that lost it. */
  by: number;
  /** Who took it from them. */
  from: number;
  /** The day it was lost. */
  day: number;
  /** How: "treaty" (a peace), "rising" (its people rose), "mended" (an old save's stuck occupation). */
  how: string;
  /** How much they wanted it back when they lost it (0 to 100), and why. */
  base: number;
  parts: ReclaimPart[];
  /** Wars fought for it that didn't win it back (each halves it). */
  tries: number;
  /** A war for it under way: the day it began. */
  war?: number;
}

/** WAR (r17): a town held by rulers who aren't its people's own, and how near it is to rising. */
export interface Yoke {
  p: number;
  /** Who rules it now. */
  ruler: number;
  /** Whose people they are, who has a claim on it (or -1: nobody's). */
  old: number;
  /** 0 to 100: a plot can form from 70; at its day it rises. */
  ferment: number;
  /** Where it's heading, and why (this month's reckoning). */
  target: number;
  parts: ReclaimPart[];
  /** A plot or rising of its people: the movement's id. */
  m?: number;
  /** No new plot before this day (after one is crushed, found out, or fades). */
  rest?: number;
  /** Cowed until this day (after one is crushed or found out). */
  cowed?: number;
}

/** WAR (r17): what a town's rising means to do if it wins. */
export interface TownRising {
  /** The movement. */
  m: number;
  p: number;
  /** The nation it would hand the town back to (-1: a free town). */
  old: number;
  aim: "restore" | "free" | "expel";
  /** What its first night came to: "found", "beaten", "seized" (once it's tried). */
  night?: string;
}

export interface ReclaimState {
  claims: Claim[];
  yokes: Yoke[];
  /** The day each province's present owner took it (missing: since before the game began). */
  held: Record<number, number>;
  risings: TownRising[];
}

/** WAR (r17): a player's part in a town under foreign rule. */
export interface ReclaimCommand {
  k: "reclaim";
  /** stir, join, lead, inform, aim. */
  act: string;
  aim?: "restore" | "free";
}

// ---- CROWN (r18)

/** CROWN (r18): the crown's regiments at sea, bound for a port (shown on the map as they come in). */
export interface CrownSailing {
  id: number;
  /** The colony they're sent to. */
  n: number;
  /** Where they land: the colony's port, or a coast it means to take. */
  port: number;
  /** A landing in force on a coast the colony doesn't hold. */
  force?: boolean;
  departed: number;
  arrive: number;
  /** Aboard: regiments of foot and of guns (a hundred men each, or fewer for a garrison's draft). */
  foot: number;
  guns: number;
  /** Men aboard (a garrison's draft may be less than a regiment). */
  men: number;
  /** Ships of the line with them (an expedition's squadron). */
  ships?: number;
  /** "war": the crown at war sends them; "fort": a garrison's yearly draft; "exp": an expedition. */
  why: "war" | "fort" | "exp";
  /** An expedition's id, or a fortress's province. */
  ask?: number;
  fort?: number;
}

/** CROWN (r18): what a crown has sent its colony. */
export interface CrownSent {
  /** Regiments landed in all, and in the war under way (since `since`). */
  total: number;
  war: number;
  since: number;
  /** Landings in all. */
  landings: number;
  /** Regiments gone home at a peace. */
  home: number;
  /** The colony's gold spent on their passage. */
  gold: number;
  /** The last landing. */
  last?: { day: number; p: number; regs: number; force?: boolean };
  /** The wars it has answered already (keys "a-b-start"), and the year of the last season's draft. */
  wars: string[];
  season?: number;
}

/** CROWN (r18): a fortress port's garrison from Europe. */
export interface CrownFort {
  p: number;
  /** The colony that keeps it (Spain's). */
  n: number;
  /** The garrison's army, while it stands. */
  army?: number;
  /** The day it was last renewed (a draft landed). */
  renewed: number;
}

/** CROWN (r18): a petition to the crown for an expedition to retake a town, and the expedition it brings. */
export interface CrownAsk {
  id: number;
  /** The colony asking. */
  n: number;
  p: number;
  /** Who held the town when the petition began (and since, if it changed). */
  holder: number;
  /** The governor who got it up. */
  by: number;
  /** Got up by the computer's governor. */
  npc?: boolean;
  begun: number;
  sails: number;
  answer: number;
  stage:
    | "gathering"
    | "sent"
    | "granted"
    | "landed"
    | "won"
    | "failed"
    | "refused"
    | "dropped";
  /** The colony's offer: regiments it raises, gold from its treasury (voted by the house). */
  men: number;
  gold: number;
  /** The house has voted the offer (the day), or turned one down (the day, so it isn't put again at once). */
  voted?: number;
  balked?: number;
  /** Coins paid in by players (by seat): handed back if it never sails. */
  paid: Record<string, number>;
  /** Letters of support: councillors and members (character ids), those who wouldn't, and friends at court. */
  council: number[];
  house: number[];
  refused: number[];
  court: number;
  /** Players who asked the governor for it (seats). */
  asked: string[];
  /** The odds when the answer came (for the record). */
  odds?: number;
  /** Granted: the crown's regiments, guns and ships; the day they land; the army; who commands it. */
  regs?: number;
  guns?: number;
  ships?: number;
  lands?: number;
  army?: number;
  general?: number;
  /** The governor (a player) means to command it himself. */
  lead?: boolean;
  /** The crown went to war for it. */
  war?: boolean;
  /** It gives up by this day if the town isn't taken. */
  until?: number;
  /** Players riding with it (seats). */
  riders: string[];
  /** When it ended, and why (in words). */
  ended?: number;
  why?: string;
}

export interface CrownState {
  sailing: CrownSailing[];
  sent: Record<number, CrownSent>;
  forts: Record<number, CrownFort>;
  /** Petitions and expeditions under way. */
  asks: CrownAsk[];
  /** Done (the last few). */
  past: CrownAsk[];
}

/** CROWN (r18): a player's part in a petition for an expedition, and the expedition. */
export interface CrownCommand {
  k: "crown";
  /** begin, letters, court, offer, pay, drop, ask, pledge, write, ride, leave. */
  act: string;
  p?: number;
  men?: number;
  gold?: number;
  coins?: number;
}

// ---- LIFE (r21): skills on a longer road, learning grown by study, health
// with age and strain, opinion that has to be earned, positions for your own
// people, the bawdy house, duels to the death.

/** LIFE (r21): a mark a character carries for a while (or for good). */
export interface LifeMarkR21 {
  /**
   * coward: ran from a duel to the death; pox: caught at a bawdy house;
   * rake: known to keep company at the bawdy house.
   */
  k: "coward" | "pox" | "rake";
  /** The character who carries it (an heir doesn't). */
  c: number;
  day: number;
  /** When it's forgotten (0: never). */
  until: number;
}

/** LIFE (r21): what a life keeps for round 21's systems (optional: old saves have none). */
export interface LifeR21 {
  /**
   * The skill scale the XP is reckoned on: 2 since round 21. An old save's
   * progress toward each next level is carried over once, as a share.
   */
  sk?: number;
  /** Study toward the next point of Learning, for this character (`c`). */
  study?: { c: number; pts: number; grown: number };
  marks?: LifeMarkR21[];
  /** Days of visits to a bawdy house, the last year's (newest last). */
  bawdy?: number[];
  /** The French pox caught: the day it shows itself. */
  poxDue?: number;
  /** A dead duellist's kin, coming for you: who, for whom, and when. */
  kin?: { c: number; dead: number; due: number }[];
}

/** LIFE (r21): what one of your own people is set to do for you. */
export type PostKey =
  | "bookkeeper"
  | "secretary"
  | "steward"
  | "bodyguard"
  | "physician"
  | "tutor"
  | "scout"
  | "chaplain";

/** LIFE (r21): positions for your people; a visit to the bawdy house. */
export interface LifeR21Command {
  k: "r21";
  /** post: put one of your people (`id`) to a position (`post`, "" for none); bawdy: an evening at the bawdy house. */
  act: "post" | "bawdy";
  id?: number;
  post?: PostKey | "";
}

// ---- SHIPS (r21)
// Ships worth owning. Her company taken on by name, each with a role and pay,
// promoted or demoted whenever her owner likes (Hiring.ts: WORK reuses it for
// businesses); charters at the quay (freight, passengers, the coastal packet,
// the fishing grounds, a whaling season, a smuggling run, a venture of your
// own cargo); her refits, her log and her name on the waterfront; no cap on
// how many you own; ships that keep at their work, and sail, without you;
// anchoring or beaching where there's no port; travelling parties; and a
// captain's stay at a port on the way.

/** Someone taken on by name, with a role and pay: a computer character, or a player. */
export interface Hire {
  id: number;
  c: number;
  /** A player's seat (they serve as their job), or absent for the computer's people. */
  seat?: string;
  /** Their role on the outfit's ladder ("hand", "mate", "captain"). */
  role: string;
  /** Coins a month. */
  pay: number;
  since: number;
  /** In this role since (taken on, promoted or demoted). */
  roleSince: number;
  /** 0 to 100: low, and they leave. */
  loyalty: number;
  /** Months unpaid. */
  owed?: number;
}

/** A place offered to a player, waiting on their answer. */
export interface HireOffer {
  id: number;
  c: number;
  seat: string;
  role: string;
  pay: number;
  day: number;
  until: number;
}

/** The people an outfit has taken on by name (a ship's company; a business's staff). */
export interface Roster {
  hires: Hire[];
  offers?: HireOffer[];
}

/** Where a player's place is: the outfit's kind ("ship"), its owner's seat, and its id. */
export interface Berth {
  kind: string;
  seat: string;
  id: number;
  /** The player's own copy of what their place is ("Mate of the Swallow") and pays a month. */
  title: string;
  pay: number;
}

/** What a charter at the quay is. */
export type CharterKind =
  | "freight"
  | "passengers"
  | "packet"
  | "fishing"
  | "whaling"
  | "smuggling"
  | "venture";

/** A charter offered at a quay (the same for everyone that month), or a venture of your own. */
export interface Charter {
  /** "port:month:slot" for one at the quay; "own:<good>:<to>" for a venture. */
  key: string;
  kind: CharterKind;
  from: number;
  /** Where it goes (the far port, the grounds). */
  to: number;
  /** Her lading: a good and its loads, or passengers. */
  good?: string;
  loads?: number;
  heads?: number;
  /**
   * SHIPPING (cq-trade): a venture of your own's other goods (a mixed cargo:
   * fish, lumber and flour for the islands), each bought and sold in its own
   * market. `loads` is the first good's alone.
   */
  more?: { good: string; loads: number }[];
  /** Coins on delivery; a month for the packet and the seasons (an expected month's catch). */
  pay: number;
  /** Days allowed to deliver. */
  days: number;
  /** Months a packet or a season runs. */
  months?: number;
  /** Who's shipping. */
  by: string;
}

/** A charter she's on. */
export interface ShipJob {
  c: Charter;
  taken: number;
  /** Deliver by this day (a quarter's docked after); a season or a packet ends on it. */
  due: number;
  /** "out" making for the far end; "there" at work (a season, the packet's runs); "home" back to her port. */
  phase: "out" | "there" | "home";
  /** Her home port (where a season or a packet comes back to). */
  home: number;
  /** What it's brought so far, and (a venture) what it cost. */
  earned: number;
  cost?: number;
  /** The packet's runs and the season's months, so far. */
  runs: number;
  /** The packet: the day she came in at one end (she sails again after her turn in port). */
  inAt?: number;
}

/** A ship under way with her own master. */
export interface ShipWay {
  prov: number;
  path: number[];
  sea: boolean[];
  depart: number;
  arrive: number;
  dest: number;
  /** Her luck, rolled on her own dice when she sailed: lost on this hop (its index), days lost to weather, damage. */
  lost?: number;
  late?: number;
  dmg?: number;
  /** Hops made so far; km of the whole passage. */
  hop: number;
  km: number;
  /** Who sails her: her owner aboard, commanding (else her own master). */
  owner?: boolean;
}

/** A stop at a port on the way: where she was going, where she is, since when. */
export interface ShipStay {
  dest: number;
  at: number;
  /** The day she came in there (-1: she's still making for it). */
  since: number;
  /** Her owner was sailing her himself (no charter): resuming sails her on with him. */
  own?: boolean;
}

/** A refit to a ship. */
export type RefitKey = "copper" | "sails" | "guns" | "cabins";

/** Travelling with another player. */
export interface Party {
  lead: string;
  since: number;
}

/** Landed on a shore with no port: the ship lies off it until a day. */
export interface Lying {
  ship: string;
  kind: BoatKind;
  p: number;
  until: number;
}

/** SHIPS (r21): a ship's company, charters, refits and stays (Ships.ts). */
export interface ShipCommand {
  k: "ship";
  /** hire, offer, role, pay, dismiss, charter, venture, send, recall, refit, careen, stay, resume, unoffer. */
  act: string;
  /** The boat. */
  id?: number;
  /** A hire on her roster, or an offer. */
  hire?: number;
  /** A character (to take on). */
  c?: number;
  role?: string;
  pay?: number;
  /** A charter's key, a refit's, a good. */
  key?: string;
  to?: number;
  arg?: number;
  /** SHIPPING (cq-trade): a venture's other goods (a mixed cargo). */
  more?: { good: string; loads: number }[];
}

/** SHIPS (r21): travelling parties (Parties.ts). */
export interface PartyCommand {
  k: "party";
  /** ask, invite, leave, part, alight. */
  act: string;
  /** The other player. */
  seat?: string;
}

// ---- WORK (r21): a business's staff by name, partnership buyouts and sales
// by offer, and the work itself (duties by rung, colleagues, the master's
// requests).

/** WORK (r21): a business's staff (Staff.ts), partnership offers (Buyouts.ts), your duties (Duties.ts). */
export interface WorkR21Command {
  k: "staff" | "bid" | "duty";
  /** staff: hire, offer, unoffer, role, pay, dismiss, answer. bid: make, accept, decline, counter, withdraw. duty: set. */
  act: string;
  /** A business (its property id), a firm, or an offer. */
  id?: number;
  /** A hire on its roster, or an offer. */
  hire?: number;
  /** A character. */
  c?: number;
  role?: string;
  pay?: number;
  /** A price. */
  price?: number;
  /** A duty's key, an offer's kind. */
  key?: string;
  arg?: number;
}

/**
 * WORK (r21): an offer between partners (Buyouts.ts): to buy another's
 * whole share at a price ("buy"), to sell them your own ("sell"), or to sell
 * up the whole business ("sellall", every other partner must agree).
 */
export interface FirmBid {
  id: number;
  kind: "buy" | "sell" | "sellall";
  /** Who made it. */
  by: number;
  /** Who answers it (the partner whose share it is, or who'd buy); -1 for selling up (everyone). */
  to: number;
  /** Coins (for selling up, what the partners' parts come to all told, as the town would pay). */
  price: number;
  day: number;
  /** Answered by this day, or it lapses (as declined). */
  until: number;
  /** Counter-offers so far in these talks. */
  round: number;
  /** Selling up: each partner's answer (1 yes, -1 no). */
  yes?: Record<number, number>;
  status:
    | "open"
    | "accepted"
    | "declined"
    | "lapsed"
    | "withdrawn"
    | "countered";
  /** A computer partner's reasons, in a line. */
  why?: string;
}

// ---- EVENTS (r21): vingt-et-un at the tavern
// The innkeeper keeps the bank; up to five punters (players and the town's
// people) each stake on their own hand against it. Two cards each, face
// down; aces one or eleven, court cards ten; draw or stand; over twenty-one
// and the stake is the bank's; the banker turns his cards up and draws to
// seventeen. Every player's copy of the game holds only their own cards
// until they're shown (CardsCore.ts), and never the deck.

/**
 * A playing card, 0 to 51: suit × 13 + rank. Ranks 0 (the ace), 1 to 9 (the
 * two to the ten), 10 the knave, 11 the queen, 12 the king. Suits 0 hearts,
 * 1 diamonds, 2 spades, 3 clubs.
 */
export type Card = number;

/** Someone at a card table. */
export interface CardSeat {
  c: number;
  /** A player's seat in the room; absent for a computer character. */
  seat?: string;
  /** This hand's cards: hidden from everyone else until they're shown. */
  cards: Card[];
  /** How many cards they hold this hand (anyone can see that much). */
  n: number;
  /**
   * In the next hand (in), deciding (play), content (stood), over twenty-one
   * (bust), a natural, sitting this one out (out), or gone from the table.
   */
  state: "in" | "play" | "stood" | "bust" | "natural" | "out" | "gone";
  /** The stake on this hand (0 sitting out). */
  stake: number;
  /** A player's word on the next hand: in (true), sitting out (false), or not said yet. */
  ready?: boolean;
  /** Won (+) or lost (−) at this table so far, all hands together. */
  net: number;
  hands: number;
  /** A computer punter's money for the evening, and the hands they mean to stay for. */
  purse?: number;
  stay?: number;
  /** Got up mid-hand: they go when it's settled. */
  quitting?: boolean;
  /** Hands a player has been sat out of for not answering (twice, and they're stood up). */
  idle?: number;
  /** What went on tick (a drunkard's credit at the bank). */
  tick?: number;
}

/** What happened at a card table, in order, for the browser to play back. */
export interface CardAct {
  /** Counts up through the table's life. */
  n: number;
  k:
    | "sit"
    | "refuse"
    | "deal"
    | "natural"
    | "draw"
    | "stand"
    | "bust"
    | "bank"
    | "settle"
    | "gone"
    | "close";
  /** Who (the banker's acts: the bank's character, or -1 for the house). */
  c: number;
  hand: number;
  /** Cards shown: a natural, a bust, the banker's hand as he plays it. */
  cards?: Card[];
  /** draw: how many cards they hold now. */
  count?: number;
  /** settle: every hand shown, and what each came to (+ won, − lost, 0 a stand-off). */
  hands?: Record<number, Card[]>;
  pay?: Record<number, number>;
  /** deal: who was dealt in, and their stakes. */
  stakes?: Record<number, number>;
  /** What a computer punter said. */
  say?: string;
  /** Made for them (a player who stalled or went away). */
  auto?: boolean;
  /** refuse, gone: why. */
  why?: string;
}

/** A table of vingt-et-un in a tavern. */
export interface CardTable {
  id: number;
  prov: number;
  /** Who opened it (a player's character). */
  host: number;
  /** Who keeps the bank: the innkeeper (a character), or -1 for the house. */
  bank: number;
  /** The stake on each hand. */
  stake: number;
  /** Gathering; a hand being played; between hands; or broken up. */
  status: "open" | "hand" | "between" | "done";
  seats: CardSeat[];
  /** Players asked who haven't answered yet (characters). */
  asked: number[];
  hand: number;
  /** The banker's cards this hand: hidden from everyone until he turns them up. */
  bankCards: Card[];
  /** What's left of the deck this hand (top last). Never sent. */
  deck: Card[];
  acts: CardAct[];
  /** Counts every move: the server's clock for a stalling player goes by it. */
  seq: number;
  opened: number;
  /** The day of the last move (a table left idle breaks up). */
  last: number;
  ended?: number;
  /** The table's own dice (seeded when it opens). Never sent. */
  rng: number;
}

/** Everything of the card tables kept in the game. */
export interface CardsState {
  tables: CardTable[];
}

/** A command at the card table (VingtEtUn.ts). */
export interface CardsCommand {
  k: "cards";
  /** open, ask, join, deal, sitout, draw, stand, leave, auto. */
  act: string;
  id?: number;
  stake?: number;
  ask?: number[];
}

// ---- GOV (r21): expeditions; the governor's desk; a motion to break with
// the crown; founding under another crown.

/** What an expedition goes to do. */
export type ExpedKind =
  | "discover"
  | "river"
  | "trade"
  | "outpost"
  | "mission"
  | "raid"
  | "port";

/** A player who goes with an expedition they don't lead. */
export interface ExpedMember {
  seat: string;
  c: number;
  joined: number;
}

/** A party sent into the wilds: by a player, a governor, or both. */
export interface Expedition {
  id: number;
  kind: ExpedKind;
  /** The colony it goes for. */
  n: number;
  /** Who got it up: a player's seat ("" for a governor's own from the treasury with no player behind it). */
  by: string;
  /** Who leads it: a player's character, or someone hired (or of the court). */
  leader: number;
  /** The leader is a player: their seat. */
  lseat?: string;
  /** Other players with it, and players asked along who haven't answered. */
  members: ExpedMember[];
  asked: string[];
  /** Hands hired for the trip (woodsmen, porters, boatmen; rangers for a raid), and the party's men now. */
  hands: number;
  men: number;
  /** The organiser's own people who go (follower ids). */
  people: number[];
  from: number;
  target: number;
  /** The way, as a nation's party goes (Missions.ts): provinces, by boat or not, days a hop. */
  route: number[];
  sea: boolean[];
  legs: number[];
  /** Set out, at the far end, home again (days); while forming, the day it was planned. */
  start: number;
  arrive: number;
  home: number;
  stage: "forming" | "out" | "there" | "back";
  /** Coins paid by the organiser (and members), and gold from the treasury. */
  cost: number;
  treasury: number;
  /** Trade goods carried (a trading expedition). */
  stake?: number;
  /** Scenes had on the way; levels won or lost for the work at the far end by them. */
  scenes: string[];
  edge: number;
  /** Days lost on the way. */
  lost: number;
  /** The governor's leave for a raid (a commission), or none (a private raid). */
  leave?: boolean;
  /** A grant from the treasury (the petition's id). */
  grant?: number;
  /** How the work at the far end went, and what it brought (shared at home). */
  result?: "won" | "half" | "failed" | "turned";
  haul?: number;
  note?: string;
  /** The day the next scene may come. */
  next?: number;
}

/** An expedition that's over, for the record. */
export interface ExpedPast {
  id: number;
  kind: ExpedKind;
  n: number;
  by: string;
  leader: number;
  target: number;
  start: number;
  end: number;
  result: "won" | "half" | "failed" | "turned" | "lost" | "dropped";
  note: string;
  members: string[];
}

/** A player's petition to the governor for a grant toward an expedition. */
export interface GrantAsk {
  id: number;
  seat: string;
  c: number;
  n: number;
  /** The expedition it's for. */
  x: number;
  kind: ExpedKind;
  target: number;
  gold: number;
  day: number;
  /** When the computer's governor answers (a player governor answers in a scene). */
  answer: number;
  stage: "asked" | "granted" | "refused";
  given?: number;
  byLetter?: boolean;
}

/** A native nation's answer to a raid on one of its towns: a war party against a county. */
export interface Reprisal {
  /** The native nation, the colony, and the county it falls on. */
  n: number;
  against: number;
  p: number;
  day: number;
  /** The town that was raided. */
  from: number;
}

export interface ExpedState {
  list: Expedition[];
  past: ExpedPast[];
  asks: GrantAsk[];
  reprisals: Reprisal[];
}

/** A player's expedition commands. */
export interface ExpedCommand {
  k: "exped";
  /** plan, go, cancel, invite, uninvite, answer, leave, ask, grant, fund, lead. */
  act: string;
  kind?: ExpedKind;
  p?: number;
  /** Who leads it (-1: you), hands to hire, your own people to take. */
  leader?: number;
  hands?: number;
  people?: number[];
  stake?: number;
  /** Paid from the treasury (a governor's own expedition). */
  treasury?: boolean;
  seat?: string;
  id?: number;
  yes?: boolean;
  gold?: number;
  /** A grant's answer: "all", "half" or "none". */
  give?: string;
}

/** A motion before the assembly to break with the crown. */
export interface Motion {
  /** Who moved it (the governor), the day, and the day the house divides. */
  by: number;
  day: number;
  divides: number;
  /** Players' votes (by character): 1 aye, -1 no, 0 abstain. */
  votes: Record<number, number>;
  salt: number;
  /** How it divided. */
  result?: { ayes: number; noes: number; abstain: number; carried: boolean };
}

/** Which side a player took when the colony broke with the crown. */
export type RevSide = "patriot" | "loyal" | "neutral";

/** The governor's own levers, kept on the colony (Nation.desk). */
export interface GovDesk {
  /** Customs duties (DUTIES' index) and when they were last changed. */
  duty?: number;
  dutyAt?: number;
  /** A building programme: which, and the counties built so far. */
  prog?: {
    key: string;
    from: number;
    until: number;
    built: number[];
    next: number;
  } | null;
  /** Musters (0 none, 1 four a year, 2 monthly drill), and ranging companies on the frontier. */
  musters?: number;
  rangers?: number;
  /** The Indian trade licensed and bonded. */
  licence?: boolean;
  /** Truck houses (public trading houses): by native nation, the county. */
  truck?: Record<number, number>;
  /** The last treaty council with each nation (the day). */
  councils?: Record<number, number>;
  /** A motion to break with the crown, and the last one's day. */
  motion?: Motion | null;
  lastMotion?: number;
  /** Declared: the day, the governor who moved it, the counties that held for the crown, the players' sides. */
  rev?: {
    day: number;
    by: number;
    holds: number[];
    sides: Record<string, RevSide>;
  } | null;
  /** The governor's desk: the day the next matter may come. */
  nextMatter?: number;
}

/** The governor's desk commands. */
export interface DeskCommand {
  k: "desk";
  /** duty, prog, musters, rangers, licence, truck, council, pardon, commute, motion, vote, declare, side. */
  act: string;
  level?: number;
  key?: string;
  n?: number;
  p?: number;
  on?: boolean;
  seat?: string;
  vote?: number;
  arg?: string;
}

// ---------------------------------------------------------------- LEGACY (r21)

/** How a character came to a line, and how their part in it ended. */
export type LineCame = "born" | "begin" | "heir" | "takeover";
export type LineEnded = "died" | "europe" | "ended";

/** The line's running counts at a moment, to tell one character's part from the rest. */
export interface TallyMark {
  days: number;
  jobs: number;
  promotions: number;
  children: number;
  marriages: number;
  battles: number;
  battlesWon: number;
  wounds: number;
  provinces: number;
  earned: number;
  elections: number;
  duels: number;
}

/**
 * One character of a line, as their part in it ended: what they were, what
 * they had, and the line's counts when their part began and ended. Nothing
 * secret (no lovers, no plots).
 */
export interface LineRecord {
  c: number;
  /** The days their part began and ended. */
  from: number;
  to: number;
  came: LineCame;
  ended: LineEnded;
  /** The moment that ended it ("Amos Fell died, a fever at 52"). */
  why: string;
  /** What they were at the end ("Master cooper", "Burgess for Jamestown"). */
  title: string;
  home: number;
  /** Their best renown, and the purse they left. */
  renown: number;
  purse: number;
  health: number;
  /** Their skills at the end. */
  skills: Partial<Record<Skill, number>>;
  /** Their husband or wife at the end (-1: none), patron, and friends, rivals, mentor and sworn enemy. */
  spouse: number;
  patron: number;
  ties: { c: number; tie: Tie }[];
  t0: TallyMark;
  t1: TallyMark;
}

/** A line's characters whose parts are done, and the part being played now. */
export interface LifeLegacy {
  recs: LineRecord[];
  /** The part played now: when it began, how, the line's counts then, and its best renown so far. */
  since?: number;
  came?: LineCame;
  t0?: TallyMark;
  peak?: number;
  /**
   * TREE (r25): every marriage of the line's characters, as [character,
   * husband or wife], first to last: a divorce leaves no other mark.
   */
  wed?: [number, number][];
}

// ---------------------------------------------------------------- LABOUR2 (r21)
// Bondage in businesses and in trade, told as history: an overseer who
// manages a household's bound people for its holder (Overseer.ts); those
// held set to work at a business of the household's (BondBiz.ts); and a
// house in the intercolonial trade in people, between ports where it was
// lawful, under the colonies' own duties and bans (TradeLaw.ts, TradeCore.ts,
// BondTrade.ts), with its manifests of named people and the period's voices
// (Labour2Events.ts).

/** How an overseer goes about the work, by his own nature. */
export type OverseerManner = "hard" | "steady" | "fair";

/** What a holder tells the overseer. */
export interface OverseerOrders {
  /** He sets each to the work that suits them ("assign"), or leaves it as you set it ("keep"). */
  work: "assign" | "keep";
  /** Restraint whatever his nature, or as he sees fit. */
  rule: "restraint" | "his";
  /** Whether he sends word each season while you're away. */
  report: boolean;
}

/** A household's overseer: a man of the town, paid wages or a share of the crop. */
export interface Overseer {
  c: number;
  manner: OverseerManner;
  /** His skill at the work (the crop, the season, the people under him), 0 to 20. */
  skill: number;
  /** Wages a month, or shares of the crop (as Virginia's planters often paid). */
  pay: "wage" | "share";
  wage: number;
  shares: number;
  since: number;
  orders: OverseerOrders;
  /** Months unpaid. */
  owed?: number;
  /** The day he last sent word. */
  told?: number;
}

/** Kin aboard a voyage: how one on a manifest is related to another on it. */
export type TradeKin =
  | "mother"
  | "child"
  | "wife"
  | "husband"
  | "sister"
  | "brother"
  | "shipmate";

/** Someone a house in the trade carried, as its manifest names them. */
export interface TradePerson {
  /** The name on the manifest; their own, if they gave it and it differs. */
  n: string;
  born?: string;
  f: boolean;
  a: number;
  o: BondOrigin;
  /** Kin aboard (the index of the other on this manifest), and what they are to this one. */
  kin?: number;
  rel?: TradeKin;
  /** Health when they were put aboard, 0 to 100. */
  h: number;
  /** Their skill at a trade, 0 to 10 (a smith, a weaver, a cooper fetched more). */
  cr: number;
  /** Lately come from Africa (not six months ashore in America): the colonies' duties told them apart. */
  fresh: boolean;
  /** What the house paid for them. */
  paid: number;
  /** What became of them: died on the passage, sold, got free in a rising, taken by a privateer, kept in your own household. */
  fate?: "died" | "sold" | "free" | "taken" | "kept";
  /** Who bought them (in words), for how much; whether the sale parted them from their kin aboard. */
  to?: string;
  got?: number;
  parted?: boolean;
  /** What they said (an index into the voices, TradeCore.ts). */
  said?: number;
}

/** A voyage of a house in the trade: bought at one port, carried, sold at another. */
export interface TradeVoyage {
  id: number;
  from: number;
  to: number;
  sailed: number;
  due: number;
  /** Landed (the sale under way) on this day; sold out by this one. */
  landed?: number;
  sells?: number;
  people: TradePerson[];
  /** What buying them and fitting out the passage cost. */
  cost: number;
  /** The colony's duty paid at the far port, and what the sales brought (less the factor's commission). */
  duty?: number;
  got?: number;
  /** How they were kept on the passage: scant, customary, ample. */
  food: 0 | 1 | 2;
  /** Families sold together (the house's rule), or to whoever bid most. */
  together: boolean;
  /** A rising aboard: put down, or they got away. */
  rose?: "down" | "away";
  /** What happened, day by day, in plain words. */
  log: { day: number; t: string }[];
}

/** What a house in the trade has done, all told. */
export interface TradeTotals {
  voyages: number;
  carried: number;
  died: number;
  sold: number;
  parted: number;
  free: number;
  rose: number;
  /** Carried off by an enemy's privateer in wartime. */
  taken: number;
  /** Coins made (or lost), all told. */
  net: number;
}

/** A house in the intercolonial trade in people (BondTrade.ts). */
export interface TradeHouse {
  name: string;
  founded: number;
  /** Whose ports it trades between (its crown's law). */
  law: "english" | "french" | "spanish";
  /** The colony of its counting room (for the town's view of the trade). */
  col: string;
  /** The route: bought at, sold at; how many a voyage; months between voyages. */
  from: number;
  to: number;
  size: number;
  every: number;
  /** How they're kept on the passage; whether families are sold together. */
  food: 0 | 1 | 2;
  together: boolean;
  /** Sending voyages, or stopped. */
  on: boolean;
  /** The day the next voyage may sail. */
  next: number;
  voyage?: TradeVoyage | null;
  /** The last voyages, newest last. */
  past: TradeVoyage[];
  totals: TradeTotals;
  /** People this house sold lately at a port (it eases month by month): fewer buyers, lower prices. */
  glut?: Record<number, number>;
  /** Wound up on this day. */
  closed?: number;
  /** To be wound up when the voyage at sea is done (the words why, for the journal). */
  ending?: string;
}

/** A command about the household's overseer, those held at your businesses, or a house in the trade. */
export interface Labour2Command {
  k: "bond2";
  /** hire, dismiss, orders, biz, found, route, on, off, close. */
  act: string;
  /** A person (someone held; a candidate's slot). */
  c?: number;
  /** A property (a business), or -1. */
  id?: number;
  pay?: "wage" | "share";
  orders?: Partial<OverseerOrders>;
  route?: {
    from: number;
    to: number;
    size: number;
    every: number;
    food: 0 | 1 | 2;
    together: boolean;
  };
}

// ---------------------------------------------------------------- DLC (r21)

/** What a seat's account owns of Conquest's DLC (the server sets it; Legends come only to an owner). */
export interface LifeDlc {
  legends?: boolean;
  /** CQACH (r22): the account owns 1776: The Revolution (its achievements are for owners). */
  campaign1776?: boolean;
}

/** The 1776 campaign's record (Nation.r76, on the United Colonies). */
export interface Campaign76 {
  /** The war's events that have come, by key: the day. */
  beats: Record<string, number>;
  /** The war's armies the campaign moves, by name ("main": the Continental Army's; the King's by their posts): army ids. */
  armies?: Record<string, number>;
}

/** Who gave a commission: the Continental Congress, or the King's commander. */
export type R76Side = "congress" | "king";

/** A player's part in the 1776 campaign (Life.r76). */
export interface LifeR76 {
  /** The day they were asked to choose a side. */
  sides?: number;
  /** How often they've changed sides (a turncoat is remembered). */
  turned?: number;
  /** The day they last changed sides. */
  turnedAt?: number;
  /** A commission sought: the day (one a season), and the last one given. */
  asked?: number;
  commission?: { by: R76Side; day: number; rank: number } | null;
  /** Spying: the day of the last report, and how many reports. */
  spied?: number;
  reports?: number;
  /** Held as a spy until this day (then exchanged). */
  held?: number;
  /** The war's battles they were at (beat keys). */
  fought?: string[];
}

/** One legend as a life knows it. */
export interface LegendProgress {
  /** The legend (LegendsData.ts). */
  key: string;
  /** When the rumour came, and where it was heard ("the tavern at Havana"). */
  heard: number;
  from: string;
  /** Steps of its trail done (0: only the rumour; the last step is the journey's end). */
  step: number;
  /** Failed tries at the current step (three and the trail goes cold). */
  tries: number;
  /** The day the current step may next be tried. */
  next: number;
  /** Found (the day) and how it came out (an outcome's key), or the trail gone cold. */
  found?: number;
  outcome?: string;
  cold?: number;
  /** A sacred place walked: the day someone will mean it harm (and you're asked to speak for it). */
  keepDue?: number;
}

/** The legends a life has heard of (Life.legends: a player's own secret). */
export interface LegendsState {
  list: LegendProgress[];
  /** The day you may next go asking after old stories. */
  asked?: number;
  /** DLC (r21): a lasting mark of the Fountain (the age the body's decline begins, put off). */
  waters?: number;
  /** Sacred places you've stood up for: the legend's key, the day. */
  kept?: Record<string, number>;
}

/** The DLC's commands: the 1776 campaign ("r76") and Legends ("legend"). */
export interface DlcCommand {
  k: "r76" | "legend";
  /**
   * r76: side, commission, spy. legend: ask (after old stories), work (the
   * trail's next step), drop (give it up).
   */
  act: string;
  key?: string;
  arg?: string;
}

// ---------------------------------------------------------------- CQ24 (r24)
// Round 24's own section. Legends: a sacred place may be plundered as well
// as kept (SacredPlunder.ts). The 1776 campaign runs to 1800, with history
// steered and yielding to what players do (Campaign1776Course.ts). Every
// field is optional, so older saves load.

/** A sacred place dug for what was buried there: its people remember (kept on their nation). */
export interface SacredDug {
  /** The day, and who did it (a character id, and their name as it was told). */
  day: number;
  by: number;
  name: string;
  /** Their nation then. */
  nation: number;
}

export interface Nation {
  /** CQ24 (r24): their sacred places that were plundered (a legend's key), remembered. */
  sacred?: Record<string, SacredDug>;
}

export interface LegendProgress {
  /** CQ24 (r24): you dug the place (the day); what you found, and what you still hold of it. */
  plundered?: number;
  /** The coins it came to, and the thing kept (a relic), if any. */
  got?: number;
  relic?: string;
  /** Caught at it and driven off (the day): the trail lost. */
  caught?: number;
  /** When its people come for what was taken, and how that ended. */
  reckonDue?: number;
  reckoned?: "returned" | "paid" | "talked" | "fought" | "lost";
}

/** CQ24 (r24): the 1776 campaign's course: where history held, and where players turned it. */
export interface Course76 {
  /** Beats that went otherwise (their key): the day, and why (quiet: it followed from a turn already told). */
  turned: Record<string, { day: number; why: string; quiet?: boolean }>;
  /** Beats waiting on what history needed first (their key): the day they were due. */
  held?: Record<string, number>;
  /** Beats fought or contested for real, players being there: where, until when. */
  pending?: Record<
    string,
    { p: number; until: number; kind: "battle" | "take"; tag?: string }
  >;
  /** Battles fought for real at a beat (its key): who carried the day. */
  fought?: Record<string, "us" | "them">;
  /** The war's armies beaten or destroyed where players fought (their tag). */
  fates?: Record<string, { day: number; how: "beaten" | "destroyed" }>;
  /** Towns taken or freed by players' armies, against history (province). */
  towns?: Record<number, { day: number; holder: number; by: string }>;
  /** Divisions in Congress: the beat's key → how it went. */
  votes?: Record<
    string,
    { day: number; ayes: number; noes: number; carried: boolean }
  >;
  /** Players' votes for a coming division: the beat's key → seat → 1, -1 or 0. */
  ballots?: Record<string, Record<string, number>>;
  /** A division lost: when it's put again (the beat's key → day). */
  revote?: Record<string, number>;
  /** A great American victory players won (the day): France takes note. */
  victory?: number;
  /** Britain's will to fight, spent (0 to 1); the peace comes at PEACE_AT. */
  weary?: number;
  /** The day the peace is due, if it comes otherwise than in 1783; and the day it came. */
  peaceDue?: number;
  peace?: number;
  /** The rising put down (the day). */
  crushed?: number;
  /** The day the Continental Army was lost (Congress raises another). */
  armyLost?: number;
  /** Europe's wars with Britain: the day each opens (France, Spain), as the course has them. */
  europe?: Record<string, number>;
  /** The wars the course holds after the peace: the frontier (1790-95) and the Quasi-War (1798-1800). */
  frontier?: { on: boolean; foes: number[] };
  quasi?: boolean;
  /** The first day history turned. */
  since?: number;
  /** Beats that came later than history had them (after a turn): their key → the day. */
  late?: Record<string, number>;
  /** Britain's will spent by players' victories alone (an early peace comes of it). */
  wearyBy?: number;
  /** The day the King's army took Congress's seat (held half a year, the rising is put down). */
  capLost?: number;
  /** Towns held for the King by players' armies when the peace came (they stay British). */
  holds?: number[];
}

export interface Campaign76 {
  /** CQ24 (r24): the course of history (Campaign1776Course.ts). */
  course?: Course76;
}

// ---------------------------------------------------------------- CQTUT (r26)
// Round 26's own section: the first life, a guided tutorial (Tutorial.ts).
// Every field is optional, so older saves load.

/** CQTUT (r26): the people a first life's lessons were made with (character ids). */
export interface TutorialCast {
  /** Your master at the workshop (the town's own). */
  master: number;
  /** Your widowed mother, your sister, and your late father. */
  mother: number;
  sister: number;
  father: number;
  /** A master cooper next door (and his wife), and one across the lane. */
  friend: number;
  friendWife: number;
  rival: number;
}

/** CQTUT (r26): where a first life's lessons stand. */
export interface TutorialState {
  /** The step now (its index in TUTORIAL_STEPS); their number is the end. */
  step: number;
  /** The day the step began. */
  since: number;
  /** A letter of the lessons' own the step waits on (its key), once raised. */
  wait?: string;
  /** Steps done by doing them, and those skipped (their ids). */
  done: string[];
  skipped: string[];
  cast: TutorialCast;
  /** The birthday the lessons wait for (a day). */
  birthday: number;
  /** The last month's turn (pay day) since the step began, for "home". */
  paid?: number;
  /** Letters that came unasked while the lessons ran, kept for after. */
  held?: LifeEventPending[];
  /** Over: every step done or skipped ("done"), or the lessons left. */
  over?: { how: "done" | "left"; day: number };
  /** The end's card put away (carrying on as a normal game). */
  closed?: true;
}

export interface Life {
  /** CQTUT (r26): a first life's lessons, while it has them (and after, marked over). */
  tut?: TutorialState;
}

export interface GameSettings {
  /** CQTUT (r26): a first life, guided (one seat, its own start). */
  tutorial?: true;
}

/**
 * CQTUT (r26): the lessons: a page looked at ("saw", what), a step skipped
 * (the step shown), the lessons left, the end's card put away.
 */
export interface TutorialCommand {
  k: "tut";
  act: "saw" | "skip" | "leave" | "close";
  what?: string;
  step?: number;
}

// ---------------------------------------------------------------- CQFAM (r27): a child heir's guardian

/** Who has the care of a child heir: kin, a friend of the late parent, or the parish. */
export type GuardianKind =
  | "mother"
  | "father"
  | "stepmother"
  | "stepfather"
  | "sibling"
  | "grandparent"
  | "uncle"
  | "aunt"
  | "executor"
  | "trustee"
  | "elders"
  | "parish";

/** A child heir's guardian (c -1: the parish overseers or the elders, nobody by name). */
export interface Guardian {
  c: number;
  kind: GuardianKind;
}

/** CQFAM (r27): one choice the guardian made for the heir. */
export interface WardChoice {
  day: number;
  title: string;
  choice: string;
  /** How a check went (null: there was none). */
  ok: boolean | null;
}

/** CQFAM (r27): how things stood when the guardian took charge, for the account at the end. */
export interface WardStart {
  purse: number;
  renown: number;
  lifestyle: Lifestyle;
  /** Property by id, name and size. */
  property: { id: number; name: string; level: number }[];
  boats: { id: number; name: string }[];
  /** Your people: their follower id and character. */
  people: { id: number; c: number }[];
  skills: Partial<Record<Skill, number>>;
  /** Kin (ids) living then, with whom they were married to. */
  kin: { c: number; spouse: number }[];
  ties: Record<number, Tie>;
  /** Achievements held already. */
  ach: string[];
  /** Betrothals already made (ids). */
  betrothals: number[];
}

/** CQFAM (r27): the guardian running things while the heir grows up. */
export interface WardState {
  g: Guardian;
  /** Their hand with an estate: -3 (careless) to 3 (careful), fixed when they take charge. */
  skill: number;
  /** The day it began, the age it runs to, and the day the heir reaches it. */
  from: number;
  to: number;
  until: number;
  start: WardStart;
  /** The choices the guardian made, oldest first (the last forty). */
  log: WardChoice[];
  /** Choices made in all (the log keeps only the last forty). */
  choices: number;
  /** What the guardian's management made (or lost) in all. */
  managed: number;
  /** What their schooling cost. */
  schooling: number;
  /** Guardians before this one, and why they gave it up. */
  past?: { c: number; kind: GuardianKind; until: number; why: string }[];
  /** Things the guardian did that the heir may want to undo. */
  undo?: string[];
}

/** CQFAM (r27): the account of the years in a guardian's care, given when they end. */
export interface WardReport {
  from: number;
  until: number;
  /** The age reached, and whether it stopped before the age chosen (taken in hand early). */
  age: number;
  early: boolean;
  /** Who had the care of the heir, in a line. */
  guardian: string;
  sections: { key: string; title: string; lines: string[] }[];
  /** Put away from Yourself (still on the Family page). */
  seen?: true;
}

export interface Life {
  /** CQFAM (r27): the colony chosen on the government pages, of those the player rules (decisions apply to it). */
  govern?: number;
  /** CQFAM (r27): a child heir's guardian, named when they succeeded. */
  guard?: Guardian | null;
  /** CQFAM (r27): the guardian in charge, while the years are skipped (or waited out at a shared table). */
  ward?: WardState | null;
  /** CQFAM (r27): the last account of a guardian's years. */
  wardReport?: WardReport | null;
}

/** CQFAM (r27): skip to an age in the guardian's care, take charge early, or put the account away. */
export interface WardCommand {
  k: "ward";
  act: "start" | "stop" | "seen";
  /** The age to skip to (12, 14 or 16). */
  to?: number;
}
