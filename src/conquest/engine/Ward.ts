// CQFAM (r27): a child heir's guardian, and the years skipped to coming of
// age. When a line passes to a child, someone has the care of them and the
// estate until they are sixteen: the surviving parent, the nearest grown kin,
// a friend of the late parent named executor, a trustee of standing in the
// town, or (with nobody) the parish overseers or the elders. The player may
// leave things in the guardian's hands and skip the years, to sixteen or to
// twelve or fourteen if there's something a youngster wants to do sooner:
// the guardian answers the letters as their own nature would, keeps the
// estate (a little better or worse by their hand with money, never ruin),
// sees to the heir's lessons, and at the end there's an account of the
// years: the money and the property, the household, the family's births,
// deaths and marriages, what the guardian decided, friendships, what was
// learned, and anything the guardian did that the heir may want to undo.
// The world runs on day by day meanwhile (Pace.ts and the server run the
// skip), so ageing, schooling, deaths and marriages, businesses,
// achievements and the books all go on as ever.

import { ACHIEVEMENT_BY_KEY } from "./Achievements";
import { dateOf } from "./Calendar";
import { dismiss, peopleOf } from "./Followers";
import type { ConquestGame } from "./Game";
import { hooks } from "./Hooks";
import { withFlow } from "./LedgerCore";
import {
  earn,
  gainXp,
  journal,
  remembers,
  setTie,
  touchLife,
} from "./LifeCore";
import { answerFor, eventOptions } from "./LifeEvents";
import {
  type Check,
  isChildLife,
  isPlayed,
  lifeIsNative,
  meOf,
  monthlyBudget,
  no,
  npcSkill,
  opinionOf,
  siblingsOf,
  yes,
} from "./LifeQueries";
import { JOBS, SKILL_NAMES } from "./LifeRules";
import { owing } from "./LoanCore";
import { wake } from "./Pace";
import { ageOf, charName, hasTrait, stat } from "./Queries";
import { ADULT_AGE, DAYS_PER_YEAR } from "./Rules";
import type {
  Character,
  GameState,
  Guardian,
  GuardianKind,
  Life,
  LifeEventPending,
  RoleId,
  Skill,
  Tie,
  WardCommand,
  WardReport,
  WardStart,
  WardState,
} from "./Types";
import { SKILLS } from "./Types";
import { worldRng } from "./WorldRng";

/** The ages the years may be skipped to: twelve and fourteen on the way, and coming of age. */
export const WARD_AGES = [12, 14, ADULT_AGE];
/** A grown guardian: at least this old. */
const GUARDIAN_AGE = 18;
/** The guardian's management: so much of the purse a month for each step of their hand (−3 to 3). */
const MANAGE_RATE = 0.0006;
/** Their luck on top, either way, a month. */
const MANAGE_LUCK = 0.0004;
/** Never more than this either way in a month. */
const MANAGE_CAP = 4;
/** Never ruin: all their losses together are held to this share of the purse they were given. */
const MANAGE_FLOOR = 0.15;
/** The lessons they see to: xp a month in the first skill, the second, and their own best. */
const LESSONS = { first: 10, second: 4, own: 5, perSkill: 2 };
/** What the lessons cost a month, when the purse can stand it. */
const LESSON_FEE = 0.3;
/** Choices kept in the log. */
const LOG_MAX = 40;
/** Choices told in the account. */
const TELL_MAX = 12;

/** The flow name for the guardian's management in the month's books. */
export const GUARDIAN_FLOW = {
  key: "guardian",
  label: "Your guardian's management",
};
export const LESSON_FLOW = { key: "lessons", label: "Lessons" };

// ---------------------------------------------------------------- who

const TRUSTEE_ROLES: Partial<Record<RoleId, number>> = {
  official: 5,
  lawyer: 4,
  preacher: 4,
  merchant: 3,
  planter: 3,
  physician: 2,
  printer: 1,
  trader: 1,
};
const ELDER_ROLES: Partial<Record<RoleId, number>> = {
  elder: 5,
  sachem: 4,
  healer: 2,
};

function grown(s: GameState, c: Character | undefined, heir: number): boolean {
  return (
    !!c &&
    c.alive &&
    !c.abroad &&
    c.id !== heir &&
    ageOf(s, c) >= GUARDIAN_AGE &&
    !isPlayed(s, c.id)
  );
}

function parentsOf(s: GameState, c: Character | undefined): Character[] {
  if (!c) return [];
  return [s.chars[c.father], s.chars[c.mother]].filter(
    (x): x is Character => !!x,
  );
}

/**
 * Who should have the care of a child heir: the surviving parent, the
 * nearest grown kin, the late parent's friend as executor, a trustee of
 * standing in the town, or the parish (the elders, among the native peoples).
 * `was`: the one the line came from and their friends; `not`: guardians
 * already tried (dead or gone).
 */
