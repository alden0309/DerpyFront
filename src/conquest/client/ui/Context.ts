// What every in-game panel can see and do, and the small pieces they share:
// portraits, links, bars, headings and buttons that say why they're greyed.

import { html, nothing, TemplateResult } from "lit";
import { lifeOfChar } from "../../engine/LifeQueries";
import type { World } from "../../engine/Map";
import { ageOf, charName } from "../../engine/Queries";
import type {
  Breakdown,
  Character,
  GameState,
  LetterKind,
  Life,
  LifeCommand,
  MapDef,
  PersonAct,
} from "../../engine/Types";
import { flagFor } from "../Flags";
import { type FaceOpen, portrait } from "../Portrait";
import { nationName } from "../Text";
import { num, plain, TipContent } from "../Tip";

/**
 * The ledger tabs (round 11 wave 2: Affairs split into Work, Estate and
 * Society, so each subject has one obvious home).
 */
export type Tab =
  | "here"
  | "you"
  | "people"
  | "work"
  | "estate"
  | "society"
  | "journal"
  | "world";

export type DrawerView =
  /** A tab, and which of its pages (sub-tabs) is open. */
  | { k: "tab"; tab: Tab; sub?: string }
  | { k: "prov"; p: number }
  | { k: "char"; c: number }
  | { k: "army"; id: number }
  | { k: "nation"; n: number }
  /** LIFE (r11): a page of its own (every trade). */
  | { k: "life"; page: "trades" }
  // SOCIETY (r11)
  | { k: "letters" }
  | { k: "gatherings" }
  | { k: "offices"; p: number }
  | { k: "founding" };

export type Modal =
  | { k: "event"; id: number }
  /** An interaction with someone, before you do it: will they, and why. */
  | { k: "interact"; c: number; act: PersonAct; arg?: number }
  /** What just happened (the last act, interaction or choice). */
  | { k: "outcome" }
  | { k: "battle"; id: number }
  | { k: "menu" }
  | { k: "help" }
  | { k: "end" }
  | { k: "credits" }
  | { k: "maker" }
  | { k: "takeover" }
  | { k: "trade" }
  // ART (r11): sit for a new likeness.
  | { k: "likeness" }
  // SOCIETY (r11)
  | { k: "write"; c?: number; kind?: LetterKind; arg?: number; about?: number }
  | { k: "host" }
  | { k: "constitute" }
  // The UI overhaul (r11 wave 2): the guide, and "I want to…".
  | { k: "guide"; ch?: string }
  | { k: "finder" }
  // HOME (r12): the family tree, large.
  | { k: "tree" }
  // TREE (r25): the dynasty, large (from the story told at the end: back to it).
  | { k: "dynasty"; from?: "end" }
  // EDU (r13): a child's future (a school, a trade or a college), and an indenture.
  | { k: "school"; c: number }
  | { k: "indenture"; c: number }
  // PARTNERS (r13): articles of copartnership, drawn up.
  | { k: "articles"; c: number }
  // DICE (r14): a table of Liar's dice (or opening one; or asking more to it).
  | { k: "dice"; id?: number; ask?: boolean }
  // EVENTS (r21): a table of vingt-et-un (or opening one).
  | { k: "cards"; id?: number }
  // BUSINESS (r15): the "Start a business" window.
  | { k: "startbiz" }
  // INTRIGUE (r15): win someone, plot, an accomplice, a wedding, a letter in your own words.
  | {
      k: "intrigue";
      what: "seduce" | "plot" | "recruit" | "wedding" | "letter" | "read";
      c?: number;
      id?: number;
    }
  // ECON (r17): lend someone money on bond, or borrow from them.
  | { k: "bond"; c: number; side: "lend" | "borrow" };

export interface GameUi {
  s: GameState;
  w: World;
  map: MapDef;
  /** Your seat. */
  seat: string;
  /** Your life (null before you've made a character). */
  life: Life | null;
  /** The character you play now (null while watching). */
  me: Character | null;
  /** Your character's nation, for news (−1 when watching). */
  nation: number;
  solo: boolean;
  isHost: boolean;
  /** Counts page visits: a list keeps its order for the length of one. */
  visit: number;
  /** Counts scenes opened: a scene keeps its backdrop while it's open. */
  modalSeq: number;
  cmd(c: LifeCommand): Promise<boolean>;
  open(view: DrawerView): void;
  back(): void;
  modal(m: Modal | null): void;
  focusProv(p: number): void;
  /** Start choosing on the map where your army should march. */
  pickMarch(): void;
  toast(text: string, tone?: "bad" | "good"): void;
  redraw(): void;
  /** SITE (r19): watching from Derp Land (no seat: nothing can be done). */
  watcher?: boolean;
  /**
   * PEOPLE (r27): open someone's page from anywhere, a window included (it's
   * set aside, with a way back to it). `openPerson` calls it.
   */
  person?(c: number): void;
  /** CQFAM (r27): skipping ahead now, whether you've asked to, and asking (the ⏩ button). */
  skipOn?: boolean;
  skipAsked?: boolean;
  skip?: () => void;
}

/**
 * PEOPLE (r27): someone's page, opened from their face or their name: the
 * one way every portrait does it. From inside a window (a letter, a scene,
 * the family tree) the window steps aside, with a way back to it.
 */
