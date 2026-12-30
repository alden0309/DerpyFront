// HIRING (cq-trade): a notice for a place to fill, on the page of whatever
// it's for (a ship's company, a business's staff, your own people, the
// household's overseer): put one up (the place, the pay, the least skill
// you'll take), read the letters that come in (who, from where, how good,
// what they ask), send for one or decline them, and take the notice down.
// The engine is Notices.ts.

import { html, nothing, type TemplateResult } from "lit";
import { formatDate } from "../../engine/Calendar";
import {
  comeDays,
  letterRate,
  NOTICE,
  noticesOf,
  placesFor,
  placeSpec,
  postCheck,
  takeCheck,
} from "../../engine/Notices";
import type { JobNotice, Life, NoticeFor } from "../../engine/Types";
import { action, type GameUi } from "./Context";
import { coins, price } from "./Price";

const r1 = (v: number) => Math.round(v * 10) / 10;

/** The place, pay and least skill picked for a new notice, by what it's for. */
const picks = new Map<string, { role?: string; pay?: number; need?: number }>();

const keyOf = (f: NoticeFor) => `${f.kind}:${"id" in f ? f.id : ""}`;

function sameFor(n: JobNotice, f: NoticeFor): boolean {
  return keyOf(n.for) === keyOf(f);
}

/** The notices up for this, and the means to put one up. */
export function noticeBoard(
  ui: GameUi,
  f: NoticeFor,
  opts: { title?: string } = {},
): TemplateResult | typeof nothing {
  const s = ui.s;
  const life = ui.life;
  if (!life || life.c < 0) return nothing;
  const mine = noticesOf(life).filter((n) => sameFor(n, f));
  const places = placesFor(s, life, f);
  if (!places.length && !mine.length) return nothing;
  return html`<div class="cq-notices">
    <p class="cq-ship-sub">${opts.title ?? "A notice in the gazettes"}</p>
    <p class="small cq-muted">
      Put a notice in the gazettes and up at the coffee-houses: letters come in
      from other towns over the weeks, more and better for better pay and a
      better name. Whoever you send for travels to you, a passage or a road
      away. (${coins(NOTICE.fee)} to print; ${NOTICE.most} notices up at most.)
    </p>
    ${mine.map((n) => noticeRow(ui, life, n))} ${postForm(ui, life, f)}
  </div>`;
}

