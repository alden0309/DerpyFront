// HIRING (cq-trade): a notice for a place to fill, put in the gazettes and
// up at the coffee-houses and the customs house, so you needn't sail from
// town to town to find a captain.
//
// You post one for a place in an outfit of yours (a ship's company, a
// business's staff: Hiring.ts's ladders), for one of your own people (a
// clerk or factor, a mate, a guide, a tutor...: Followers.ts), or for an
// overseer of the household (Labour2.ts): the pay offered and the least skill
// you'll take. Over the following weeks letters come in from other towns and
// colonies: more of them, and better people, for better pay and a better
// name (your renown; a ship's name on the waterfront). Each says who they
// are, what they can do, where they are and what they ask. Take one on and
// they set out to you, a passage or a road away; when they arrive they're
// taken on by the same flow as anyone hired on the spot (Hiring.ts's `hire`,
// Followers.ts's `takeOnFollower`, Labour2's `engageOverseer`). Decline
// them, or take the notice down, whenever you like.
//
// Letters are drawn on each notice's own dice (the game's seed, the notice,
// the day), so the world's dice are never moved by a notice of yours.

import {
  FOLLOWER_KINDS,
  followerCap,
  peopleOf,
  takeOnFollower,
} from "./Followers";
import type { ConquestGame } from "./Game";
import {
  askingPay,
  countOf,
  fitFor,
  hire,
  type HireHost,
  hostKind,
  type Ladder,
  prospectOf,
  roleOf,
  roleSkillWords,
} from "./Hiring";
import { hooks } from "./Hooks";
import { engageOverseer } from "./Labour2";
import { journal, spend, touchLife } from "./LifeCore";
import {
  type Check,
  isChildLife,
  lifeIsNative,
  meOf,
  no,
  npcSkill,
  yes,
} from "./LifeQueries";
import { SKILL_MAX, SKILL_NAMES, SKILL_STAT } from "./LifeRules";
import type { World } from "./Map";
import { NAMES } from "./Names";
import { seaHopDays } from "./Paths";
import { people } from "./Queries";
import { Rng } from "./Rng";
import type {
  Character,
  FollowerKind,
  GameState,
  JobApplicant,
  JobNotice,
  Life,
  LifeCommand,
  NoticeFor,
  RoleId,
  Skill,
  Stat,
} from "./Types";

const r1 = (v: number) => Math.round(v * 10) / 10;

// ---------------------------------------------------------------- the rules' numbers

export const NOTICE = {
  /** Printing it in the gazettes and posting it about the town. */
  fee: 1,
  /** Notices up at once. */
  most: 6,
  /** Letters a day, at the going pay and a middling name. */
  rate: 0.09,
  /** The pay against the going rate, to this power, on how many write... */
  payPow: 2,
  /** ...between these. */
  payLeast: 0.3,
  payMost: 2.5,
  /** Your renown at which your name counts in full (0.6 to 1.4 times as many letters). */
  renownFull: 40,
  /** How much better they are, a point of fitness for each tenth over the going pay, and for a good name. */
  payQuality: 6,
  repQuality: 4,
  /** An applicant waits this long for an answer, then takes another place. */
  wait: 40,
  /** A notice nobody's answered for this long comes down. */
  lapse: 180,
  /** Letters kept waiting on a notice at once. */
  apps: 8,
  /** A letter from another nation's towns (a Dutchman in Boston, a Huguenot in Charles Town). */
  foreign: 0.15,
  /** Towns this far off write half as often as the next town does. */
  halfKm: 900,
};

/** The kinds of your own people a notice can be put up for (a band of rogues isn't advertised). */
export const NOTICE_FOLLOWERS: FollowerKind[] = [
  "clerk",
  "mate",
  "guide",
  "officer",
  "sword",
  "hand",
  "physician",
  "tutor",
  "interpreter",
];

// ---------------------------------------------------------------- what a place is

/** A place a notice is for, as a notice needs it: its title, going pay, the least it takes, and how fit someone is. */
export interface PlaceSpec {
  key: string;
  title: string;
  going: number;
  /** The least fitness the trade takes on at all. */
  need: number;
  skills: string;
  /** The stats that make someone fit for it (raised in an applicant who's better). */
  stats: Stat[];
  /** The made character's trade (a seaman, a physician), if any. */
  role?: RoleId;
  fit(s: GameState, owner: Life, c: Character): number;
  ask(fit: number, going: number): number;
}