export function pickGuardian(
  s: GameState,
  life: Life,
  heir: Character,
  was?: { c: number; ties: Record<number, Tie> },
  not: ReadonlySet<number> = new Set(),
): Guardian {
  const home = life.home;
  const late = was?.c ?? life.line[life.line.length - 2] ?? -1;
  const ok = (c: Character | undefined): c is Character =>
    grown(s, c, heir.id) && !not.has(c!.id) && c!.id !== late;
  // Those at home first, then the eldest.
  const best = (list: Character[]): Character | undefined =>
    list
      .filter(ok)
      .sort(
        (a, b) =>
          Number(b.home === home) - Number(a.home === home) || a.born - b.born,
      )[0];
  const native = lifeIsNative(s, life);
  const parents = parentsOf(s, heir);
  const mother = s.chars[heir.mother];
  const father = s.chars[heir.father];
  const grand = parents.flatMap((p) => parentsOf(s, p));
  const sibs = siblingsOf(s, heir);
  const uncles = (p: Character | undefined) =>
    p ? siblingsOf(s, p).filter((x) => !x.female) : [];
  const aunts = (p: Character | undefined) =>
    p ? siblingsOf(s, p).filter((x) => x.female) : [];
  const steps = (): Character[] => {
    const lateC = s.chars[late];
    const sp = lateC ? s.chars[lateC.spouse] : undefined;
    return sp && !parents.includes(sp) && sp.home === home ? [sp] : [];
  };
  const order: [
    GuardianKind | ((c: Character) => GuardianKind),
    Character[],
  ][] = native
    ? [
        // The mother's clan raises a child: her brothers before the father.
        ["mother", ok(mother) ? [mother] : []],
        ["uncle", uncles(mother)],
        ["grandparent", parentsOf(s, mother)],
        ["aunt", aunts(mother)],
        ["sibling", sibs],
        ["father", ok(father) ? [father] : []],
        ["grandparent", grand],
        ["uncle", uncles(father)],
        ["aunt", aunts(father)],
      ]
    : [
        [(c) => (c.female ? "mother" : "father"), parents],
        [(c) => (c.female ? "stepmother" : "stepfather"), steps()],
        ["sibling", sibs],
        ["grandparent", grand],
        [
          (c) => (c.female ? "aunt" : "uncle"),
          parents.flatMap((p) => siblingsOf(s, p)),
        ],
      ];
  for (const [kind, list] of order) {
    const c = best(list);
    if (c)
      return { c: c.id, kind: typeof kind === "function" ? kind(c) : kind };
  }
  // The late parent's friend, named executor.
  const friends = Object.entries(was?.ties ?? {})
    .filter(([, t]) => t === "friend" || t === "mentor")
    .map(([id]) => s.chars[Number(id)]);
  const friend = best(friends);
  if (friend) return { c: friend.id, kind: "executor" };
  // Someone of standing in the town: a magistrate, a lawyer, the minister...
  const roles = native ? ELDER_ROLES : TRUSTEE_ROLES;
  const town = (s.locals[home] ?? [])
    .map((id) => s.chars[id])
    .filter(ok)
    .filter((c) => c.role && roles[c.role]);
  const weigh = (c: Character) =>
    (roles[c.role!] ?? 0) +
    (c.religion === heir.religion ? 2 : 0) +
    (hasTrait(c, "honest") ? 2 : 0) +
    (hasTrait(c, "just") ? 1 : 0) -
    (hasTrait(c, "deceitful") ? 2 : 0) -
    (hasTrait(c, "drunkard") ? 2 : 0);
  const trustee = town.sort((a, b) => weigh(b) - weigh(a) || a.id - b.id)[0];
  if (trustee) return { c: trustee.id, kind: native ? "elders" : "trustee" };
  return { c: -1, kind: native ? "elders" : "parish" };
}

/** The guardian named for a child heir, still able to act, or a new one. */
export function guardianOf(s: GameState, life: Life): Guardian | null {
  const me = meOf(s, life);
  if (!me || life.watching || !isChildLife(s, life)) return null;
  const now = life.ward?.g ?? life.guard;
  if (now && (now.c < 0 || grown(s, s.chars[now.c], me.id))) return now;
  return pickGuardian(s, life, me);
}

const KIND_WORDS: Record<GuardianKind, string> = {
  mother: "your mother",
  father: "your father",
  stepmother: "your stepmother",
  stepfather: "your stepfather",
  sibling: "",
  grandparent: "",
  uncle: "your uncle",
  aunt: "your aunt",
  executor: "",
  trustee: "",
  elders: "",
  parish: "",
};

/** The guardian in words: "your uncle, Thomas Hale". */
export function guardianWords(s: GameState, life: Life, gd: Guardian): string {
  const c = s.chars[gd.c];
  if (!c)
    return gd.kind === "elders"
      ? "the elders of your people"
      : "the overseers of the parish";
  const name = charName(c);
  switch (gd.kind) {
    case "sibling":
      return `your elder ${c.female ? "sister" : "brother"}, ${name}`;
    case "grandparent":
      return `your ${c.female ? "grandmother" : "grandfather"}, ${name}`;
    case "executor": {
      const late = s.chars[life.line[life.line.length - 2]];
      return `${name}, your late ${late?.female ? "mother" : "father"}'s friend and executor`;
    }
    case "trustee":
      return `${name}, a trustee of standing in the town`;
    case "elders":
      return `${name}, for the elders of your people`;
    default:
      return `${KIND_WORDS[gd.kind]}, ${name}`;
  }
}

