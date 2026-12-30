// DTD: Derp Theft Dorpu on the Derp Land home: a wide sunset card under
// Mr. Based's. Its name and "Coming soon" for everyone, except the account
// that may play, for whom it's the way in. Nothing of the game's map or
// story is in here: only its name, a line and the art.

import { html, LitElement, nothing, TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { DERPY_ACCOUNT_EVENT } from "../derpland/Account";
import * as DorpuApi from "../dorpu/client/Api";
import { sunset } from "../dorpu/client/Art";
import { DORPU_TAGLINE, DORPU_TITLE } from "../dorpu/client/Teaser";
import "./dorpu-card.css";

@customElement("dl-dorpu-card")
export class DerpDorpuCard extends LitElement {
  @state() private play = false;

  createRenderRoot() {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener(DERPY_ACCOUNT_EVENT, this.refresh);
    this.refresh();
  }

  disconnectedCallback(): void {
    window.removeEventListener(DERPY_ACCOUNT_EVENT, this.refresh);
    super.disconnectedCallback();
  }

  private refresh = () => {
    void DorpuApi.access().then((a) => (this.play = a.play));
  };

  render(): TemplateResult {
    return html`<a class="dl-dorpu ${this.play ? "open" : ""}" href="/dorpu">
      <span class="dl-dorpu-art">${sunset()}</span>
      <span class="dl-dorpu-body">
        <span class="dl-dorpu-stamp"
          >${this.play ? "Early access" : "Coming soon"}</span
        >
        <span class="dl-dorpu-title">${DORPU_TITLE}</span>
        <span class="dl-dorpu-line">${DORPU_TAGLINE}</span>
        ${this.play
          ? html`<span class="dl-dorpu-cta">Play Derp Theft Dorpu</span>`
          : nothing}
      </span>
    </a>`;
  }
}