function outfitSpec(
  ladder: Ladder,
  key: string,
  kind: string,
): PlaceSpec | null {
  const role = roleOf(ladder, key);
  if (!role) return null;
  const stats = [
    ...new Set(
      (Object.keys(role.skills) as Skill[]).map((sk) => SKILL_STAT[sk]),
    ),
  ];
  return {
    key,
    title: role.title,
    going: role.pay,
    need: role.need,
    skills: roleSkillWords(role),
    stats,
    ...(kind === "ship"
      ? { role: (key === "surgeon" ? "physician" : "sailor") as RoleId }
      : {}),
    fit: (s, owner, c) => fitFor(prospectOf(s, owner, c, ladder), role),
    ask: (fit) => askingPay({ skills: skillsAt(role.skills, fit) }, role),
  };
}

/** A prospect's skills that come to `fit` for a role (its skills all at fit). */
function skillsAt(
  w: Partial<Record<Skill, number>>,
  fit: number,
): Partial<Record<Skill, number>> {
  const out: Partial<Record<Skill, number>> = {};
  for (const k of Object.keys(w) as Skill[]) out[k] = fit;
  return out;
}

function followerSpec(kind: FollowerKind): PlaceSpec {
  const def = FOLLOWER_KINDS[kind];
  const going = def.wage[0];
  return {
    key: kind,
    title: def.ranks[0],
    going,
    need: 3,
    skills: SKILL_NAMES[def.skill].toLowerCase(),
    stats: [...new Set([def.stat, SKILL_STAT[def.skill]])],
    // As Followers.ts's followerSkill has it at the first rank.
    fit: (s, _owner, c) => Math.min(SKILL_MAX, npcSkill(s, c, def.skill) + 2),
    ask: (fit, g) =>
      r1(Math.min(def.wage[1] ?? g * 1.5, g + Math.max(0, fit - 7) * 0.3)),
  };
}

/** The overseer's place (Labour2.ts): his skill at the work, his wage by it. */
function overseerSpec(): PlaceSpec {
  return {
    key: "overseer",
    title: "Overseer",
    going: 2.5,
    need: 3,
    skills: "the work of the fields",
    stats: [],
    fit: () => 0,
    ask: (fit) => r1(1.8 + 0.15 * fit),
  };
}

/** The outfit a notice is for, if it's an outfit (a ship, a business) that's still yours. */
export function noticeHost(
  s: GameState,
  life: Life,
  f: NoticeFor,
): HireHost | undefined {
  if (!("id" in f)) return undefined;
  return hostKind(f.kind)?.find(s, life.seat, f.id);
}

/** The places a notice can be put up for. */
export function placesFor(s: GameState, life: Life, f: NoticeFor): PlaceSpec[] {
  if (f.kind === "people") return NOTICE_FOLLOWERS.map(followerSpec);
  if (f.kind === "overseer") return [overseerSpec()];
  const host = noticeHost(s, life, f);
  if (!host) return [];
  return host.ladder.roles
    .filter((r) => host.room(r.key) > 0)
    .map((r) => outfitSpec(host.ladder, r.key, host.kind))
    .filter((x): x is PlaceSpec => !!x);
}

export function placeSpec(
  s: GameState,
  life: Life,
  f: NoticeFor,
  key: string,
): PlaceSpec | undefined {
  if (f.kind === "people")
    return NOTICE_FOLLOWERS.includes(key as FollowerKind)
      ? followerSpec(key as FollowerKind)
      : undefined;
  if (f.kind === "overseer")
    return key === "overseer" ? overseerSpec() : undefined;
  const host = noticeHost(s, life, f);
  return host
    ? (outfitSpec(host.ladder, key, host.kind) ?? undefined)
    : undefined;
}

/** Where a notice's people are to come to: the outfit's port, or where you put it up. */
function postedAt(s: GameState, life: Life, f: NoticeFor): number {
  const host = noticeHost(s, life, f);
  if (host) return host.prov;
  if (f.kind === "overseer") return life.bondage?.home ?? life.home;
  return life.prov;
}