// ---------------------------------------------------------------- how able

/** A guardian's hand with an estate, −3 (careless) to 3 (careful and able). */
export function guardianSkill(s: GameState, gd: Guardian): number {
  const c = s.chars[gd.c];
  if (!c) return 0;
  let v = (stat(s, c, "ste") - 5) / 2.5;
  if (hasTrait(c, "diligent")) v += 1;
  if (hasTrait(c, "shrewd")) v += 0.5;
  if (hasTrait(c, "just")) v += 0.5;
  if (hasTrait(c, "honest")) v += 0.5;
  if (hasTrait(c, "educated")) v += 0.5;
  if (hasTrait(c, "lazy")) v -= 1;
  if (hasTrait(c, "drunkard")) v -= 1.5;
  if (hasTrait(c, "greedy")) v -= 0.5;
  if (hasTrait(c, "deceitful")) v -= 0.5;
  return Math.max(-3, Math.min(3, Math.round(v * 2) / 2));
}

/** Their hand in a word or two. */
export function skillWord(v: number): string {
  if (v >= 2) return "careful and able";
  if (v >= 0.5) return "sound with money";
  if (v > -0.5) return "middling with money";
  if (v > -2) return "careless with money";
  return "neglectful";
}

// ---------------------------------------------------------------- may you?

/** The ages a ward could be skipped to now. */
export function wardAges(s: GameState, life: Life): number[] {
  const me = meOf(s, life);
  if (!me) return [];
  const age = ageOf(s, me);
  return WARD_AGES.filter((a) => a > age);
}

export function wardCheck(s: GameState, life: Life, to: number): Check {
  if (!meOf(s, life) || life.watching) return no("You're watching.");
  if (!isChildLife(s, life)) return no("You're of age already.");
  if (life.ward) return no("Your guardian has charge of things already.");
  if (life.travel) return no("Finish the journey first.");
  if (!wardAges(s, life).includes(to)) return no("Not to that age.");
  return yes;
}

// ---------------------------------------------------------------- taking charge

function kinOf(s: GameState, heir: Character): Character[] {
  const out = new Map<number, Character>();
  const add = (c: Character | undefined) => {
    if (c && c.id !== heir.id) out.set(c.id, c);
  };
  const parents = parentsOf(s, heir);
  parents.forEach(add);
  for (const p of parents) {
    parentsOf(s, p).forEach(add);
    siblingsOf(s, p).forEach(add);
  }
  for (const sib of siblingsOf(s, heir)) {
    add(sib);
    for (const k of sib.children) add(s.chars[k]);
  }
  return [...out.values()];
}

function snapshot(s: GameState, life: Life, me: Character): WardStart {
  const skills: Partial<Record<Skill, number>> = {};
  for (const k of SKILLS) skills[k] = life.skills[k] ?? 0;
  return {
    purse: life.purse,
    renown: life.renown,
    lifestyle: life.lifestyle,
    property: (life.property ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      level: p.level,
    })),
    boats: (life.boats ?? []).map((b) => ({ id: b.id, name: b.name })),
    people: peopleOf(life).map((f) => ({ id: f.id, c: f.c })),
    skills,
    kin: kinOf(s, me)
      .filter((c) => c.alive)
      .map((c) => ({ c: c.id, spouse: c.spouse })),
    ties: { ...life.ties },
    ach: Object.keys(life.achieved ?? {}),
    betrothals: (s.intrigue?.betrothals ?? []).map((b) => b.id),
  };
}

/** The heir is left in the guardian's hands until `to`. */
export function startWard(
  g: ConquestGame,
  life: Life,
  to: number,
): string | null {
  const s = g.s;
  const check = wardCheck(s, life, to);
  if (!check.ok) return check.why;
  const me = meOf(s, life)!;
  const gd = guardianOf(s, life)!;
  touchLife(g, life);
  life.guard = gd;
  life.wardReport = null;
  life.ward = {
    g: gd,
    skill: guardianSkill(s, gd),
    from: s.day,
    to,
    until: me.born + to * DAYS_PER_YEAR,
    start: snapshot(s, life, me),
    log: [],
    choices: 0,
    managed: 0,
    schooling: 0,
  };
  journal(
    g,
    life,
    `You are left in the care of ${guardianWords(s, life, gd)}, until you are ${to}.`,
  );
  answerAll(g, life);
  return null;
}

// ---------------------------------------------------------------- the guardian's answers