export function openPerson(ui: GameUi, cId: number): void {
  if (!ui.s.chars[cId]) return;
  if (ui.person) ui.person(cId);
  else ui.open({ k: "char", c: cId });
}

/** PEOPLE (r27): what makes a face open its sitter's page; none for someone with no page. */
export function faceOpen(
  ui: GameUi,
  c: Character | undefined,
): FaceOpen | undefined {
  if (!c || !ui.s.chars[c.id]) return undefined;
  const mine = !!ui.me && ui.me.id === c.id;
  return {
    label: mine ? "Your page" : `${charName(c)}: open their page`,
    go: () => openPerson(ui, c.id),
  };
}

/**
 * Someone's portrait, framed, sized by `cls` (xl, banner-token, or small).
 * PEOPLE (r27): it opens their page (`link`), unless it's already inside
 * something that does.
 */
export function token(
  ui: GameUi,
  c: Character | undefined,
  cls = "",
  link = true,
): TemplateResult {
  const n = c ? ui.s.nations[c.nation] : undefined;
  const life = c ? lifeOfChar(ui.s, c.id) : undefined;
  const pic = portrait(
    c,
    {
      age: c ? ageOf(ui.s, c) : 30,
      color: n?.color ?? "#6b4f33",
      native: n?.kind === "native" || c?.religion === "native",
    },
    cls,
    link ? faceOpen(ui, c) : undefined,
  );
  return life
    ? html`<span class="cq-sitter played" style="--frame:${life.frame}"
        >${pic}</span
      >`
    : pic;
}

export function charLink(
  ui: GameUi,
  c: Character | undefined,
  withAge = true,
): TemplateResult {
  if (!c) return html`<span class="cq-muted">nobody</span>`;
  return html`<button class="cq-link" @click=${() => openPerson(ui, c.id)}>
    ${charName(c)}${withAge && c.alive
      ? html`<span class="cq-muted"> (${ageOf(ui.s, c)})</span>`
      : nothing}
  </button>`;
}

export function nationLink(ui: GameUi, n: number): TemplateResult {
  const nation = ui.s.nations[n];
  if (!nation) return html`<span class="cq-muted">nobody</span>`;
  return html`<button
    class="cq-link cq-nation-link"
    @click=${() => ui.open({ k: "nation", n })}
  >
    ${flagFor(nation, "cq-flag sm")}${nationName(nation.name)}
  </button>`;
}

export function provLink(ui: GameUi, p: number): TemplateResult {
  return html`<button class="cq-link" @click=${() => ui.focusProv(p)}>
    ${ui.map.provinces[p]?.name ?? "somewhere"}
  </button>`;
}

/** A bar from 0 to 1 (health, support, progress). */
export function bar(frac: number, cls = ""): TemplateResult {
  const f = Math.max(0, Math.min(1, frac));
  return html`<span
    class="cq-bar ${cls} ${f < 0.35 ? "low" : f < 0.7 ? "mid" : ""}"
    ><span style="width:${Math.round(f * 100)}%"></span
  ></span>`;
}

export function section(
  title: string | TemplateResult,
  body: TemplateResult | TemplateResult[] | typeof nothing,
  extra?: TemplateResult,
): TemplateResult {
  return html`<section class="cq-section">
    <h3 class="cq-h3">${title}${extra ?? nothing}</h3>
    ${body}
  </section>`;
}

/** A heading that opens to show more. */
export function more(
  summary: string | TemplateResult,
  body: TemplateResult,
  open = false,
): TemplateResult {
  return html`<details class="cq-more" ?open=${open}>
    <summary>${summary}</summary>
    <div class="cq-more-body">${body}</div>
  </details>`;
}

/** A labelled number with its tooltip, for stat grids. */
export function stat(
  label: string,
  value: string | number,
  tip: () => TipContent,
  note?: string,
): TemplateResult {
  return html`<div class="cq-stat">
    <span class="cq-stat-label">${label}</span>
    ${num(
      typeof value === "number" ? plain(value) : value,
      tip,
      "cq-stat-value",
    )}
    ${note ? html`<span class="cq-stat-note">${note}</span>` : nothing}
  </div>`;
}

export const breakdownTip = (
  title: string,
  b: Breakdown,
  fmt?: (v: number) => string,
  notes?: string[],
): TipContent => ({ title, b, fmt, notes });

/** A button that's greyed (with the reason beside it) when it can't be done. */
export function action(
  label: string | TemplateResult,
  check: { ok: true } | { ok: false; why: string },
  run: () => void,
  cls = "",
  hint?: string,
  showWhy = true,
): TemplateResult {
  const why = check.ok ? hint : check.why;
  return html`<button
      class="cq-btn ${cls}"
      ?disabled=${!check.ok}
      title=${why ?? ""}
      @click=${run}
    >
      ${label}</button
    >${!check.ok && showWhy
      ? html`<span class="cq-why">${check.why}</span>`
      : nothing}`;
}

/** "62%" for a check's odds. */
export function odds(p: number | null): TemplateResult | typeof nothing {
  if (p === null) return nothing;
  const pct = Math.round(p * 100);
  return html`<span
    class="cq-odds ${pct >= 65 ? "good" : pct < 40 ? "bad" : ""}"
    >${pct}%</span
  >`;
}
