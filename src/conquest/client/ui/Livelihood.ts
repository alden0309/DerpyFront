// LIFE (r11): the panels for work that runs itself, the trades and how to
// get into them, the law and the underworld, your people, your company,
// your boats and contracts. The Here page shows what each place offers
// (people for hire at the tavern, the boatyard at the docks, contracts,
// the den's business, the watch-house); Affairs keeps the ledger of them.

import { html, nothing, svg, TemplateResult } from "lit";
import {
  boatPrice,
  boatRoute,
  BOATS,
  boatsOf,
  boatyard,
  buyCheck,
  CREW_BOUNTY, // LEDGER (r15)
  CREW_WAGE,
  repairCost,
  sailCheck,
  sellPrice,
  USE_NAMES,
  USE_TEXT,
  usedBoats,
} from "../../engine/Boats";
import { formatDate } from "../../engine/Calendar";
import {
  CONTRACT_NAMES,
  MAX_CONTRACTS,
  offeredHere,
  takeCheck,
} from "../../engine/Contracts";
import {
  arrestCheck,
  CRIME_ACTS,
  crimeActCheck,
  crimeActOdds,
} from "../../engine/Crime";
import {
  heatOf,
  isLawman,
  knowsDen,
  lawAt,
  notorietyOf,
  watchStrength,
} from "../../engine/CrimeQueries";
import {
  bonusCost, // LEDGER (r15)
  candidatesAt,
  COMPANY_BOUNTY,
  COMPANY_PAY,
  FOLLOWER_KINDS,
  followerCap,
  followerCost,
  followerDoing,
  followerSkill,
  followerTitle,
  hireCheck,
  peopleOf,
  promoteCheck,
  raiseCheck,
  recruitCheck,
  SIGNING, // LEDGER (r15)
  strengthOf,
  tradeTarget, // COFFERS (cq-trade)
} from "../../engine/Followers";
import { JOB_GROUPS, type JobGroup } from "../../engine/JobsData";
import { isChildLife, lifeOfChar } from "../../engine/LifeQueries";
import { JOBS, SKILL_NAMES } from "../../engine/LifeRules";
import { boatChoices, clerkOdds, tradeOdds } from "../../engine/Odds"; // LEDGER (r15)
import { charName } from "../../engine/Queries";
import {
  EFFORT_ORDER,
  effortOf,
  EFFORTS,
  jobGate,
  takeUpCheck,
  takeUpLabel,
  takeUpsAt,
  tradesFor,
} from "../../engine/Trades";
import { tutStep } from "../../engine/TutorialCore"; // CQTUT (r26)
import type {
  Boat, // LEDGER (r15)
  BoatKind, // LEDGER (r15)
  BoatUse,
  Character,
  FollowerTask, // COFFERS (cq-trade)
  JobKind,
  Life,
  PlaceKind,
} from "../../engine/Types";
import { play } from "../Sound";
import {
  action,
  bar,
  charLink,
  GameUi,
  odds,
  provLink,
  section,
} from "./Context";
import { postRow } from "./LifeR21"; // LIFE (r21)
import { noticeBoard } from "./Notices"; // HIRING (cq-trade)
import { boatUses, oddsLine, oddsPanel } from "./Odds"; // LEDGER (r15)
import { price, priceWords } from "./Price"; // LEDGER (r15)
import { menWithHer, moorWords, shipParts } from "./ShipsUi"; // SHIPS (r21)
import { term } from "./Terms";