const WORDS = {
  pious:
    /\b(pray|prayers?|church|god|lord|minister|priest|faith|scripture|bible|meeting|mass|baptis\w*)\b/,
  giving:
    /\b(give|help|share|gift|alms|charity|lend|feed|welcome|take (him|her|them) in)\b/,
  gain: /\b(sell|price|profit|bargain|buy|trade|coins)\b/,
  honest: /\b(truth|confess|honest|fair|own up|report|tell)\b/,
  sly: /\b(lie|deny|pretend|bribe|cheat|steal|smuggle)\b/,
  bold: /\b(fight|stand|face|challenge|duel|confront|chase)\b/,
  careful:
    /\b(avoid|stay|keep away|leave it|let it go|ignore|decline|wait|politely|quietly|nothing|no thank)\b/,
  harsh: /\b(refuse|turn \w+ away|send \w+ away|whip|punish)\b/,
};

/** What a choice seems to cost, from the coins in its words ("Pay the fine (5)"). */
function costIn(label: string): number {
  const m = /\((\d+(?:\.\d+)?)(?: coins?)?\)/.exec(label);
  return m ? Number(m[1]) : 0;
}

/** The choice a guardian makes, by their nature: their faith, their purse, their nerve. */
export function guardianPick(
  g: ConquestGame,
  life: Life,
  ev: LifeEventPending,
): number {
  const s = g.s;
  const { quiet, options } = eventOptions(g, life, ev);
  if (!options.length) return quiet;
  // Another player's proposal waits for the heir to answer it themselves: no.
  if (ev.key.startsWith("p2p-")) return quiet;
  const gc = s.chars[life.ward?.g.c ?? -1];
  const t = (x: Parameters<typeof hasTrait>[1]) => hasTrait(gc, x);
  // Nerve: the brave and the ambitious will chance it; the careful won't.
  const nerve =
    (t("brave") ? 1 : 0) +
    (t("ambitious") ? 0.5 : 0) -
    (t("craven") ? 1 : 0) -
    (t("content") ? 0.5 : 0);
  const pious = t("zealous") || gc?.role === "preacher" || gc?.role === "elder";
  const dice = worldRng(s, 0x27fa000 + ev.id);
  let best = quiet;
  let top = -Infinity;
  for (const o of options) {
    const words = `${o.label} ${o.tip}`.toLowerCase();
    // Left to themselves, most people take the usual course.
    let v = o.i === quiet ? 1.2 : 0;
    // A child's guardian is wary of a long chance.
    if (o.odds === null) v += 0.3 - 0.2 * nerve;
    else v += (o.odds - 0.6) * (2.5 - nerve);
    if (pious && WORDS.pious.test(words)) v += 0.8;
    if (t("generous") && WORDS.giving.test(words)) v += 0.8;
    if (t("greedy")) {
      if (WORDS.gain.test(words)) v += 0.8;
      if (WORDS.giving.test(words)) v -= 0.5;
    }
    if (t("honest") || t("just")) {
      if (WORDS.honest.test(words)) v += 0.6;
      if (WORDS.sly.test(words)) v -= 1;
    } else if (t("deceitful") && WORDS.sly.test(words)) v += 0.5;
    if (WORDS.bold.test(words)) v += t("brave") ? 0.4 : t("craven") ? -1 : -0.5;
    if (WORDS.careful.test(words)) v += t("craven") || t("content") ? 0.6 : 0.2;
    if (t("cruel") && WORDS.harsh.test(words)) v += 0.5;
    // Never much of the child's money on a whim.
    const cost = costIn(o.label);
    if (cost > 0)
      v -=
        cost > Math.max(0, life.purse) * 0.25
          ? 1.5
          : cost / Math.max(1, life.purse);
    v += dice.next() * 0.1;
    if (v > top) {
      top = v;
      best = o.i;
    }
  }
  return best;
}

/** The guardian answers whatever is waiting. */
function answerAll(g: ConquestGame, life: Life): void {
  // Answering one can bring another (a chain of letters): a few rounds at most.
  for (let round = 0; round < 6 && life.ward && life.events.length; round++)
    for (const ev of [...life.events]) {
      if (!life.ward || life.c < 0) return;
      if (!life.events.some((e) => e.id === ev.id)) continue;
      const choice = guardianPick(g, life, ev);
      const label =
        eventOptions(g, life, ev).options.find((o) => o.i === choice)?.label ??
        ev.choices[choice]?.label ??
        "";
      const mark = life.journal[life.journal.length - 1];
      answerFor(g, life, ev.id, choice);
      const ward = life.ward;
      if (!ward) return;
      // How a check went, from the line it leaves in the journal.
      const said = life.journal
        .slice(life.journal.indexOf(mark!) + 1)
        .map((j) => j.text)
        .find((t) => t.startsWith(`${ev.title}: it `));
      ward.log.push({
        day: g.s.day,
        title: ev.title,
        choice: label,
        ok: said ? said.includes("went your way") : null,
      });
      if (ward.log.length > LOG_MAX)
        ward.log.splice(0, ward.log.length - LOG_MAX);
      ward.choices++;
    }
}

// ---------------------------------------------------------------- the days and the months

