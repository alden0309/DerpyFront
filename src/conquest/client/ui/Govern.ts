// CQFAM (r27): every colony a player governs, side by side: what each has
// (its counties, its people, its treasury, what waits on you there), and
// which one the government pages below are for.

import { html, nothing, TemplateResult } from "lit";
import { governing, ruledBy } from "../../engine/LifeQueries";
import { provincesOf, settlers } from "../../engine/Queries";
import { flagFor } from "../Flags";
import { nationName } from "../Text";
import type { GameUi } from "./Context";

/** What waits on the governor in a colony: bills for assent. */
export function waitingIn(ui: GameUi, n: number): number {
  return (ui.s.power?.cabinets[n]?.bills ?? []).filter(
    (b) => b.stage === "governor",
  ).length;
}

/** A line for each colony you govern, and which the pages are for (only with more than one). */
export function governSwitch(ui: GameUi): TemplateResult | typeof nothing {
  const s = ui.s;
  const life = ui.life;
  if (!life || life.watching) return nothing;
  const all = ruledBy(s, life);
  if (all.length < 2) return nothing;
  const now = governing(s, life);
  return html`<section class="cq-section cq-govern-switch">
    <h3 class="cq-h3">Your colonies</h3>
    <p class="small cq-muted">
      You govern ${all.length}. Each keeps its own treasury, council, desk and
      laws, and each month's business comes to you from all of them. The pages
      below are for the one chosen: what you decide there is for it.
    </p>
    <div class="cq-govern-list" role="radiogroup" aria-label="Your colonies">
      ${all.map((n) => {
        const x = s.nations[n];
        const provs = provincesOf(s, n);
        const people = provs.reduce((m, p) => m + settlers(s.provinces[p]), 0);
        const wait = waitingIn(ui, n);
        return html`<button
          role="radio"
          aria-checked=${n === now}
          class="cq-govern-pick ${n === now ? "on" : ""}"
          title=${n === now
            ? "The pages below are for this one."
            : "Govern this one on the pages below."}
          @click=${() => {
            if (n !== now) void ui.cmd({ k: "govern", n });
          }}
        >
          ${flagFor(x, "cq-flag sm")}
          <span class="cq-govern-name">${nationName(x.name)}</span>
          <span class="cq-govern-facts small">
            ${provs.length} count${provs.length === 1 ? "y" : "ies"} ·
            ${Math.round(people).toLocaleString("en")} people · treasury
            ${Math.round(x.gold)}
            ${wait
              ? html` · <b>${wait} bill${wait === 1 ? "" : "s"} to sign</b>`
              : nothing}
          </span>
        </button>`;
      })}
    </div>
  </section>`;
}