/** Run a command that tells a story, then show the scene of it. */
async function scene(
  ui: GameUi,
  c: Parameters<GameUi["cmd"]>[0],
): Promise<void> {
  if (await ui.cmd(c)) ui.modal({ k: "outcome" });
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

// ---------------------------------------------------------------- work runs itself

/** How hard you go at your work: four ways, one line on what each means. */
export function effortPicker(ui: GameUi): TemplateResult {
  const life = ui.life!;
  const now = effortOf(life);
  const e = EFFORTS[now];
  return html`<div
      class="cq-lv-effort"
      role="radiogroup"
      aria-label="How hard you work"
    >
      ${EFFORT_ORDER.map(
        (k) =>
          html`<button
            role="radio"
            aria-checked=${k === now}
            class=${k === now ? "on" : ""}
            title=${EFFORTS[k].text}
            @click=${() =>
              // CQTUT (r26): the first life's "how hard": keeping the one
              // you have is a choice too.
              (k !== now || tutStep(life) === "work") &&
              void ui.cmd({ k: "effort", v: k })}
          >
            ${EFFORTS[k].name}
          </button>`,
      )}
    </div>
    <p class="cq-lv-effort-text small">
      ${e.text}
      <span class="cq-lv-effort-facts"
        >pay ×${e.day} · skill
        ×${e.xp}${e.stress
          ? ` · stress ${e.stress > 0 ? "+" : "−"}${Math.round(Math.abs(e.stress) * 24)}/month`
          : ""}${e.health ? " · health suffers" : ""}</span
      >
    </p>`;
}

/** The lines under your work: it runs itself; how the law sees a crooked trade. */
export function workNotes(ui: GameUi): TemplateResult {
  const s = ui.s;
  const life = ui.life!;
  const job = life.job;
  if (!job) return html``;
  const def = JOBS[job.kind];
  const nation = lawAt(s, life.prov);
  return html`${effortPicker(ui)}
    <p class="cq-muted small cq-lv-runs">
      Your days at your post are worked for you (Sundays off): no need to keep
      this page open. Every month or two a matter at work comes to you as a
      letter: your trade has several, and none comes twice in a year.
    </p>
    ${def.crime
      ? html`<p class="small cq-lv-crimeline">
          <span
            >${term("notoriety")} <b>${Math.floor(notorietyOf(life))}</b></span
          >
          <span
            >${term("heat", "The law here")}:
            ${heatBadge(heatOf(life, nation))}${watchLine(ui, life.prov)}</span
          >
        </p>`
      : nothing}
    ${def.law
      ? html`<p class="small cq-lv-crimeline">
          <span>Rogues taken up <b>${life.crime?.arrests ?? 0}</b></span>
          <span>Bribes taken <b>${life.crime?.bribes ?? 0}</b></span>
        </p>`
      : nothing}`;
}

function watchLine(ui: GameUi, p: number): TemplateResult {
  const w = watchStrength(ui.s, ui.w, p);
  return html` · the watch is
    <b title=${w.parts.map((x) => `${x.label}: ${x.value}`).join("\n")}
      >${w.total >= 45 ? "sharp" : w.total >= 25 ? "awake" : "sleepy"}</b
    >`;
}

export function heatBadge(heat: number): TemplateResult {
  const cls = heat >= 45 ? "hot" : heat >= 20 ? "warm" : "cool";
  const word =
    heat >= 45
      ? "wanted"
      : heat >= 20
        ? "looking for you"
        : heat >= 2
          ? "faintly curious"
          : "nothing on you";
  return html`<span
    class="cq-lv-heat ${cls}"
    title="Heat ${Math.round(heat)} of 100"
    >${word}</span
  >`;
}

/** Trades you can set up in here on your own (shown in "Work to be had"). */
export function takeUpRows(
  ui: GameUi,
  p: number,
  area: PlaceKind,
): TemplateResult[] {
  const s = ui.s;
  const life = ui.life!;
  if (isChildLife(s, life)) return [];
  return takeUpsAt(s, ui.w, life, area).map((k) => {
    const check = takeUpCheck(s, ui.w, life, k, area);
    const def = JOBS[k];
    return html`<li>
      <span class="cq-lv-mono" aria-hidden="true"
        >${def.crime ? "☠" : def.law ? "⚖" : "✦"}</span
      >
      <span class="cq-folk-text">
        <b>${def.ranks[0].title}, on your own account</b>
        <span class="cq-muted small"
          >${def.ranks[0].wage} a month at first, up to
          ${def.ranks[def.ranks.length - 1].title.toLowerCase()}${def.crime
            ? "; draws the law's heat"
            : ""}</span
        >
      </span>
      ${life.job?.kind === k
        ? html`<span class="cq-chip good">yours</span>`
        : html`<button
            class="cq-btn small cq-ask ${check.ok ? "primary" : ""}"
            ?disabled=${!check.ok}
            title=${check.ok ? def.text : check.why}
            @click=${() => scene(ui, { k: "takeup", job: k, place: area })}
          >
            ${takeUpLabel(k)}
          </button>`}
      ${!check.ok && !(life.job && /already/.test(check.why))
        ? html`<span class="cq-why cq-lv-why">${check.why}</span>`
        : nothing}
    </li>`;
  });
}

// ---------------------------------------------------------------- every trade

let tradeGroup: JobGroup | "all" = "all";

/** Every trade your people follow, how to get into it, and what it's good for. */
export function tradesPage(ui: GameUi, head = true): TemplateResult {
  const s = ui.s;
  const life = ui.life;
  if (!life || !ui.me) return html`<p class="cq-empty">You're watching.</p>`;
  const all = tradesFor(s, ui.w, life);
  const groups = JOB_GROUPS.filter((g) => all.some((t) => t.group === g.id));
  const list =
    tradeGroup === "all" ? all : all.filter((t) => t.group === tradeGroup);
  return html`${head
      ? html`<header class="cq-panel-head">
          <h2 class="cq-h1">Every trade</h2>
        </header>`
      : nothing}
    <p class="cq-muted small">
      Where each line of work is done, who takes people on (or whether you can
      set up on your own), the ladder, what it asks and what it's good for. Go
      to the place in a town that has it and ask, or take it up yourself.
    </p>
    <nav class="cq-lv-chips" aria-label="Kinds of work">
      ${[{ id: "all" as const, name: "All" }, ...groups].map(
        (g) =>
          html`<button
            class=${tradeGroup === g.id ? "on" : ""}
            aria-pressed=${tradeGroup === g.id}
            @click=${() => {
              tradeGroup = g.id;
              ui.redraw();
            }}
          >
            ${g.name}
          </button>`,
      )}
    </nav>
    <ul class="cq-lv-trades">
      ${list.map((t) => {
        const def = JOBS[t.kind];
        const yours = life.job?.kind === t.kind;
        return html`<li class="${t.open ? "" : "shut"} ${yours ? "yours" : ""}">
          <div class="cq-lv-trade-head">
            <b>${def.name}</b>
            ${yours
              ? html`<span class="cq-chip good">your trade</span>`
              : nothing}
            ${def.crime
              ? html`<span class="cq-chip bad">crooked</span>`
              : nothing}
            ${def.law ? html`<span class="cq-chip">the law</span>` : nothing}
          </div>
          <p class="small">${def.good ?? def.text}</p>
          <ol class="cq-lv-rungs" aria-label="The ladder">
            ${def.ranks.map(
              (r, i) =>
                html`<li
                  class=${yours && life.job!.rank === i
                    ? "now"
                    : yours && life.job!.rank > i
                      ? "past"
                      : ""}
                  title=${`${r.wage} a month${r.months ? `, after ${r.months} months` : ""}${r.skill ? `, ${SKILL_NAMES[def.main].toLowerCase()} ${r.skill}` : ""}${r.notoriety ? `, notoriety ${r.notoriety}` : ""}${r.buy ? `, or buy it: ${r.buy.cost}` : ""}${r.commission ? ", by commission" : ""}`}
                >
                  ${r.title} <span class="cq-muted">${r.wage}</span>
                </li>`,
            )}
          </ol>
          <p class="small cq-muted">
            At ${t.where}.
            ${t.hiredBy.length
              ? html`Taken on by the ${t.hiredBy.join(" or the ")}.`
              : nothing}
            ${t.selfStart ? html`<b>Or set up on your own.</b>` : nothing}
            Skills: ${SKILL_NAMES[def.main].toLowerCase()} and
            ${SKILL_NAMES[def.second].toLowerCase()}.
          </p>
          ${t.blocked
            ? html`<p class="small cq-lv-blocked">${t.blocked}</p>`
            : nothing}
        </li>`;
      })}
    </ul>`;
}

/** A link to the list of every trade (Work › Find work). */
export function tradesLink(ui: GameUi): TemplateResult {
  return html`<button
    class="cq-link cq-lv-tradeslink"
    @click=${() => ui.open({ k: "tab", tab: "work", sub: "find" })}
  >
    Every trade, and how to get into it ›
  </button>`;
}

// ---------------------------------------------------------------- what a place offers

/**
 * Something a place offers beyond its everyday acts (r11 wave 2): the law or
 * the underworld, people for hire, contracts, the boatyard. The Here page
 * folds each under a header that says how many; the Work, People and Estate
 * pages list them for every place in town.
 */
export interface PlacePart {
  key: string;
  title: string;
  count: number;
  /** A short note beside the title (your strength, how many you keep). */
  note?: string;
  body: TemplateResult;
  /** Open by default (the den's business at the den). */
  open?: boolean;
}

/** Do something at a place in this town: step into it first if you're elsewhere. */
export async function atPlace(
  ui: GameUi,
  area: PlaceKind,
  c: Parameters<GameUi["cmd"]>[0],
): Promise<void> {
  const life = ui.life;
  if (life && life.area !== area && !(await ui.cmd({ k: "enter", area })))
    return;
  await scene(ui, c);
}

/** Everything round 11 adds to a place, each part under its own heading. */
export function placeBlocks(
  ui: GameUi,
  p: number,
  area: PlaceKind,
): TemplateResult {
  const life = ui.life!;
  if (life.travel) return html``;
  const parts = [
    crimePart(ui, p, area),
    hirePart(ui, p, area),
    contractsPart(ui, p, area),
    boatyardPart(ui, p, area),
  ].filter((x): x is PlacePart => !!x);
  return html`${parts.map(
    (x) =>
      html`<h4 class="cq-area-h">
          ${x.title}
          ${x.note
            ? html`<span class="cq-muted small">${x.note}</span>`
            : nothing}
        </h4>
        ${x.body}`,
  )}`;
}

export function crimePart(
  ui: GameUi,
  p: number,
  area: PlaceKind,
): PlacePart | null {
  const s = ui.s;
  const life = ui.life!;
  const acts = CRIME_ACTS.filter((a) => a.places.includes(area));
  const shown = acts
    .map((a) => ({ a, check: crimeActCheck(s, ui.w, life, area, a.key) }))
    .filter(
      ({ a, check }) =>
        check.ok ||
        !/^(Only for|You're not in|Not from a cell|Not your people)/.test(
          check.why,
        ) ||
        (a.jailed && life.crime?.jail),
    );
  const wanted =
    area === "gaol" && isLawman(life)
      ? s.lives.filter(
          (l) =>
            l !== life &&
            l.c >= 0 &&
            !l.watching &&
            arrestCheck(s, life, l.c).ok,
        )
      : [];
  if (!shown.length && !wanted.length) return null;
  return {
    key: "crime",
    title:
      area === "den"
        ? "The den's business"
        : area === "gaol"
          ? "The law"
          : "On the quiet",
    count: shown.length + wanted.length,
    open: area === "den" || area === "gaol",
    body: html`${area === "den" || area === "gaol"
        ? html`<p class="small cq-lv-crimeline">
            <span
              >Your ${term("notoriety", "notoriety")}
              <b>${Math.floor(notorietyOf(life))}</b></span
            >
            <span
              >${term("heat", "The law here")}:
              ${heatBadge(heatOf(life, lawAt(s, p)))}${watchLine(ui, p)}</span
            >
          </p>`
        : nothing}
      <div class="cq-acts">
        ${shown.map(({ a, check }) => {
          const o = crimeActOdds(s, life, a.key);
          const cost = a.cost?.(s, life) ?? 0;
          return html`<button
            class="cq-act-btn ${a.jailed ? "lit" : ""} ${check.ok
              ? ""
              : "has-why"}"
            ?disabled=${!check.ok}
            title=${check.ok ? a.text : `${check.why} ${a.text}`}
            @click=${() =>
              atPlace(ui, area, { k: a.law ? "law" : "crime", act: a.key })}
          >
            <span class="cq-act-label">${a.label}</span>${cost
              ? price(cost, { have: life.purse })
              : nothing}${odds(o)}
            <span class="cq-act-why">${check.ok ? "" : check.why}</span>
          </button>`;
        })}
      </div>
      ${wanted.length
        ? html`<p class="small">Wanted here:</p>
            <ul class="cq-lv-list">
              ${wanted.map(
                (l) =>
                  html`<li>
                    ${charLink(ui, s.chars[l.c])}
                    <span class="cq-muted small"
                      >${heatBadge(heatOf(l, lawAt(s, p)))}</span
                    >
                    <button
                      class="cq-btn small rough"
                      @click=${() =>
                        atPlace(ui, area, { k: "law", act: "arrest", c: l.c })}
                    >
                      Arrest
                    </button>
                  </li>`,
              )}
            </ul>`
        : nothing}`,
  };
}