export function noticesOf(life: Life): JobNotice[] {
  return life.notices ?? [];
}

function sameFor(n: JobNotice, f: NoticeFor): boolean {
  return (
    n.for.kind === f.kind &&
    ("id" in n.for ? n.for.id : -1) === ("id" in f ? f.id : -1)
  );
}

/** Applicants taken on and on their way, for a place. */
export function comingFor(life: Life, f: NoticeFor, key: string): number {
  return noticesOf(life)
    .filter((n) => sameFor(n, f) && n.role === key)
    .reduce(
      (m, n) => m + n.apps.filter((a) => a.comes !== undefined).length,
      0,
    );
}

/** Room for one more in this place, counting those on their way. */
function roomCheck(s: GameState, life: Life, f: NoticeFor, key: string): Check {
  const coming = comingFor(life, f, key);
  if (f.kind === "people") {
    if (peopleOf(life).length + coming >= followerCap(s, life))
      return no(
        `You can keep ${followerCap(s, life)} people (more with leadership)${coming ? `, ${coming} on their way` : ""}.`,
      );
    return yes;
  }
  if (f.kind === "overseer") {
    if (life.bondage?.overseer) return no("You have an overseer already.");
    if (!life.bondage?.people.length)
      return no("Your household holds no one to oversee.");
    if (coming) return no("Your new overseer is on his way.");
    return yes;
  }
  const host = noticeHost(s, life, f);
  if (!host) return no("It isn't yours any more.");
  const room = host.room(key) - countOf(host, key) - coming;
  if (room <= 0)
    return no(
      `${host.name.replace(/^\w/, (m) => m.toUpperCase())} has no more room for that${coming ? ` (${coming} on the way)` : ""}.`,
    );
  return yes;
}

// ---------------------------------------------------------------- putting one up

export function postCheck(
  s: GameState,
  life: Life,
  f: NoticeFor,
  key: string,
  pay: number,
  need: number,
): Check {
  if (!meOf(s, life) || life.watching) return no("You're watching.");
  if (isChildLife(s, life)) return no("Not until you're sixteen.");
  if (lifeIsNative(s, life) && f.kind !== "people")
    return no("Your people don't take on strangers by gazette.");
  const spec = placeSpec(s, life, f, key);
  if (!spec) return no("No such place.");
  if (!Number.isFinite(pay) || pay < 0.5 || pay > 40)
    return no("Pay is 0.5 to 40 a month.");
  if (!Number.isFinite(need) || need < 0 || need > SKILL_MAX)
    return no(`Ask for 0 to ${SKILL_MAX}.`);
  if (noticesOf(life).length >= NOTICE.most)
    return no(`You have ${NOTICE.most} notices up already.`);
  if (noticesOf(life).some((n) => sameFor(n, f) && n.role === key))
    return no("You have a notice up for that already.");
  const room = roomCheck(s, life, f, key);
  if (!room.ok) return room;
  if (life.purse < NOTICE.fee) return no(`Printing it: ${NOTICE.fee} coin.`);
  return yes;
}

export function postNotice(
  g: ConquestGame,
  life: Life,
  f: NoticeFor,
  key: string,
  pay: number,
  need: number,
): string | null {
  const s = g.s;
  const check = postCheck(s, life, f, key, pay, need);
  if (!check.ok) return check.why;
  const spec = placeSpec(s, life, f, key)!;
  spend(g, life, NOTICE.fee);
  const n: JobNotice = {
    id: g.nextId(),
    for: f,
    role: key,
    pay: r1(pay),
    need: Math.round(need),
    p: postedAt(s, life, f),
    posted: s.day,
    acted: s.day,
    apps: [],
  };
  (touchLife(g, life).notices ??= []).push(n);
  journal(
    g,
    life,
    `You put a notice in the gazettes and up at the coffee-houses: ${noticeWords(s, g.w, life, n, spec)}. Letters should come in over the weeks.`,
  );
  return null;
}