function wardDaily(g: ConquestGame): void {
  const s = g.s;
  for (const life of s.lives) {
    const ward = life.ward;
    if (!ward) continue;
    const me = meOf(s, life);
    // The line ended, or passed on, while the years went by.
    if (!me || life.watching || me.id !== life.line[life.line.length - 1]) {
      endWard(g, life, true);
      continue;
    }
    if (ageOf(s, me) >= ADULT_AGE || !isChildLife(s, life)) {
      endWard(g, life, false);
      continue;
    }
    // A guardian who died or went away: the next takes over.
    const gc = s.chars[ward.g.c];
    if (ward.g.c >= 0 && !grown(s, gc, me.id)) {
      touchLife(g, life);
      const past = (ward.past ??= []);
      past.push({
        c: ward.g.c,
        kind: ward.g.kind,
        until: s.day,
        why: !gc?.alive ? "died" : gc.abroad ? "went abroad" : "gave it up",
      });
      const not = new Set(past.map((x) => x.c));
      const next = pickGuardian(s, life, me, undefined, not);
      ward.g = next;
      ward.skill = guardianSkill(s, next);
      life.guard = next;
      journal(
        g,
        life,
        `${charName(gc)} ${!gc?.alive ? "has died" : "has gone"}: you are in the care of ${guardianWords(s, life, next)} now.`,
        "bad",
      );
    }
    answerAll(g, life);
    if (s.day >= ward.until) endWard(g, life, false);
  }
}

hooks.dayEnd.push(wardDaily);

function wardMonthly(g: ConquestGame, life: Life): void {
  const ward = life.ward;
  const s = g.s;
  const me = meOf(s, life);
  if (!ward || !me) return;
  touchLife(g, life);
  const dice = worldRng(s, 0x27fb000 + life.c);
  // Their hand with the estate: a little made or lost, never ruin.
  const base = Math.max(0, life.purse);
  let delta =
    base * (ward.skill * MANAGE_RATE + (dice.next() * 2 - 1) * MANAGE_LUCK);
  delta = Math.max(-MANAGE_CAP, Math.min(MANAGE_CAP, delta));
  const floor = -MANAGE_FLOOR * Math.max(0, ward.start.purse);
  if (ward.managed + delta < floor) delta = Math.min(0, floor - ward.managed);
  delta = Math.round(delta * 100) / 100;
  if (delta !== 0) {
    withFlow(g, GUARDIAN_FLOW, () => earn(g, life, delta));
    ward.managed = Math.round((ward.managed + delta) * 100) / 100;
  }
  // Lessons: the minister's (or the elders'), and what the guardian knows.
  const native = lifeIsNative(s, life);
  const [first, second]: Skill[] = native
    ? ["woodcraft", "persuasion"]
    : ["letters", "faith"];
  const hand = Math.max(-2, Math.min(2, ward.skill));
  const paid = !native && life.purse >= LESSON_FEE * 12;
  if (paid) {
    withFlow(g, LESSON_FLOW, () => earn(g, life, -LESSON_FEE));
    ward.schooling = Math.round((ward.schooling + LESSON_FEE) * 100) / 100;
  }
  if (ageOf(s, me) >= 6) {
    gainXp(
      g,
      life,
      first,
      Math.max(
        3,
        LESSONS.first + LESSONS.perSkill * hand - (paid || native ? 0 : 4),
      ),
    );
    gainXp(g, life, second, LESSONS.second);
    const gc = s.chars[ward.g.c];
    if (gc) {
      const own = [...SKILLS].sort(
        (a, b) => npcSkill(s, gc, b) - npcSkill(s, gc, a),
      )[0];
      if (npcSkill(s, gc, own) >= 3) gainXp(g, life, own, LESSONS.own);
    }
  }
  prudence(g, life);
}

hooks.lifeMonthly.push(wardMonthly);

/**
 * A sensible guardian doesn't let wages the estate can't bear eat it before
 * the heir is grown: if the month's forecast would run the purse dry, they
 * let the dearest of the heir's people go, one a month.
 */
function prudence(g: ConquestGame, life: Life): void {
  const s = g.s;
  const ward = life.ward!;
  const me = meOf(s, life)!;
  const people = peopleOf(life).filter((f) => f.wage > 0 && !f.task);
  if (!people.length) return;
  const total = monthlyBudget(s, g.w, life).total;
  if (total >= 0) return;
  const months = Math.max(1, (me.born + ward.to * DAYS_PER_YEAR - s.day) / 30);
  if (life.purse + total * months > 0.25 * Math.max(0, life.purse)) return;
  const f = [...people].sort((a, b) => b.wage - a.wage)[0];
  const c = s.chars[f.c];
  if (dismiss(g, life, f.id) === null)
    (ward.undo ??= []).push(
      `${charName(s.chars[ward.g.c]) === "nobody" ? "The guardians" : charName(s.chars[ward.g.c])} let ${charName(c)} go in ${dateOf(s.day).year}: the estate couldn't bear the wages.`,
    );
}

// ---------------------------------------------------------------- the end of it