function initials(first: string, family: string): string {
  return `${first[0] ?? ""}${family.replace(/^of the /, "")[0] ?? ""}`;
}

export function hirePart(
  ui: GameUi,
  p: number,
  area: PlaceKind,
): PlacePart | null {
  const s = ui.s;
  const life = ui.life!;
  if (isChildLife(s, life)) return null;
  if (area === "den" && !knowsDen(life, p)) return null;
  const list = candidatesAt(s, ui.w, life, p, area).filter(
    (c) =>
      !life.cooldowns[
        `people:hired:${p}:${Math.floor(s.day / 30)}:${area}:${c.slot}`
      ],
  );
  if (!list.length) return null;
  const check = hireCheck(s, ui.w, life, area);
  return {
    key: "hire",
    title: "People for hire",
    count: list.length,
    note: `${peopleOf(life).length} of ${followerCap(s, life)} in your service`,
    body: html`<ul class="cq-lv-list cq-lv-hire">
        ${list.map((c) => {
          const def = FOLLOWER_KINDS[c.kind];
          return html`<li>
            <span class="cq-lv-mono ${c.kind}" aria-hidden="true"
              >${initials(c.first, c.family)}</span
            >
            <span class="cq-folk-text">
              <b>${c.first} ${c.family}, ${def.ranks[0].toLowerCase()}</b>
              <span class="cq-muted small"
                >${c.age}, ${c.note}; ${SKILL_NAMES[def.skill].toLowerCase()}
                ${c.skill};
                ${c.kind === "rogue"
                  ? `${Math.round(c.share * 100)}% of the take`
                  : `${c.wage} a month`}</span
              >
              ${hireWorth(ui, c.kind, c.skill, c.wage)}
            </span>
            <button
              class="cq-btn small cq-ask ${check.ok ? "primary" : ""}"
              ?disabled=${!check.ok}
              title=${check.ok
                ? `${def.text} Signing money ${priceWords(SIGNING)}${c.kind === "rogue" ? "" : `, then ${c.wage} a month`}.`
                : check.why}
              @click=${() =>
                atPlace(ui, area, { k: "people", act: "hire", arg: c.slot })}
            >
              Hire
              ${price(SIGNING, { have: life.purse })}${c.kind === "rogue"
                ? nothing
                : price(c.wage, { per: "month" })}
            </button>
          </li>`;
        })}
      </ul>
      ${!check.ok ? html`<p class="cq-why small">${check.why}</p>` : nothing}`,
  };
}

/**
 * LEDGER (r15): what someone for hire would bring you, before you take them
 * on: a clerk's trading with a stake, against their wages; a mate's hand on
 * a boat of yours.
 */
function hireWorth(
  ui: GameUi,
  kind: string,
  skill: number,
  wage: number,
): TemplateResult | typeof nothing {
  const life = ui.life!;
  if (kind === "clerk") {
    const stake = life.purse >= 100 ? 50 : 25;
    const v = tradeOdds(stake, { skill, wage });
    return html`<span class="small cq-hire-worth"
      >Trading for you with ${stake}: ${oddsLine(v)}.</span
    >`;
  }
  if (kind === "mate") {
    const b = boatsOf(life).find((x) => BOATS[x.kind].crew > 0);
    if (!b) return nothing;
    const best = boatChoices(ui.s, ui.w, life, b, {
      crew: Math.max(b.crew, BOATS[b.kind].crew),
      skill: skill,
    })
      .filter(
        (x) =>
          x.use !== "idle" && (x.view.ok || /skipper/.test(x.view.why ?? "")),
      )
      .sort((a, z) => z.view.net - a.view.net)[0];
    return best
      ? html`<span class="small cq-hire-worth"
          >As skipper of the ${b.name}, ${USE_NAMES[best.use].toLowerCase()}:
          ${oddsLine(best.view)}, less ${wage} wages.</span
        >`
      : nothing;
  }
  return nothing;
}