/** "a captain wanted for the Swallow at Boston, 6 a month, seamanship and leadership 9 or better". */
export function noticeWords(
  s: GameState,
  w: World,
  life: Life,
  n: JobNotice,
  spec = placeSpec(s, life, n.for, n.role),
): string {
  const host = noticeHost(s, life, n.for);
  const title = (spec?.title ?? n.role).toLowerCase();
  const at = w.map.provinces[n.p]?.name ?? "the town";
  const forWhom = host
    ? ` for ${host.name}`
    : n.for.kind === "overseer"
      ? " for the household"
      : "";
  return `a ${title} wanted${forWhom} at ${at}, ${n.pay} a month, ${spec?.skills ?? "skill"} ${n.need} or better`;
}

export function withdrawNotice(
  g: ConquestGame,
  life: Life,
  id: number,
): string | null {
  const n = noticesOf(life).find((x) => x.id === id);
  if (!n) return "No such notice.";
  const coming = n.apps.filter((a) => a.comes !== undefined);
  touchLife(g, life);
  if (coming.length) {
    // Those already on their way still come: the notice only stops the letters.
    n.closed = true;
    n.apps = coming;
  } else life.notices = noticesOf(life).filter((x) => x !== n);
  journal(
    g,
    life,
    `You take down your notice (${noticeWords(g.s, g.w, life, n)})${coming.length ? `; ${coming.length === 1 ? "the one" : "those"} you've sent for will still come` : ""}.`,
  );
  return null;
}

export function declineApplicant(
  g: ConquestGame,
  life: Life,
  id: number,
  app: number,
): string | null {
  const n = noticesOf(life).find((x) => x.id === id);
  const a = n?.apps.find((x) => x.id === app);
  if (!n || !a) return "They've gone elsewhere.";
  if (a.comes !== undefined) return "They're on their way to you.";
  touchLife(g, life);
  n.apps = n.apps.filter((x) => x !== a);
  n.acted = g.s.day;
  return null;
}

/** Days for someone to come from one town to another: a passage between ports, the road otherwise. */
export function comeDays(w: World, from: number, to: number): number {
  if (from === to) return 1;
  const A = w.map.provinces[from];
  const B = w.map.provinces[to];
  if (!A || !B) return 30;
  const km = kmApart(A.lat, A.lon, B.lat, B.lon);
  // A passage to find (two days), and the coast a third longer than the crow flies.
  if (A.coastal && B.coastal) return 2 + seaHopDays(km * 1.3);
  return 1 + Math.ceil((km * 1.3) / 35);
}