/** Put a notice up: the place, the pay offered, the least skill asked. */
function postForm(
  ui: GameUi,
  life: Life,
  f: NoticeFor,
): TemplateResult | typeof nothing {
  const s = ui.s;
  const places = placesFor(s, life, f).filter(
    (p) => !noticesOf(life).some((n) => sameFor(n, f) && n.role === p.key),
  );
  if (!places.length) return nothing;
  const key = keyOf(f);
  const pk = picks.get(key) ?? {};
  const spec = places.find((p) => p.key === pk.role) ?? places[0];
  const pay = pk.role === spec.key && pk.pay ? pk.pay : spec.going;
  const need =
    pk.role === spec.key && pk.need !== undefined ? pk.need : spec.need;
  const set = (v: { role?: string; pay?: number; need?: number }) => {
    picks.set(key, { role: spec.key, pay, need, ...v });
    ui.redraw();
  };
  const check = postCheck(s, life, f, spec.key, pay, need);
  return html`<div class="cq-btnrow cq-notice-post">
    ${places.length > 1
      ? html`<select
          class="cq-select small"
          aria-label="The place"
          @change=${(e: Event) =>
            set({
              role: (e.target as HTMLSelectElement).value,
              pay: undefined,
              need: undefined,
            })}
        >
          ${places.map(
            (p) =>
              html`<option value=${p.key} ?selected=${p.key === spec.key}>
                ${p.title}
              </option>`,
          )}
        </select>`
      : html`<span class="small"><b>${spec.title}</b></span>`}
    <span
      class="cq-ship-pay"
      title=${`The going rate is ${coins(spec.going)} a month: more brings more letters, and better people`}
    >
      <button
        class="cq-btn tiny"
        aria-label="Offer less"
        @click=${() => set({ pay: Math.max(0.5, r1(pay - 0.5)) })}
      >
        −
      </button>
      ${price(pay, { per: "month" })}
      <button
        class="cq-btn tiny"
        aria-label="Offer more"
        @click=${() => set({ pay: Math.min(40, r1(pay + 0.5)) })}
      >
        +
      </button>
    </span>
    <span class="cq-ship-pay" title=${`The least ${spec.skills} you'll take`}>
      <button
        class="cq-btn tiny"
        aria-label="Ask for less"
        @click=${() => set({ need: Math.max(0, need - 1) })}
      >
        −
      </button>
      <span class="small">${spec.skills} ${need}+</span>
      <button
        class="cq-btn tiny"
        aria-label="Ask for more"
        @click=${() => set({ need: Math.min(20, need + 1) })}
      >
        +
      </button>
    </span>
    ${action(
      html`Put up a notice${price(NOTICE.fee, { have: life.purse })}`,
      check,
      () =>
        void ui.cmd({
          k: "notice",
          act: "post",
          for: f,
          role: spec.key,
          pay,
          need,
        }),
      "small primary",
    )}
  </div>`;
}

/** A notice up: its letters, those sent for, and taking it down. */
function noticeRow(ui: GameUi, life: Life, n: JobNotice): TemplateResult {
  const s = ui.s;
  const spec = placeSpec(s, life, n.for, n.role);
  const title = spec?.title ?? n.role;
  const waiting = n.apps.filter((a) => a.comes === undefined);
  const coming = n.apps.filter((a) => a.comes !== undefined);
  const rate = n.closed ? 0 : letterRate(s, ui.w, life, n);
  const where = (p: number) => ui.map.provinces[p]?.name ?? "afar";
  return html`<div class="cq-notice">
    <p class="small">
      <b>${title} wanted</b>, ${coins(n.pay)} a month,
      ${spec?.skills ?? "skill"} ${n.need} or better: up since
      ${formatDate(n.posted)}${n.closed
        ? " (filled)"
        : rate
          ? `; a letter every ${Math.max(1, Math.round(1 / rate))} days or so`
          : ""}.
      ${action(
        n.closed ? "Clear it" : "Take it down",
        { ok: true },
        () => void ui.cmd({ k: "notice", act: "withdraw", id: n.id }),
        "tiny quiet",
      )}
    </p>
    ${coming.length
      ? html`<ul class="cq-ship-roster">
          ${coming.map(
            (a) =>
              html`<li>
                <span class="cq-ship-who"
                  >${a.first} ${a.family}
                  <small
                    >on the way from ${where(a.from)}, due about
                    ${formatDate(a.comes!)}; ${spec?.skills ?? "skill"}
                    ${Math.floor(a.fit)}, at ${coins(a.ask)} a month</small
                  ></span
                >
              </li>`,
          )}
        </ul>`
      : nothing}
    ${waiting.length
      ? html`<ul class="cq-ship-roster hire">
          ${waiting.map((a) => {
            const check = takeCheck(s, life, n, a);
            const days = comeDays(ui.w, a.from, n.p);
            return html`<li>
              <span class="cq-ship-who"
                ><b>${a.first} ${a.family}</b>
                <small
                  >writes from ${where(a.from)} (${a.note}):
                  ${spec?.skills ?? "skill"}
                  ${Math.floor(a.fit)}${a.manner
                    ? `, ${a.manner === "hard" ? "a hard man" : a.manner === "fair" ? "a fair man" : "steady"}`
                    : ""};
                  asks ${coins(a.ask)} a month; ${days}
                  day${days === 1 ? "" : "s"} away</small
                ></span
              >
              <div class="cq-ship-ctl">
                ${action(
                  "Send for them",
                  check,
                  () =>
                    void ui.cmd({
                      k: "notice",
                      act: "take",
                      id: n.id,
                      app: a.id,
                    }),
                  "small primary",
                  `They set out at once, and are taken on at ${coins(a.ask)} a month when they arrive`,
                )}
                ${action(
                  "Decline",
                  { ok: true },
                  () =>
                    void ui.cmd({
                      k: "notice",
                      act: "decline",
                      id: n.id,
                      app: a.id,
                    }),
                  "small quiet",
                )}
              </div>
            </li>`;
          })}
        </ul>`
      : !n.closed && !coming.length
        ? html`<p class="small cq-muted">No letters yet.</p>`
        : nothing}
  </div>`;
}