export function contractsPart(
  ui: GameUi,
  p: number,
  area: PlaceKind,
): PlacePart | null {
  const s = ui.s;
  const life = ui.life!;
  if (isChildLife(s, life)) return null;
  const offers = offeredHere(s, ui.w, life, area);
  if (!offers.length) return null;
  const mine = strengthOf(s, life);
  return {
    key: "contracts",
    title: "Contracts",
    count: offers.length,
    note: `your strength ${mine}`,
    body: html`<ul class="cq-lv-list cq-lv-contracts">
      ${offers.map((c) => {
        const check = takeCheck(s, ui.w, life, c);
        return html`<li>
          <span class="cq-lv-mono contract" aria-hidden="true">✠</span>
          <span class="cq-folk-text">
            <b>${c.title}</b>
            <span class="cq-muted small"
              >${CONTRACT_NAMES[c.kind]} at ${ui.map.provinces[c.target].name}:
              ${c.pay} coins${c.foe ? `, opposition about ${c.foe}` : ""},
              within ${Math.round((c.due - s.day) / 30)} months. ${c.text}</span
            >
          </span>
          <button
            class="cq-btn small cq-ask ${check.ok ? "primary" : ""}"
            ?disabled=${!check.ok}
            title=${check.ok ? "Take it on" : check.why}
            @click=${() =>
              atPlace(ui, area, { k: "contract", act: "take", id: c.id })}
          >
            Take it
          </button>
        </li>`;
      })}
    </ul>`,
  };
}

/** Your boats lying here (shown with the place, not folded away). */
export function boatsHere(
  ui: GameUi,
  p: number,
  area: PlaceKind,
): TemplateResult {
  const life = ui.life!;
  if (area !== "docks" && !(area === "village" && ui.map.provinces[p].coastal))
    return html``;
  const here = boatsOf(life).filter(
    (b) => b.prov === p && life.travel?.boat !== b.id,
  );
  return html`${here.map((b) => boatCard(ui, b.id, true))}`;
}

export function boatyardPart(
  ui: GameUi,
  p: number,
  area: PlaceKind,
): PlacePart | null {
  const s = ui.s;
  const life = ui.life!;
  if (area !== "docks" && !(area === "village" && ui.map.provinces[p].coastal))
    return null;
  const kinds = boatyard(s, ui.w, p);
  const used = area === "docks" ? usedBoats(s, ui.w, p) : [];
  if (!kinds.length && !used.length) return null;
  return {
    key: "boatyard",
    title: area === "docks" ? "The boatyard" : "Canoes",
    count: kinds.length + used.length,
    note: `you have ${Math.floor(life.purse)} coins`,
    body: html`<ul class="cq-lv-list cq-lv-boats">
      ${kinds.map((k) => {
        const def = BOATS[k];
        const cost = boatPrice(s, life, k);
        const check = buyCheck(s, ui.w, life, k, cost);
        return html`<li>
          ${boatGlyph(k)}
          <span class="cq-folk-text">
            <b>A ${def.name.toLowerCase()}, new</b>
            <span class="cq-muted small"
              >${def.loads} loads, ${def.berths} berths,
              ${def.crew ? `${plural(def.crew, "hand")} to sail` : "no crew"},
              ${def.speed > 1 ? "quick" : def.speed < 1 ? "slow" : "steady"};
              keep ${keepOf(k)} a month with her crew. ${def.text}</span
            >
            ${yardWorth(ui, p, k)}
          </span>
          <button
            class="cq-btn small cq-ask ${check.ok ? "primary" : ""}"
            ?disabled=${!check.ok}
            title=${check.ok
              ? `${priceWords(cost)}, then ${def.crew ? `${def.crew} hands at ${def.crew} coins to sign and ` : ""}${keepOf(k)} a month with her crew`
              : check.why}
            @click=${() =>
              atPlace(ui, area, { k: "boat", act: "buy", kind: k, arg: -1 })}
          >
            Buy ${price(cost, { have: life.purse })}
          </button>
        </li>`;
      })}
      ${used.map((u) => {
        const check = buyCheck(s, ui.w, life, u.kind, u.price);
        return html`<li>
          ${boatGlyph(u.kind)}
          <span class="cq-folk-text">
            <b
              >The ${u.name}, a second-hand
              ${BOATS[u.kind].name.toLowerCase()}</b
            >
            <span class="cq-muted small"
              >${u.condition}% sound; ${u.quirk}; keep ${keepOf(u.kind)} a month
              with her crew.</span
            >
          </span>
          <button
            class="cq-btn small cq-ask ${check.ok ? "primary" : ""}"
            ?disabled=${!check.ok}
            title=${check.ok ? "" : check.why}
            @click=${() =>
              atPlace(ui, area, {
                k: "boat",
                act: "buy",
                kind: u.kind,
                arg: u.slot,
              })}
          >
            Buy ${price(u.price, { have: life.purse })}
          </button>
        </li>`;
      })}
    </ul>`,
  };
}

/** LEDGER (r15): a boat's keep a month with a full crew. */
function keepOf(k: BoatKind): number {
  return Math.round((BOATS[k].upkeep + BOATS[k].crew * CREW_WAGE) * 10) / 10;
}

/**
 * LEDGER (r15): the best a new boat of this kind could do from this port,
 * with a full crew and you aboard, after her crew's wages and keep.
 */
function yardWorth(
  ui: GameUi,
  p: number,
  k: BoatKind,
): TemplateResult | typeof nothing {
  const life = ui.life!;
  const def = BOATS[k];
  const trial: Boat = {
    id: -1,
    kind: k,
    name: "new",
    prov: p,
    condition: 100,
    crew: def.crew,
    morale: 70,
    use: "idle",
    bought: ui.s.day,
  };
  const best = boatChoices(
    ui.s,
    ui.w,
    { ...life, prov: p, travel: null },
    trial,
  )
    .filter((x) => x.use !== "idle" && x.view.ok)
    .sort((a, z) => z.view.net - a.view.net)[0];
  if (!best) return nothing;
  return html`<span class="small cq-hire-worth"
    >At her best here, ${USE_NAMES[best.use].toLowerCase()} with you aboard:
    ${oddsLine(best.view)}.</span
  >`;
}

/** A small drawn hull for a kind of boat (one mast, two, three). */
export function boatGlyph(kind: string): TemplateResult {
  const masts =
    kind === "ship"
      ? 3
      : kind === "brig" || kind === "schooner"
        ? 2
        : kind === "canoe"
          ? 0
          : 1;
  return html`<svg class="cq-lv-boat" viewBox="0 0 40 30" aria-hidden="true">
    <path d="M3 20h34l-5 6H9z" class="hull" />
    ${[...Array(masts).keys()].map((i) => {
      const x = masts === 1 ? 20 : 12 + i * (16 / Math.max(1, masts - 1));
      // SEA (r15): svg, not html, so the masts and sails are drawn inside the <svg>.
      return svg`<path d="M${x} 20V4" class="mast" /><path
          d="M${x} 6q6 6 0 12z"
          class="sail"
        />`;
    })}
    ${masts === 0 ? svg`<path d="M14 14l12 -4" class="mast" />` : nothing}
  </svg>`;
}