function kmApart(la1: number, lo1: number, la2: number, lo2: number): number {
  const rad = Math.PI / 180;
  const dLat = (la2 - la1) * rad;
  const dLon = (lo2 - lo1) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(la1 * rad) * Math.cos(la2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function takeCheck(
  s: GameState,
  life: Life,
  n: JobNotice | undefined,
  a: JobApplicant | undefined,
): Check {
  if (!meOf(s, life) || life.watching) return no("You're watching.");
  if (!n || !a) return no("They've gone elsewhere.");
  if (a.comes !== undefined) return no("They're on their way to you.");
  const room = roomCheck(s, life, n.for, n.role);
  if (!room.ok) return room;
  return yes;
}

/** Send for an applicant: they set out to you, and are taken on when they arrive. */
export function takeApplicant(
  g: ConquestGame,
  life: Life,
  id: number,
  app: number,
): string | null {
  const s = g.s;
  const n = noticesOf(life).find((x) => x.id === id);
  const a = n?.apps.find((x) => x.id === app);
  const check = takeCheck(s, life, n, a);
  if (!check.ok) return check.why;
  touchLife(g, life);
  const days = comeDays(g.w, a!.from, n!.p);
  a!.comes = s.day + days;
  n!.acted = s.day;
  const from = g.map.provinces[a!.from]?.name ?? "afar";
  journal(
    g,
    life,
    `You write to ${a!.first} ${a!.family} at ${from} to come${a!.from === n!.p ? "" : ` to ${g.map.provinces[n!.p]?.name ?? "you"}`}, at ${a!.ask} a month: about ${days} day${days === 1 ? "" : "s"} on the way.`,
    "good",
  );
  // The place filled, the others are told so (their letters come down).
  if (!roomCheck(s, life, n!.for, n!.role).ok) {
    n!.apps = n!.apps.filter((x) => x.comes !== undefined);
    n!.closed = true;
  }
  return null;
}

// ---------------------------------------------------------------- letters

/** A notice's own dice for a day. */
function noticeDice(s: GameState, id: number, day: number): Rng {
  return new Rng({
    rng:
      (Math.imul(s.settings.seed | 0, 0x2545f491) ^
        Math.imul(id + 3301, 0x9e3779b1) ^
        Math.imul(day + 17, 0x85ebca6b)) |
      0,
  });
}

/** How your name draws letters: 0.6 times as many with none, 1.4 with a great one (and a ship's own name). */
export function nameDraw(
  s: GameState,
  life: Life,
  n: Pick<JobNotice, "for">,
): number {
  let v = 0.6 + 0.8 * Math.max(0, Math.min(1, life.renown / NOTICE.renownFull));
  const host = noticeHost(s, life, n.for);
  if (host) v *= 0.75 + Math.max(0, Math.min(100, host.rep)) / 200;
  return v;
}

/** The pay against the going rate, as it draws letters. */
export function payDraw(pay: number, going: number): number {
  const x = pay / Math.max(0.1, going);
  return Math.max(
    NOTICE.payLeast,
    Math.min(NOTICE.payMost, x ** NOTICE.payPow),
  );
}

/** Letters a day this notice draws, on average (before its requirement turns some away). */
export function letterRate(
  s: GameState,
  w: World,
  life: Life,
  n: JobNotice,
): number {
  const spec = placeSpec(s, life, n.for, n.role);
  if (!spec) return 0;
  const port = s.provinces[n.p]?.b.port ?? 0;
  const town = port >= 2 ? 1.3 : port >= 1 ? 1 : 0.7;
  return Math.min(
    0.6,
    NOTICE.rate * payDraw(n.pay, spec.going) * nameDraw(s, life, n) * town,
  );
}

/** The fitness of the next who'd write (on a notice's dice), before the requirement. */
function drawFit(r: Rng, spec: PlaceSpec, n: JobNotice, name: number): number {
  const over = n.pay / Math.max(0.1, spec.going) - 1;
  return Math.max(
    0,
    Math.min(
      SKILL_MAX,
      Math.round(
        spec.need -
          2 +
          r.next() * 8 +
          over * NOTICE.payQuality +
          (name - 1) * NOTICE.repQuality,
      ),
    ),
  );
}

/** Towns letters may come from: settled colonial towns, nearer and bigger ones oftener. */
function fromTown(s: GameState, w: World, r: Rng, n: JobNotice): number {
  const here = s.provinces[n.p];
  const nation = here?.owner ?? -1;
  const foreign = r.chance(NOTICE.foreign);
  const A = w.map.provinces[n.p];
  let total = 0;
  const pool: [number, number][] = [];
  s.provinces.forEach((pr, p) => {
    const owner = pr.owner >= 0 ? s.nations[pr.owner] : undefined;
    if (owner?.kind !== "power" || pr.occupier >= 0) return;
    if (foreign ? pr.owner === nation : pr.owner !== nation) return;
    const folk = people(pr);
    if (folk < 300) return;
    const B = w.map.provinces[p];
    const km = A && B ? kmApart(A.lat, A.lon, B.lat, B.lon) : 2000;
    const wgt = Math.sqrt(folk) / (1 + km / NOTICE.halfKm);
    total += wgt;
    pool.push([p, wgt]);
  });
  if (!pool.length) return n.p;
  let u = r.next() * total;
  for (const [p, wgt] of pool) if ((u -= wgt) <= 0) return p;
  return pool[pool.length - 1][0];
}

const LETTERS = [
  "writes a fair hand and gives two references",
  "saw your notice in the gazette",
  "read your notice at the coffee-house",
  "is lately out of a place, the last master having died",
  "wants to better himself",
  "has a family to keep",
  "came over last year and is looking for a start",
  "is known to a merchant of your acquaintance",
];

/** A character for an applicant (not yet in the game: for their fitness, and when they're taken on). */
export function applicantChar(
  s: GameState,
  a: JobApplicant,
  role?: RoleId,
): Character {
  const n = s.nations[a.nation] ?? s.nations[0];
  return {
    id: -1,
    first: a.first,
    family: a.family,
    title: null,
    female: a.female,
    born: a.born,
    nation: n.id,
    culture: n.culture,
    religion: n.religion,
    stats: { ...a.stats },
    traits: [],
    alive: true,
    died: null,
    spouse: -1,
    father: -1,
    mother: -1,
    children: [],
    ambition: null,
    scheme: null,
    memories: [],
    lastBirth: -9999,
    made: false,
    ...(role ? { role } : {}),
  };
}

/** A letter in answer to a notice, or none (the would-be applicant isn't up to what you ask). */
function letter(
  g: ConquestGame,
  life: Life,
  n: JobNotice,
  spec: PlaceSpec,
  r: Rng,
): JobApplicant | null {
  const s = g.s;
  const want = drawFit(r, spec, n, nameDraw(s, life, n));
  if (want < n.need) return null;
  const from = fromTown(s, g.w, r, n);
  const nation = s.provinces[from]?.owner ?? s.provinces[n.p]?.owner ?? 0;
  const culture = s.nations[nation]?.culture ?? "english";
  const names = NAMES[culture] ?? NAMES.english;
  const female =
    spec.key === "tutor"
      ? r.chance(0.35)
      : spec.key === "clerk" || spec.key === "physician"
        ? r.chance(0.15)
        : r.chance(0.04);
  const age = 20 + r.int(0, 26);
  const stats: Record<Stat, number> = {
    dip: r.int(3, 7),
    mar: r.int(3, 7),
    ste: r.int(3, 7),
    int: r.int(3, 7),
    lea: r.int(3, 7),
  };
  const a: JobApplicant = {
    id: g.nextId(),
    first: r.pick(female ? names.female : names.male)!,
    family: r.pick(names.family)!,
    female,
    born: s.day - age * 365 - r.int(0, 364),
    stats,
    from,
    nation,
    fit: 0,
    ask: 0,
    wrote: s.day,
    note: r.pick(LETTERS)!,
  };
  if (spec.key === "overseer") {
    a.fit = want;
    a.manner = (["hard", "steady", "fair"] as const)[r.int(0, 2)];
  } else {
    // Raise what makes them fit until they're as good as they'd write themselves.
    const c = applicantChar(s, a, spec.role);
    let fit = spec.fit(s, life, c);
    for (let i = 0; i < 30 && fit < want && spec.stats.length; i++) {
      const st = spec.stats[r.int(0, spec.stats.length - 1)];
      if (c.stats[st] >= 14) continue;
      c.stats[st]++;
      fit = spec.fit(s, life, c);
    }
    if (fit < n.need) return null;
    a.stats = { ...c.stats };
    a.fit = Math.round(fit * 10) / 10;
  }
  // They ask by what they're worth, but write only if your pay is near it.
  const worth = spec.ask(a.fit, spec.going);
  if (worth > n.pay * 1.15) return null;
  a.ask = r1(Math.max(spec.going * 0.8, Math.min(n.pay, worth * 1.05)));
  return a;
}

/** Each day: letters in answer to your notices, those you sent for arriving, stale letters and notices lapsing. */
export function noticesDaily(g: ConquestGame, life: Life): void {
  const list = life.notices;
  if (!list?.length) return;
  const s = g.s;
  for (const n of [...list]) {
    // Those sent for, arriving.
    for (const a of [...n.apps])
      if (a.comes !== undefined && a.comes <= s.day) arrive(g, life, n, a);
    if (n.closed) {
      if (!n.apps.length)
        touchLife(g, life).notices = noticesOf(life).filter((x) => x !== n);
      continue;
    }
    // Letters waiting too long: they've found other places.
    const stale = n.apps.filter(
      (a) => a.comes === undefined && s.day - a.wrote > NOTICE.wait,
    );
    if (stale.length) {
      touchLife(g, life);
      n.apps = n.apps.filter((a) => !stale.includes(a));
    }
    // A notice nobody's done anything about comes down.
    if (s.day - n.acted > NOTICE.lapse && !n.apps.length) {
      touchLife(g, life).notices = noticesOf(life).filter((x) => x !== n);
      journal(
        g,
        life,
        `Your notice has come down after ${Math.round((s.day - n.posted) / 30)} months (${noticeWords(s, g.w, life, n)}).`,
      );
      continue;
    }
    const spec = placeSpec(s, life, n.for, n.role);
    if (!spec || !roomCheck(s, life, n.for, n.role).ok) continue;
    if (n.apps.filter((a) => a.comes === undefined).length >= NOTICE.apps)
      continue;
    const r = noticeDice(s, n.id, s.day);
    if (!r.chance(letterRate(s, g.w, life, n))) continue;
    const a = letter(g, life, n, spec, r);
    if (!a) continue;
    touchLife(g, life);
    n.apps.push(a);
    journal(
      g,
      life,
      `A letter from ${a.first} ${a.family} at ${g.map.provinces[a.from]?.name ?? "afar"}, in answer to your notice for a ${spec.title.toLowerCase()}: ${spec.skills} ${Math.floor(a.fit)}, asks ${a.ask} a month.`,
    );
  }
}

/** Arrived: taken on as anyone hired on the spot is (or, with no place for them now, gone home). */
function arrive(
  g: ConquestGame,
  life: Life,
  n: JobNotice,
  a: JobApplicant,
): void {
  const s = g.s;
  touchLife(g, life);
  n.apps = n.apps.filter((x) => x !== a);
  const spec = placeSpec(s, life, n.for, n.role);
  const where = g.map.provinces[n.p]?.name ?? "you";
  const gone = (why: string) =>
    journal(
      g,
      life,
      `${a.first} ${a.family} came to ${where} at your word, but ${why}: ${a.female ? "she" : "he"} goes home again.`,
      "bad",
    );
  if (!spec) return gone("the place is gone");
  // Room was kept for them while they travelled (they're counted as coming).
  const c = makeApplicant(g, a, spec.role);
  c.home = n.p;
  let err: string | null = null;
  if (n.for.kind === "people") {
    if (peopleOf(life).length >= followerCap(s, life))
      err = "you have no room for anyone more";
    else takeOnFollower(g, life, c, n.role as FollowerKind, a.ask, a.from);
  } else if (n.for.kind === "overseer") {
    if (life.bondage?.overseer) err = "you have an overseer now";
    else if (!life.bondage?.people.length)
      err = "there's no one to oversee now";
    else
      err = engageOverseer(g, life, c, {
        skill: Math.round(a.fit),
        manner: a.manner ?? "steady",
        wage: a.ask,
        note: a.note,
      });
  } else {
    const host = noticeHost(s, life, n.for);
    if (!host) err = "what they were to work at isn't yours any more";
    else {
      const there = s.locals[host.prov] ?? [];
      if (!there.includes(c.id)) {
        s.locals[host.prov] = [...there, c.id];
        g.localsChanged(host.prov);
      }
      err = hire(g, host, c, n.role, a.ask, true);
    }
  }
  if (err) gone(err.replace(/\.$/, "").replace(/^\w/, (m) => m.toLowerCase()));
}

/** The applicant made a character of the game, at home where they wrote from till now. */
function makeApplicant(
  g: ConquestGame,
  a: JobApplicant,
  role?: RoleId,
): Character {
  const s = g.s;
  const fake = applicantChar(s, a, role);
  const c: Character = { ...fake, id: s.nextId++, home: a.from };
  s.chars[c.id] = c;
  g.touchChar(c);
  return c;
}

// ---------------------------------------------------------------- commands

export function noticeCommand(
  g: ConquestGame,
  life: Life,
  c: LifeCommand,
): string | null | undefined {
  if (c.k !== "notice") return undefined;
  if (isChildLife(g.s, life)) return "Not as a child.";
  switch (c.act) {
    case "post":
      return postNotice(
        g,
        life,
        c.for ?? { kind: "people" },
        c.role ?? "",
        c.pay ?? 0,
        c.need ?? 0,
      );
    case "withdraw":
      return withdrawNotice(g, life, c.id ?? -1);
    case "take":
      return takeApplicant(g, life, c.id ?? -1, c.app ?? -1);
    case "decline":
      return declineApplicant(g, life, c.id ?? -1, c.app ?? -1);
  }
  return "Unknown.";
}

hooks.command.push(noticeCommand);
hooks.lifeDaily.push(noticesDaily);