/** The years in the guardian's care are over: the account, and the heir's own hands. */
export function endWard(g: ConquestGame, life: Life, early: boolean): void {
  const s = g.s;
  const ward = life.ward;
  if (!ward) return;
  touchLife(g, life);
  const report = accountOf(g, life, ward, early);
  life.ward = null;
  life.wardReport = report;
  const me = meOf(s, life);
  const living =
    !!me && !life.watching && me.id === life.line[life.line.length - 1];
  // Raised with care, they're fond of each other.
  const gc = s.chars[ward.g.c];
  const years = (s.day - ward.from) / DAYS_PER_YEAR;
  if (living && gc?.alive && years >= 1) {
    if (ward.skill >= 0 && !hasTrait(gc, "cruel")) {
      if (!life.ties[gc.id]) setTie(g, life, gc.id, "friend");
      remembers(g, life, g.char(gc.id), "Brought them up", 15, 10);
    } else remembers(g, life, g.char(gc.id), "Brought them up", 5, 5);
  }
  if (!living) return;
  const age = ageOf(s, me!);
  const text = early
    ? `You take your affairs into your own hands at ${age}. ${report.guardian}`
    : age >= ADULT_AGE
      ? `You are ${age} and of age: your affairs are your own now. ${report.guardian}`
      : `You are ${age}: the years in your guardian's care stop here, as you wished. ${report.guardian}`;
  journal(g, life, text, "good");
  wake(
    g,
    life,
    early
      ? "You've taken charge of your affairs."
      : `You are ${age}: the account of the years is on Yourself.`,
  );
}

/** The guardians who are family (and live with the heir). */
const KIN_KINDS = new Set<GuardianKind>([
  "mother",
  "father",
  "stepmother",
  "stepfather",
  "sibling",
  "grandparent",
  "uncle",
  "aunt",
]);

function years(a: number, b: number): string {
  const n = Math.max(0, Math.round((b - a) / DAYS_PER_YEAR));
  return n === 1 ? "a year" : `${n} years`;
}

function coins(v: number): string {
  const r = Math.round(v * 10) / 10;
  return `${r} coin${r === 1 ? "" : "s"}`;
}

function kinName(s: GameState, me: Character, c: Character): string {
  const f = c.female;
  const isParent = (p: Character | undefined, k: Character | undefined) =>
    !!p && !!k && (k.father === p.id || k.mother === p.id);
  let w = "";
  if (isParent(c, me)) w = f ? "your mother" : "your father";
  else if (siblingsOf(s, me).some((x) => x.id === c.id))
    w = f ? "your sister" : "your brother";
  else if (parentsOf(s, me).some((p) => isParent(c, p)))
    w = f ? "your grandmother" : "your grandfather";
  else if (
    parentsOf(s, me).some((p) => siblingsOf(s, p).some((x) => x.id === c.id))
  )
    w = f ? "your aunt" : "your uncle";
  else if (siblingsOf(s, me).some((x) => isParent(x, c)))
    w = f ? "your niece" : "your nephew";
  return w ? `${w} ${charName(c)}` : charName(c);
}