/** One of your boats: where she lies, her crew, her work; managed when you're aboard. */
export function boatCard(
  ui: GameUi,
  id: number,
  here: boolean,
): TemplateResult {
  const s = ui.s;
  const life = ui.life!;
  const b = boatsOf(life).find((x) => x.id === id);
  if (!b) return html``;
  const def = BOATS[b.kind];
  const atHand = here && !life.travel && b.prov === life.prov && !b.way; // SHIPS (r21): not at sea
  const mates = peopleOf(life).filter(
    (f) =>
      f.kind === "mate" &&
      (!f.task || (f.task.kind === "boat" && f.task.boat === b.id)),
  );
  const skipper = peopleOf(life).find(
    (f) => f.task?.kind === "boat" && f.task.boat === b.id,
  );
  const monthly = Math.round((def.upkeep + b.crew * CREW_WAGE) * 10) / 10;
  // SHIPS (r21): her company by name who are with her count among her men.
  const men = menWithHer(s, life, b);
  return html`<div class="cq-lv-boatcard">
    <div class="cq-lv-boathead">
      ${boatGlyph(b.kind)}
      <div>
        <b>The ${b.name}</b>
        <span class="cq-muted small">
          ${def.name.toLowerCase()}
          ${b.way || b.moor
            ? moorWords(ui, b) /* SHIPS (r21) */
            : html`at ${here ? "this port" : provLink(ui, b.prov)}`}${b.quirk
            ? `, ${b.quirk}`
            : ""}</span
        >
      </div>
      <span class="cq-chip ${b.use === "idle" ? "" : "good"}"
        >${USE_NAMES[b.use]}</span
      >
    </div>
    <div class="cq-lv-gauges small">
      <span>Sound ${bar(b.condition / 100)} ${Math.round(b.condition)}%</span>
      <span
        >Crew ${men} of
        ${def.crew}${men < def.crew
          ? html` <b class="bad">short-handed</b>`
          : nothing}</span
      >
      <span>Spirits ${bar(b.morale / 100)}</span>
      <span>${monthly} a month</span>
    </div>
    ${atHand
      ? html`<div class="cq-btnrow">
          ${def.crew
            ? html`${action(
                men < def.crew
                  ? html`Sign on ${def.crew - men}
                    hand${def.crew - men === 1 ? "" : "s"}${price(
                      (def.crew - men) * CREW_BOUNTY,
                      { have: life.purse },
                    )}${price((def.crew - men) * CREW_WAGE, {
                      per: "month",
                    })}`
                  : html`Sign on one
                    more${price(CREW_BOUNTY, {
                      have: life.purse,
                    })}${price(CREW_WAGE, { per: "month" })}`,
                life.purse >=
                  (men < def.crew ? def.crew - men : 1) * CREW_BOUNTY
                  ? { ok: true }
                  : {
                      ok: false,
                      why: `Signing them costs ${priceWords((men < def.crew ? def.crew - men : 1) * CREW_BOUNTY)}`,
                    },
                () =>
                  void ui.cmd({
                    k: "boat",
                    act: "crew",
                    id: b.id,
                    arg: men < def.crew ? b.crew + def.crew - men : b.crew + 1,
                  }),
                "small",
                `${CREW_BOUNTY} a hand to sign, then ${CREW_WAGE} a month each`,
              )}
              ${b.crew > 0
                ? action(
                    "Pay one off",
                    { ok: true },
                    () =>
                      void ui.cmd({
                        k: "boat",
                        act: "crew",
                        id: b.id,
                        arg: b.crew - 1,
                      }),
                    "small quiet",
                  )
                : nothing}`
            : nothing}
          ${b.condition < 98
            ? action(
                html`Repair ${price(repairCost(b), { have: life.purse })}`,
                life.purse >= repairCost(b)
                  ? { ok: true }
                  : { ok: false, why: `${repairCost(b)} coins` },
                () => void ui.cmd({ k: "boat", act: "repair", id: b.id }),
                "small",
              )
            : nothing}
          ${action(
            html`Sell ${price(sellPrice(b), { gain: true })}`,
            { ok: true },
            () => {
              if (confirm(`Sell the ${b.name} for ${sellPrice(b)} coins?`))
                void ui.cmd({ k: "boat", act: "sell", id: b.id });
            },
            "small quiet",
          )}
        </div>`
      : nothing}
    <div class="cq-lv-uses" role="radiogroup" aria-label="What she's used for">
      ${def.uses.map(
        (u: BoatUse) =>
          html`<button
            role="radio"
            aria-checked=${b.use === u}
            class=${b.use === u ? "on" : ""}
            title=${USE_TEXT[u]}
            @click=${() =>
              b.use !== u &&
              void ui.cmd({ k: "boat", act: "use", id: b.id, use: u })}
          >
            ${USE_NAMES[u]}
          </button>`,
      )}
    </div>
    ${boatWorth(ui, b)}
    <p class="cq-muted small">
      ${USE_TEXT[b.use]}
      ${b.use !== "idle"
        ? skipper
          ? html`${charLink(ui, s.chars[skipper.c], false)} skippers her while
            you're elsewhere.`
          : "She keeps at her work when you leave port: her captain, her mate, or her senior hand has her." /* SHIPS (r21) */
        : ""}
      She stays where she lies: sail in her from here (the road there, from any
      coastal province's page or the map).
    </p>
    ${
      shipParts(
        ui,
        b,
      ) /* SHIPS (r21): her company, charters, voyage, refits, log */
    }
    ${atHand && mates.length && b.use !== "idle"
      ? html`<div class="cq-btnrow">
          ${skipper
            ? action(
                "Take her command back",
                { ok: true },
                () =>
                  void ui.cmd({ k: "boat", act: "skipper", id: b.id, arg: -1 }),
                "small quiet",
              )
            : mates.map((f) =>
                action(
                  `Give ${s.chars[f.c]?.first ?? "them"} the command`,
                  { ok: true },
                  () =>
                    void ui.cmd({
                      k: "boat",
                      act: "skipper",
                      id: b.id,
                      arg: f.id,
                    }),
                  "small",
                ),
              )}
        </div>`
      : nothing}
  </div>`;
}

/**
 * LEDGER (r15): risk and reward of each kind of work she can do, before you
 * put her to it: a line for the work she's at, and every kind side by side.
 */
function boatWorth(ui: GameUi, b: Boat): TemplateResult {
  const def = BOATS[b.kind];
  // SHIPS (r21): her company by name who are with her are among the men she needs.
  const crew = Math.max(
    b.crew,
    def.crew - (menWithHer(ui.s, ui.life!, b) - b.crew),
  );
  const now = boatChoices(ui.s, ui.w, ui.life!, b, { crew }).find(
    (x) => x.use === b.use,
  )?.view;
  return html`${now
      ? html`<p class="small cq-boat-worth">
          <b>${USE_NAMES[b.use]}:</b> ${b.use === "idle"
            ? `her crew and keep, ${now.costMonth} a month, and nothing coming in.`
            : oddsLine(now)}${crew > b.crew
            ? ` (with the ${crew - b.crew} more hands she needs)`
            : ""}
        </p>`
      : nothing}
    <details class="cq-more">
      <summary>Risk and reward of each kind of work</summary>
      ${boatUses(ui, b, b.use === "idle" ? (def.uses[1] ?? "idle") : b.use, {
        crew,
      })}
    </details>`;
}

// ---------------------------------------------------------------- travel in your own boat

/** "Sail in your own boat" choices for the road to a province. */
export function ownBoatWays(ui: GameUi, p: number): TemplateResult {
  const s = ui.s;
  const life = ui.life;
  if (!life || life.watching || life.travel) return html``;
  const here = boatsOf(life).filter((b) => b.prov === life.prov);
  if (!here.length) return html``;
  return html`${here.map((b) => {
    const check = sailCheck(s, ui.map, life, b, p);
    const route = check.ok ? boatRoute(ui.map, life.prov, p, b.kind) : null;
    return html`<div class="cq-travel-way">
      <span
        ><b>In the ${b.name}</b>:
        ${route
          ? `about ${Math.ceil(route.days)} days, no fare (her crew's wages and keep only); she'll lie at ${ui.map.provinces[p].name}.`
          : check.ok
            ? ""
            : check.why}</span
      >
      ${action(
        "Set sail",
        check,
        async () => {
          if (await ui.cmd({ k: "sail", to: p, boat: b.id })) {
            play("paper");
            ui.open({ k: "tab", tab: "here" });
          }
        },
        "small",
        undefined,
        false,
      )}
    </div>`;
  })}`;
}

// ---------------------------------------------------------------- in the gaol

export function jailCallout(ui: GameUi): TemplateResult {
  const life = ui.life;
  const j = life?.crime?.jail;
  if (!life || !j) return html``;
  const left = Math.max(0, j.until - ui.s.day);
  return html`<div class="cq-callout cq-lv-jail">
    <p>
      <b>In the gaol at ${ui.map.provinces[j.p].name}</b>, charged with
      ${j.charge}.
      ${j.trial
        ? html`The quarter sessions sit in about ${plural(left, "day")}.`
        : html`Free on ${formatDate(j.until)}.`}
      You can't travel or work; the gaoler can be bribed, and walls can be
      climbed.
    </p>
  </div>`;
}

// ---------------------------------------------------------------- your people, company, boats, contracts, the law

export function peopleSection(ui: GameUi): TemplateResult {
  const s = ui.s;
  const life = ui.life!;
  if (isChildLife(s, life)) return html``;
  const list = peopleOf(life);
  const cap = followerCap(s, life);
  const wages = list.reduce((m, f) => m + f.wage, 0);
  const band = list.filter((f) => f.kind === "rogue" && !f.task);
  return section(
    html`Your people
      <span class="cq-muted small"
        >${list.length} of
        ${cap}${wages ? `, ${Math.round(wages * 10) / 10} a month` : ""}</span
      >`,
    html`${list.length
      ? html`<ul class="cq-lv-people">
          ${list.map((f) => {
            const c = s.chars[f.c];
            const def = FOLLOWER_KINDS[f.kind];
            const promo = promoteCheck(s, f);
            const lowLoyal = f.loyalty < 25;
            return html`<li>
              <div class="cq-lv-person">
                <span class="cq-lv-mono ${f.kind}" aria-hidden="true"
                  >${c ? initials(c.first, c.family) : "?"}</span
                >
                <span class="cq-folk-text">
                  <span
                    >${charLink(ui, c, false)}
                    <span class="cq-muted small"
                      >${followerTitle(f)}</span
                    ></span
                  >
                  <span class="cq-muted small"
                    >${followerDoing(ui, f, s.day)}; ${followerCost(f)};
                    ${SKILL_NAMES[def.skill].toLowerCase()}
                    ${followerSkill(s, f)}${f.deeds
                      ? `; ${plural(f.deeds, "deed")}`
                      : ""}${f.owed
                      ? html`;
                          <b class="bad">owed ${plural(f.owed, "month")}</b>`
                      : ""}</span
                  >
                </span>
                <span
                  class="cq-lv-loyal ${lowLoyal ? "bad" : ""}"
                  title="Loyalty ${Math.round(
                    f.loyalty,
                  )}: below 15 they may leave in any month (and two months unpaid, for certain); a clerk below 25 may run off with your stake"
                  >${bar(f.loyalty / 100)}</span
                >
              </div>
              ${f.kind === "clerk" && !f.task
                ? html`${oddsPanel(clerkOdds(s, f, stakeOf(f.id)), {
                    title: `Trading with ${stakeOf(f.id)}`,
                  })}`
                : f.kind === "clerk" && f.task?.kind === "trade"
                  ? html`<p class="small cq-boat-worth">
                        ${oddsLine(clerkOdds(s, f, f.task.stake ?? 0))}
                      </p>
                      ${f.task.repeat ? againStake(ui, f, f.task) : nothing}`
                  : nothing}
              ${postRow(ui, f) /* LIFE (r21): a post in your household */}
              <div class="cq-btnrow">
                ${f.kind === "clerk" && !f.task ? stakePicker(ui, f) : nothing}
                ${f.task &&
                f.task.kind !== "boat" &&
                !(f.task.kind === "trade" && !f.task.repeat)
                  ? action(
                      f.task.kind === "trade" ? "Don't go again" : "Recall",
                      { ok: true },
                      () =>
                        void ui.cmd({ k: "people", act: "recall", id: f.id }),
                      "small quiet",
                    )
                  : nothing}
                ${action(
                  html`A bonus${price(bonusCost(f), { have: life.purse })}`,
                  life.purse >= bonusCost(f)
                    ? { ok: true }
                    : { ok: false, why: `Costs ${priceWords(bonusCost(f))}` },
                  () => void ui.cmd({ k: "people", act: "bonus", id: f.id }),
                  "small quiet",
                  "A coin or two over their wages: loyalty",
                  false,
                )}
                ${promo.ok
                  ? action(
                      html`Make
                      ${def.ranks[f.rank + 1]?.toLowerCase()}${(def.wage[
                        f.rank + 1
                      ] ?? 0) > f.wage
                        ? price(def.wage[f.rank + 1], {
                            per: "month",
                            note: `up from ${f.wage}`,
                          })
                        : nothing}`,
                      promo,
                      () =>
                        void ui.cmd({ k: "people", act: "promote", id: f.id }),
                      "small primary",
                    )
                  : nothing}
                ${action(
                  "Let go",
                  { ok: true },
                  () => {
                    if (confirm(`Let ${charName(c)} go?`))
                      void ui.cmd({ k: "people", act: "dismiss", id: f.id });
                  },
                  "small quiet",
                )}
              </div>
            </li>`;
          })}
        </ul>`
      : html`<p class="cq-muted small">
          Nobody in your service yet. Hire clerks at the market, hands at the
          tavern, swords at the tavern or the fort, mates at the docks, guides
          in the woods, rogues at the den; or take a friend into your service
          from their page.
        </p>`}
    ${band.length
      ? html`<p class="small">Your band (${band.length} free):</p>
          <div class="cq-btnrow">
            ${(["robbery", "smuggling", "protection"] as const).map((what) =>
              action(
                what === "robbery"
                  ? "Send them robbing"
                  : what === "smuggling"
                    ? "A smuggling run"
                    : "Protection money",
                what === "smuggling" && !ui.map.provinces[life.prov].coastal
                  ? { ok: false, why: "From the coast" }
                  : { ok: true },
                () => void ui.cmd({ k: "people", act: "job", kind: what }),
                "small",
                "Ten to twenty days: a take shared out, and heat drawn on you",
                false,
              ),
            )}
          </div>`
      : nothing}
    ${
      noticeBoard(
        ui,
        { kind: "people" },
        {
          title:
            "A notice for one of your people (a clerk or factor, a mate, a tutor...)",
        },
      ) /* HIRING (cq-trade) */
    }`,
  );
}

/** LEDGER (r15): the stake picked for each clerk (the odds show for it). */
const stakes = new Map<number, number>();
const STAKES = [10, 25, 50, 100];
const stakeOf = (id: number) => stakes.get(id) ?? 25;

/** Pick a stake (the odds above show for it), then send them. */
function stakePicker(ui: GameUi, f: { id: number }): TemplateResult {
  const life = ui.life!;
  const pick = stakeOf(f.id);
  return html`<span class="cq-seg small" role="radiogroup" aria-label="Stake">
      ${STAKES.map(
        (n) =>
          html`<button
            role="radio"
            aria-checked=${n === pick}
            @click=${() => {
              stakes.set(f.id, n);
              ui.redraw();
            }}
          >
            ${n}
          </button>`,
      )}
    </span>
    ${action(
      html`Send them trading${price(pick, { have: life.purse })}`,
      life.purse >= pick
        ? { ok: true }
        : { ok: false, why: `A stake of ${priceWords(pick)}` },
      () =>
        void ui.cmd({
          k: "people",
          act: "trade-again",
          id: f.id,
          arg: pick,
        }),
      "small primary",
      "They trade with your stake, and go again when they're back: topped up to the stake from your purse each time, and anything over it is yours",
      false,
    )}`;
}

/**
 * COFFERS (cq-trade): the stake a clerk trading again goes out with each
 * time, topped up from your purse; change it while they're away.
 */
function againStake(
  ui: GameUi,
  f: { id: number },
  t: FollowerTask,
): TemplateResult {
  const now = tradeTarget(t);
  const picks = STAKES.includes(now)
    ? STAKES
    : [...STAKES, now].sort((a, b) => a - b);
  return html`<div class="cq-btnrow small">
    <span
      class="cq-muted"
      title="Each time they set out again, your purse tops them back up to this; what comes back over it is yours. If your purse runs short they take what there is."
      >Stake each trip:</span
    >
    <span class="cq-seg small" role="radiogroup" aria-label="Stake each trip">
      ${picks.map(
        (n) =>
          html`<button
            role="radio"
            aria-checked=${n === now}
            @click=${() =>
              n !== now &&
              void ui.cmd({ k: "people", act: "stake", id: f.id, arg: n })}
          >
            ${n}
          </button>`,
      )}
    </span>
  </div>`;
}

export function companySection(ui: GameUi): TemplateResult {
  const s = ui.s;
  const life = ui.life!;
  const co = life.company;
  if (!co) {
    const check = raiseCheck(s, life);
    if (!check.ok && /^Only a/.test(check.why)) return html``;
    return section(
      "A company of your own",
      html`<p class="small">
          Raise twenty men on your bounty (${20 * COMPANY_BOUNTY} coins), pay
          them every month, drill them, and lead them: on contracts, or in
          wartime into the field as an army of your nation.
        </p>
        <div class="cq-btnrow">
          ${action(
            html`Raise a
            company${price(20 * COMPANY_BOUNTY, {
              have: life.purse,
            })}${price(20 * COMPANY_PAY.militia, {
              per: "month",
              note: "for twenty militia; rangers and regulars cost more",
            })}`,
            check,
            () => scene(ui, { k: "people", act: "raise" }),
            "small primary",
          )}
        </div>`,
    );
  }
  const army =
    co.army >= 0 ? s.armies.find((a) => a.id === co.army) : undefined;
  const pay = Math.round(co.men * COMPANY_PAY[co.kind] * 10) / 10;
  return section(
    html`${co.name}
      <span class="cq-muted small"
        >${co.men} men,
        ${co.inPay ? "in the colony's pay" : `${pay} a month`}</span
      >`,
    html`<div class="cq-lv-gauges small">
        <span>${term("drill", "Drill")} ${bar(co.drill)}</span>
        <span>${term("drill", "Spirits")} ${bar(co.morale)}</span>
        <span
          >${army
            ? html`In the field at ${provLink(ui, army.prov)}`
            : "In quarters"}</span
        >
        ${co.owed
          ? html`<b class="bad">Unpaid ${plural(co.owed, "month")}</b>`
          : nothing}
      </div>
      <div class="cq-btnrow">
        ${army
          ? html`${action(
              "Their army",
              { ok: true },
              () => ui.open({ k: "army", id: army.id }),
              "small primary",
            )}
            ${action(
              "Stand them down",
              army.depart >= 0
                ? { ok: false, why: "Halt them first" }
                : { ok: true },
              () => void ui.cmd({ k: "people", act: "standdown" }),
              "small",
            )}`
          : html`${action(
              "Take the field",
              { ok: true },
              () => scene(ui, { k: "people", act: "field" }),
              "small primary",
              "March as an army of your nation: with a war on, they fight and besiege",
            )}
            ${action(
              html`Twenty more
              men${price(20 * COMPANY_BOUNTY, {
                have: life.purse,
              })}${price(Math.round(20 * COMPANY_PAY[co.kind] * 10) / 10, {
                per: "month",
              })}`,
              life.purse >= 20 * COMPANY_BOUNTY
                ? { ok: true }
                : { ok: false, why: `${20 * COMPANY_BOUNTY} coins` },
              () => void ui.cmd({ k: "people", act: "men" }),
              "small",
            )}
            ${action(
              "Pay them off",
              { ok: true },
              () => {
                if (confirm(`Disband ${co.name}?`))
                  void ui.cmd({ k: "people", act: "disband" });
              },
              "small quiet",
            )}`}
      </div>
      <p class="cq-muted small">
        In quarters they drill (officers among your people drill them faster)
        and count towards your strength on contracts. Unpaid, they desert. In
        the field while your nation is at war, the colony pays them and you an
        allowance, and a won battle brings spoils.
      </p>`,
  );
}

export function boatsSection(ui: GameUi): TemplateResult {
  const life = ui.life!;
  const list = boatsOf(life);
  if (!list.length) return html``;
  return section(
    html`Your boats <span class="cq-muted small">${list.length}</span>`,
    html`${list.map((b) =>
      boatCard(ui, b.id, b.prov === life.prov && !life.travel),
    )}`,
  );
}

export function contractsSection(ui: GameUi): TemplateResult {
  const s = ui.s;
  const life = ui.life!;
  const all = life.contracts ?? [];
  const taken = all.filter((c) => c.status === "taken");
  const past = all
    .filter((c) => c.status !== "taken" && c.status !== "offered")
    .slice(-3)
    .reverse();
  if (!taken.length && !past.length) return html``;
  return section(
    html`Contracts
      <span class="cq-muted small">${taken.length} of ${MAX_CONTRACTS}</span>`,
    html`<ul class="cq-lv-list cq-lv-contracts">
        ${taken.map(
          (c) =>
            html`<li>
              <span class="cq-lv-mono contract" aria-hidden="true">✠</span>
              <span class="cq-folk-text">
                <b>${c.title}</b>
                <span class="cq-muted small"
                  >${c.kind === "guard" && (c.stay ?? 0) > 0
                    ? `${plural(c.stay ?? 0, "day")} to stand at `
                    : "At "}${provLink(ui, c.target)}
                  by ${formatDate(c.due)}: ${c.pay}
                  coins${c.foe
                    ? `, opposition about ${c.foe} (your strength ${strengthOf(s, life)})`
                    : ""}.</span
                >
              </span>
              ${action(
                "Give up",
                { ok: true },
                () => {
                  if (confirm(`Give up "${c.title}"? It costs you renown.`))
                    void ui.cmd({ k: "contract", act: "drop", id: c.id });
                },
                "small quiet",
              )}
            </li>`,
        )}
        ${past.map(
          (c) =>
            html`<li class="past">
              <span class="cq-lv-mono contract" aria-hidden="true"
                >${c.status === "done" ? "✓" : "✗"}</span
              >
              <span class="cq-folk-text"
                ><span class="small"
                  >${c.title}: ${c.status === "done" ? "done" : "failed"}</span
                ></span
              >
            </li>`,
        )}
      </ul>
      <p class="cq-muted small">
        Contracts are offered at taverns, the governor's house and the
        watch-house. Get there in time; the fight weighs your strength (you,
        your people with you, your company) against theirs.
      </p>`,
  );
}

export function lawSection(ui: GameUi): TemplateResult {
  const s = ui.s;
  const life = ui.life!;
  const c = life.crime;
  const lawman = isLawman(life);
  if (!c && !lawman) return html``;
  const heats = Object.entries(c?.heat ?? {})
    .map(([n, v]) => ({ n: Number(n), v }))
    .filter((x) => x.v >= 1)
    .sort((a, b) => b.v - a.v);
  return section(
    lawman ? "The law" : "The law and the underworld",
    html`<div class="cq-lv-gauges small">
        <span
          >${term("notoriety")} ${bar((c?.notoriety ?? 0) / 100)}
          ${Math.floor(c?.notoriety ?? 0)}</span
        >
        ${c?.branded ? html`<b class="bad">Branded on the thumb</b>` : nothing}
        ${lawman
          ? html`<span>Rogues taken up <b>${c?.arrests ?? 0}</b></span
              ><span>Bribes <b>${c?.bribes ?? 0}</b></span>`
          : nothing}
      </div>
      ${heats.length
        ? html`<ul class="cq-lv-list">
              ${heats.map(
                (h) =>
                  html`<li>
                    <span class="cq-folk-text"
                      ><span class="small"
                        >The law of ${s.nations[h.n]?.name ?? "somewhere"}:
                        ${heatBadge(h.v)}</span
                      ></span
                    >
                    <span class="cq-lv-heatbar">${bar(h.v / 100, "heat")}</span>
                  </li>`,
              )}
            </ul>
            <p class="cq-muted small">
              Heat cools by about a third a month while you lie low. Above 45
              you're wanted: the watch may take you any day in their towns, and
              lawmen (players too) can arrest you. Lie low at the den, buy
              papers, or make amends at the watch-house.
            </p>`
        : html`<p class="cq-muted small">Nobody's looking for you.</p>`}
      ${c?.record.length
        ? html`<p class="small">Your record:</p>
            <ul class="cq-lv-record small">
              ${c.record.map(
                (r) =>
                  html`<li>
                    ${formatDate(r.day)}: ${r.crime} at
                    ${ui.map.provinces[r.p]?.name}. ${r.sentence}.
                  </li>`,
              )}
            </ul>`
        : nothing}`,
  );
}

// ---------------------------------------------------------------- someone's page

/** On someone's page: take them into your service, or (lawmen) arrest them. */
export function personR11(ui: GameUi, c: Character): TemplateResult {
  const s = ui.s;
  const life = ui.life;
  if (!life || life.c < 0 || life.watching) return html``;
  const f = peopleOf(life).find((x) => x.c === c.id);
  if (f)
    return section(
      "In your service",
      html`<p class="small">
        ${followerTitle(f)}; ${followerDoing(ui, f, s.day)}; ${followerCost(f)};
        loyalty ${Math.round(f.loyalty)}.
      </p>`,
    );
  const other = lifeOfChar(s, c.id);
  if (other) {
    const check = arrestCheck(s, life, c.id);
    if (!isLawman(life)) return html``;
    return section(
      "The law",
      html`${action(
        "Arrest them",
        check,
        () => scene(ui, { k: "law", act: "arrest", c: c.id }),
        "small rough",
      )}`,
    );
  }
  const check = recruitCheck(s, life, c);
  if (
    !check.ok &&
    /^(Not them|A child|They serve|They have a post|Family)/.test(check.why)
  )
    return html``;
  return section(
    "Into your service",
    html`<p class="cq-muted small">
        Friends and folk without a post may follow you for wages: as a clerk, a
        hand, a sword, a mate, a guide, a rogue or an officer, by what they're
        best at.
      </p>
      ${action(
        "Ask them to join you",
        check,
        () => scene(ui, { k: "people", act: "recruit", c: c.id }),
        "small",
      )}`,
  );
}

/** A small badge for the banner: trouble with the law, unpaid people. */
export function needsAttention(life: Life): boolean {
  return (
    !!life.crime?.jail ||
    (life.people ?? []).some((f) => (f.owed ?? 0) > 0 || f.loyalty < 20) ||
    (life.boats ?? []).some((b) => (b.owed ?? 0) > 0)
  );
}

/** The skill a trade's gate wants, shown with its level. */
export function gateLine(ui: GameUi, kind: JobKind): string | null {
  const life = ui.life;
  if (!life) return null;
  const g = jobGate(ui.s, ui.w, life, kind);
  return g.ok ? null : g.why;
}
