// CQFAM (r27): a child heir's guardian on the character sheet: who has the
// care of you, skipping the years to twelve, fourteen or coming of age, the
// years as they go by, and the account of them at the end.

import { html, nothing, TemplateResult } from "lit";
import { dateOf } from "../../engine/Calendar";
import { isChildLife } from "../../engine/LifeQueries";
import { ageOf } from "../../engine/Queries";
import { ADULT_AGE } from "../../engine/Rules";
import type { WardReport } from "../../engine/Types";
import {
  guardianOf,
  guardianSkill,
  guardianWords,
  skillWord,
  wardAges,
} from "../../engine/Ward";
import { bar, GameUi, more, section } from "./Context";

function cap(t: string): string {
  return t ? t[0].toUpperCase() + t.slice(1) : t;
}

/** Yourself, for a child heir: the guardian, and skipping the years. */
export function wardSection(ui: GameUi): TemplateResult | typeof nothing {
  const s = ui.s;
  const life = ui.life;
  const me = ui.me;
  if (!life || !me || life.watching) return nothing;
  const ward = life.ward;
  if (ward) {
    const total = Math.max(1, ward.until - ward.from);
    const done = Math.max(0, Math.min(1, (s.day - ward.from) / total));
    return html`<section class="cq-section cq-ward on">
      <h3 class="cq-h3">In your guardian's care</h3>
      <p>
        ${cap(guardianWords(s, life, ward.g))} has charge of you and the estate,
        ${skillWord(ward.skill)}, until you are ${ward.to}
        (${dateOf(ward.until).year}). They answer what comes, keep the books and
        see to your lessons.
      </p>
      <div class="cq-ward-years">
        <span>${dateOf(ward.from).year}</span>${bar(done, "cq-ward-bar")}<span
          >${dateOf(ward.until).year}</span
        >
      </div>
      <p class="small cq-muted">
        ${ward.choices
          ? `${ward.choices} matter${ward.choices === 1 ? "" : "s"} decided so far.`
          : "Nothing to decide yet."}
      </p>
      ${ui.solo
        ? nothing
        : html`<p class="cq-callout small cq-ward-table">
            The table keeps its own pace: the others can skip ahead without
            waiting for you, and your guardian's letters never stop them. Press
            ⏩ to ask for it too.
          </p>`}
      <div class="cq-ward-acts">
        ${ui.skip && !ui.skipOn && !ui.skipAsked
          ? html`<button class="cq-btn primary" @click=${() => ui.skip!()}>
              ${ui.solo ? "Carry on skipping" : "Ask to skip ahead"}
            </button>`
          : nothing}
        <button
          class="cq-btn"
          title="Your guardian's charge ends now; you answer your own letters again."
          @click=${() => void ui.cmd({ k: "ward", act: "stop" })}
        >
          Take charge yourself
        </button>
      </div>
    </section>`;
  }
  if (!isChildLife(s, life)) return nothing;
  const gd = guardianOf(s, life);
  if (!gd) return nothing;
  const ages = wardAges(s, life);
  const age = ageOf(s, me);
  return html`<section class="cq-section cq-ward">
    <h3 class="cq-h3">Your guardian</h3>
    <p>
      A child of ${age}: you can't work, marry or hold office until
      ${ADULT_AGE}, but you can learn: study, pray, listen, and visit. Until
      then ${guardianWords(s, life, gd)} has the care of you and the estate
      (${skillWord(guardianSkill(s, gd))}).
    </p>
    <p class="small cq-muted">
      Leave things in their hands and the years go by quickly: they answer
      letters as they see fit, keep the books and see to your lessons, and you
      get an account of it all at the end. You can take charge again at any
      time.
    </p>
    <div class="cq-ward-acts">
      ${ages.map((a) =>
        a === ADULT_AGE
          ? html`<button
              class="cq-btn primary"
              @click=${() => void ui.cmd({ k: "ward", act: "start", to: a })}
            >
              Skip to coming of age (${a})
            </button>`
          : html`<button
              class="cq-btn"
              @click=${() => void ui.cmd({ k: "ward", act: "start", to: a })}
            >
              Skip to ${a}
            </button>`,
      )}
    </div>
    ${ui.solo
      ? nothing
      : html`<p class="small cq-muted">
          At a shared table the clock is everyone's: your guardian runs things
          at the table's pace, and the others can skip ahead without you.
        </p>`}
  </section>`;
}

function reportBody(r: WardReport): TemplateResult {
  return html`<p class="cq-ward-who">${r.guardian}</p>
    ${r.sections.map(
      (x) =>
        html`<div class="cq-ward-part ${x.key === "undo" ? "undo" : ""}">
          <h4>${x.title}</h4>
          <ul>
            ${x.lines.map((l) => html`<li>${l}</li>`)}
          </ul>
        </div>`,
    )}`;
}

/** Yourself: the account of the years in the guardian's care, until it's put away. */
export function wardReportCard(ui: GameUi): TemplateResult | typeof nothing {
  const r = ui.life?.wardReport;
  if (!r || r.seen) return nothing;
  return html`<section class="cq-section cq-ward-report">
    <h3 class="cq-h3">
      ${r.early
        ? `The years in your guardian's care (to ${r.age})`
        : r.age >= ADULT_AGE
          ? "Come of age"
          : `The years to ${r.age}`}
    </h3>
    ${reportBody(r)}
    <button
      class="cq-btn"
      @click=${() => void ui.cmd({ k: "ward", act: "seen" })}
    >
      Put it away
    </button>
    <span class="small cq-muted"> (It's kept on the Family page.)</span>
  </section>`;
}

/** Family: the last account of a guardian's years, kept. */
export function wardReportKept(ui: GameUi): TemplateResult | typeof nothing {
  const r = ui.life?.wardReport;
  if (!r) return nothing;
  return section(
    "Growing up",
    more(
      `${dateOf(r.from).year} to ${dateOf(r.until).year}: in a guardian's care`,
      reportBody(r),
    ),
  );
}