function cap(t: string): string {
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

function accountOf(
  g: ConquestGame,
  life: Life,
  ward: WardState,
  early: boolean,
): WardReport {
  const s = g.s;
  const me = meOf(s, life);
  const st = ward.start;
  const who = guardianWords(s, life, ward.g);
  const all = [...(ward.past ?? []), { c: ward.g.c, kind: ward.g.kind }];
  const sections: WardReport["sections"] = [];
  const add = (key: string, title: string, lines: string[]) => {
    if (lines.length) sections.push({ key, title, lines });
  };
  const age = me ? ageOf(s, me) : 0;
  const span = years(ward.from, s.day);
  const guardian =
    all.length > 1
      ? `${span} in the care of ${all
          .map((x) => guardianWords(s, life, x as Guardian))
          .join(", then ")}.`
      : `${cap(span)} in the care of ${who}, ${skillWord(ward.skill)}.`;
  // Money and property.
  const money: string[] = [
    `Your purse: ${coins(st.purse)} in ${dateOf(ward.from).year}, ${coins(life.purse)} now.`,
  ];
  if (Math.abs(ward.managed) >= 0.5)
    money.push(
      ward.managed > 0
        ? `Their management made ${coins(ward.managed)} over the years.`
        : `Their management lost ${coins(-ward.managed)} over the years.`,
    );
  else money.push("Their management neither made nor lost much.");
  if (ward.schooling >= 0.5)
    money.push(`Your lessons cost ${coins(ward.schooling)}.`);
  const nowProps = life.property ?? [];
  const kept = nowProps.filter((p) => st.property.some((x) => x.id === p.id));
  const gone = st.property.filter((x) => !nowProps.some((p) => p.id === x.id));
  const fresh = nowProps.filter((p) => !st.property.some((x) => x.id === p.id));
  if (kept.length)
    money.push(
      `Still yours: ${kept.map((p) => p.name.toLowerCase()).join(", ")}.`,
    );
  if (fresh.length)
    money.push(`New: ${fresh.map((p) => p.name.toLowerCase()).join(", ")}.`);
  if (gone.length)
    money.push(`Gone: ${gone.map((p) => p.name.toLowerCase()).join(", ")}.`);
  const boatsGone = st.boats.filter(
    (b) => !(life.boats ?? []).some((x) => x.id === b.id),
  );
  if ((life.boats ?? []).length)
    money.push(
      `Your boats: ${(life.boats ?? []).map((b) => b.name).join(", ")}.`,
    );
  if (life.cooldowns.estateKind !== undefined) {
    const kind = Object.keys(JOBS)[
      life.cooldowns.estateKind
    ] as keyof typeof JOBS;
    money.push(
      age >= ADULT_AGE
        ? `The family's ${JOBS[kind].name.toLowerCase()} comes to you at the month's turn.`
        : `The family's ${JOBS[kind].name.toLowerCase()} is held in trust until you are ${ADULT_AGE}.`,
    );
  }
  add("money", "Money and property", money);
  // The household.
  if (me) {
    const home = s.provinces[life.home] ? g.map.provinces[life.home].name : "";
    const house = nowProps.find(
      (p) => p.kind === "house" && p.prov === life.home,
    );
    const lines = [
      house
        ? `At home in ${home}: ${house.name.toLowerCase()}${house.leased ? " (rented)" : ""}${(house.servants ?? []).length ? `, with ${(house.servants ?? []).length} servant${(house.servants ?? []).length === 1 ? "" : "s"}` : ""}.`
        : `At home in ${home}, in lodgings.`,
    ];
    const athome = kinOf(s, me).filter(
      (c) =>
        c.alive &&
        !c.abroad &&
        c.home === life.home &&
        (parentsOf(s, me).includes(c) ||
          (siblingsOf(s, me).includes(c) && c.spouse < 0 && ageOf(s, c) < 21)),
    );
    // A guardian of the family lives with you; a trustee only keeps an eye.
    const gc = s.chars[ward.g.c];
    if (
      gc?.alive &&
      gc.home === life.home &&
      KIN_KINDS.has(ward.g.kind) &&
      !athome.includes(gc)
    )
      athome.unshift(gc);
    if (athome.length)
      lines.push(
        `Living with you: ${athome.map((c) => `${kinName(s, me, c)} (${ageOf(s, c)})`).join(", ")}.`,
      );
    const people = peopleOf(life);
    if (people.length)
      lines.push(`In your service: ${people.length} of your people.`);
    add("household", "The household", lines);
  }
  // The family: deaths, marriages, births.
  if (me) {
    const lines: string[] = [];
    for (const k of st.kin) {
      const c = s.chars[k.c];
      if (!c) continue;
      if (!c.alive)
        lines.push(
          `${cap(kinName(s, me, c))} died${c.died ? ` in ${dateOf(c.died.day).year} (${c.died.cause})` : ""}.`,
        );
      else if (c.spouse >= 0 && c.spouse !== k.spouse)
        lines.push(
          `${cap(kinName(s, me, c))} married ${charName(s.chars[c.spouse])}.`,
        );
    }
    for (const c of kinOf(s, me))
      if (c.born >= ward.from && !st.kin.some((k) => k.c === c.id))
        lines.push(
          `${cap(kinName(s, me, c))} was born in ${dateOf(c.born).year}.`,
        );
    add(
      "family",
      "The family",
      lines.length ? lines : ["No births, deaths or marriages in the family."],
    );
  }
  // What the guardian decided.
  if (ward.choices) {
    const told = ward.log.slice(-TELL_MAX);
    const lines = told.map(
      (x) =>
        `${dateOf(x.day).year}: ${x.title}. ${cap(x.choice)}${x.ok === null ? "" : x.ok ? " (it went well)" : " (it went badly)"}.`,
    );
    if (ward.choices > told.length)
      lines.unshift(`${ward.choices} matters in all; the last ${told.length}:`);
    add("choices", "What your guardian decided", lines);
  }
  // Friends and feelings.
  if (me) {
    const lines: string[] = [];
    const gc = s.chars[ward.g.c];
    if (gc?.alive) {
      const v = opinionOf(s, gc, life).total;
      lines.push(
        `${cap(charName(gc))} ${v >= 40 ? "is very fond of you" : v >= 15 ? "thinks well of you" : v > -15 ? "is cool towards you" : "thinks poorly of you"}.`,
      );
    }
    const gained = Object.entries(life.ties).filter(
      ([id, t]) => st.ties[Number(id)] !== t,
    );
    for (const [id, t] of gained)
      lines.push(
        `${cap(charName(s.chars[Number(id)]))}: ${t === "friend" ? "a friend" : t === "mentor" ? "a mentor" : t === "rival" || t === "nemesis" ? "no friend of yours" : t}.`,
      );
    for (const id of Object.keys(st.ties))
      if (!life.ties[Number(id)] && s.chars[Number(id)]?.alive)
        lines.push(`${cap(charName(s.chars[Number(id)]))} is no longer close.`);
    add("ties", "Friends and feelings", lines);
  }
  // What was learned.
  {
    const lines: string[] = [];
    const grew = SKILLS.filter(
      (k) => (life.skills[k] ?? 0) > (st.skills[k] ?? 0),
    ).map(
      (k) =>
        `${SKILL_NAMES[k].toLowerCase()} ${st.skills[k] ?? 0} to ${life.skills[k]}`,
    );
    if (grew.length) lines.push(`${cap(grew.join(", "))}.`);
    // Earned while the years went by (not what the line had already earned, told the first day).
    const ach = Object.entries(life.achieved ?? {})
      .filter(([k, day]) => !st.ach.includes(k) && day > ward.from)
      .map(([k]) => k);
    if (ach.length)
      lines.push(
        `Achievements: ${ach.map((k) => ACHIEVEMENT_BY_KEY.get(k)?.name ?? k).join(", ")}.`,
      );
    add("learned", "What you learned", lines);
  }
  // What the heir may want to undo.
  {
    const lines = [...(ward.undo ?? [])];
    for (const p of gone) lines.push(`${cap(p.name)} is no longer yours.`);
    for (const b of boatsGone) lines.push(`The ${b.name} is no longer yours.`);
    if (life.lifestyle !== st.lifestyle)
      lines.push(`How you live changed (Estate › Purse to change it back).`);
    const kinIds = new Set([
      ...(me ? kinOf(s, me) : []).map((c) => c.id),
      life.c,
    ]);
    for (const b of s.intrigue?.betrothals ?? []) {
      if (st.betrothals.includes(b.id)) continue;
      if (b.status !== "promised" && b.status !== "planned") continue;
      if (!kinIds.has(b.a) && !kinIds.has(b.b)) continue;
      lines.push(
        `${charName(s.chars[b.a])} and ${charName(s.chars[b.b])} are promised to marry.`,
      );
    }
    // Bonds taken out in the heir's name while the years went by.
    for (const l of owing(s, life))
      if (l.made > ward.from)
        lines.push(
          `A bond of ${coins(l.sum)} owed to ${charName(s.chars[l.lender])} (${coins(l.owed)} still to pay).`,
        );
    add("undo", "You may want to undo", lines);
  }
  return {
    from: ward.from,
    until: s.day,
    age,
    early: early && age < ward.to,
    guardian,
    sections,
  };
}

// ---------------------------------------------------------------- named at the succession

hooks.heir.push((g, life, heir, was) => {
  const s = g.s;
  // The ward died while the years went by, and the line passed on (to a
  // brother or sister, say): the years go on for the new heir if they're
  // young enough, and the account at the end tells of it.
  const ward = life.ward;
  if (ward) {
    touchLife(g, life);
    const dead = s.chars[was?.c ?? -1];
    if (dead && !ward.start.kin.some((k) => k.c === dead.id))
      ward.start.kin.push({ c: dead.id, spouse: dead.spouse });
    if (ageOf(s, heir) < ward.to) {
      const skills: Partial<Record<Skill, number>> = {};
      for (const k of SKILLS) skills[k] = life.skills[k] ?? 0;
      ward.start.skills = skills;
      ward.until = heir.born + ward.to * DAYS_PER_YEAR;
      const gd = pickGuardian(s, life, heir, was);
      if (gd.c !== ward.g.c || gd.kind !== ward.g.kind) {
        (ward.past ??= []).push({
          c: ward.g.c,
          kind: ward.g.kind,
          until: s.day,
          why: "the heir died",
        });
        ward.g = gd;
        ward.skill = guardianSkill(s, gd);
      }
      life.guard = ward.g;
      journal(
        g,
        life,
        `${charName(dead)} is dead, and the line is yours. The years in the care of ${guardianWords(s, life, ward.g)} go on until you are ${ward.to}.`,
      );
      return;
    }
    // Of age already: the years in a guardian's care are over.
    endWard(g, life, false);
  }
  if (ageOf(s, heir) >= ADULT_AGE) {
    if (life.guard) touchLife(g, life).guard = null;
    return;
  }
  const gd = pickGuardian(s, life, heir, was);
  touchLife(g, life).guard = gd;
  life.wardReport = null;
  journal(
    g,
    life,
    `Until you come of age, ${guardianWords(s, life, gd)} has the care of you and the estate. You can leave things in their hands and skip the years (Yourself).`,
  );
});

// ---------------------------------------------------------------- the commands

// While the guardian has charge, the heir does nothing but take it back.
hooks.gate.push((g, life, c) =>
  life.ward && c.k !== "ward" && c.k !== "tut"
    ? "Your guardian has charge of things: take charge yourself first (Yourself)."
    : null,
);

export function wardCommand(
  g: ConquestGame,
  life: Life,
  c: WardCommand,
): string | null {
  switch (c.act) {
    case "start":
      return startWard(g, life, Number(c.to));
    case "stop":
      if (!life.ward) return "Nobody else has charge of your affairs.";
      endWard(g, life, true);
      return null;
    case "seen":
      if (!life.wardReport) return "There's no account to put away.";
      touchLife(g, life).wardReport!.seen = true;
      return null;
    default:
      return "Unknown command.";
  }
}

hooks.command.push((g, life, c) =>
  c.k === "ward" ? wardCommand(g, life, c as WardCommand) : undefined,
);
