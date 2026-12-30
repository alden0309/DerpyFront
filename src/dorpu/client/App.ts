// DTD: Derp Theft Dorpu's page. Asks the server who may play: everyone else
// sees Coming Soon (the name, a line, and no way in). The owner gets the
// title screen: play alone, start a room for friends, or join one by its
// code. The 3D game itself is loaded only then.

import { html, LitElement, nothing, TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { DERPY_ACCOUNT_EVENT, derpyToken } from "../../derpland/Account";
import "../../derpland/DerpBar";
import { ROOM_CODE_RE } from "../engine/Protocol";
import type { WorldData } from "../engine/WorldData";
import * as Api from "./Api";
import { sunset } from "./Art";
import type { GameHandle } from "./game/Game";
import { loadSettings, saveSettings, type Settings } from "./Settings";
import { DORPU_TAGLINE, DORPU_TITLE } from "./Teaser";

type Screen =
  | "loading"
  | "soon"
  | "title"
  | "settings"
  | "starting"
  | "play"
  | "broken";

@customElement("dorpu-app")
export class DorpuApp extends LitElement {
  @state() private screen: Screen = "loading";
  @state() private access: Api.Access = { signedIn: false, play: false };
  @state() private settings: Settings = loadSettings();
  @state() private code = "";
  @state() private status = "";
  @state() private problem = "";
  private world: WorldData | null = null;
  private game: GameHandle | null = null;

  createRenderRoot() {
    return this;
  }

  connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener(DERPY_ACCOUNT_EVENT, this.onAccount);
    const q = new URLSearchParams(location.search).get("room") ?? "";
    if (ROOM_CODE_RE.test(q.toUpperCase())) this.code = q.toUpperCase();
    void this.start();
  }

  disconnectedCallback(): void {
    window.removeEventListener(DERPY_ACCOUNT_EVENT, this.onAccount);
    super.disconnectedCallback();
  }

  private onAccount = () => {
    if (this.screen !== "play" && this.screen !== "starting") void this.start();
  };

  private async start(): Promise<void> {
    this.access = await Api.access();
    if (!this.access.play) {
      this.screen = "soon";
      document.title = `${DORPU_TITLE} · Coming soon · Derp Land`;
      return;
    }
    document.title = `${DORPU_TITLE} · Derp Land`;
    this.screen = "title";
  }

  private async play(join: "solo" | "new" | string): Promise<void> {
    this.screen = "starting";
    this.status = "Loading Orlando…";
    try {
      const [world, mod] = await Promise.all([
        this.world ? Promise.resolve(this.world) : Api.world(),
        import("./game/Game"),
      ]);
      this.world = world;
      this.status = "Building the city…";
      await this.updateComplete;
      const host = this.querySelector<HTMLElement>(".dp-stage");
      if (!host) return;
      this.screen = "play";
      await this.updateComplete;
      this.game = await mod.startGame(host, {
        world,
        settings: this.settings,
        token: derpyToken() ?? "",
        join,
        onQuit: () => this.quit(),
        onSettings: (s) => {
          this.settings = s;
          saveSettings(s);
        },
      });
    } catch (err) {
      this.problem = err instanceof Error ? err.message : String(err);
      this.screen = "broken";
    }
  }

  private quit(): void {
    this.game?.dispose();
    this.game = null;
    this.screen = "title";
    if (location.search) history.replaceState(null, "", "/dorpu");
  }

  private setSetting<K extends keyof Settings>(k: K, v: Settings[K]): void {
    this.settings = { ...this.settings, [k]: v };
    saveSettings(this.settings);
  }

  render(): TemplateResult {
    switch (this.screen) {
      case "loading":
        return html`<derp-bar page="home"></derp-bar>
          <main class="dp-page"><div class="dp-loading">Loading…</div></main>`;
      case "soon":
        return this.renderSoon();
      case "title":
        return this.renderTitle();
      case "settings":
        return this.renderSettings();
      case "starting":
      case "play":
        return html`<div class="dp-stage ${this.screen}"></div>
          ${this.screen === "starting"
            ? html`<div class="dp-starting">
                <div class="dp-wordmark small">${DORPU_TITLE}</div>
                <div class="dp-status">${this.status}</div>
              </div>`
            : nothing}`;
      case "broken":
        return html`<derp-bar page="home"></derp-bar>
          <main class="dp-page">
            <h1 class="dp-h1">Something broke</h1>
            <p class="dp-p">${this.problem}</p>
            <button class="dp-btn" @click=${() => (this.screen = "title")}>
              Back
            </button>
          </main>`;
    }
  }

  private renderSoon(): TemplateResult {
    return html`<derp-bar page="home"></derp-bar>
      <main class="dp-soon">
        ${sunset()}
        <div class="dp-soon-body">
          <div class="dp-stamp">Coming soon</div>
          <h1 class="dp-wordmark">${DORPU_TITLE}</h1>
          <p class="dp-tagline">${DORPU_TAGLINE}</p>
        </div>
      </main>`;
  }

  private renderTitle(): TemplateResult {
    const okCode = ROOM_CODE_RE.test(this.code);
    return html`<derp-bar page="home"></derp-bar>
      <main class="dp-title">
        ${sunset()}
        <div class="dp-title-body">
          <div class="dp-stamp early">Early access</div>
          <h1 class="dp-wordmark">${DORPU_TITLE}</h1>
          <p class="dp-tagline">${DORPU_TAGLINE}</p>
          <nav class="dp-menu">
            <button
              class="dp-btn primary big"
              @click=${() => void this.play("new")}
            >
              Free roam
              <small>Opens a room your friends can join</small>
            </button>
            <button class="dp-btn big" @click=${() => void this.play("solo")}>
              Play alone
              <small>Just you and Orlando</small>
            </button>
            <form
              class="dp-join"
              @submit=${(e: Event) => {
                e.preventDefault();
                if (okCode) void this.play(this.code);
              }}
            >
              <input
                class="dp-input"
                maxlength="5"
                placeholder="Room code"
                aria-label="Room code"
                .value=${this.code}
                @input=${(e: InputEvent) =>
                  (this.code = (e.target as HTMLInputElement).value
                    .toUpperCase()
                    .trim())}
              />
              <button class="dp-btn" ?disabled=${!okCode}>Join</button>
            </form>
            <button
              class="dp-btn ghost"
              @click=${() => (this.screen = "settings")}
            >
              Settings
            </button>
          </nav>
        </div>
      </main>`;
  }

  private renderSettings(): TemplateResult {
    const s = this.settings;
    return html`<derp-bar page="home"></derp-bar>
      <main class="dp-page">
        <h1 class="dp-h1">Settings</h1>
        ${settingsForm(s, (k, v) => this.setSetting(k, v))}
        <button class="dp-btn" @click=${() => (this.screen = "title")}>
          Done
        </button>
      </main>`;
  }
}

/** The settings, as a form (the title screen's and the pause menu's). */
export function settingsForm(
  s: Settings,
  set: <K extends keyof Settings>(k: K, v: Settings[K]) => void,
): TemplateResult {
  return html`<div class="dp-settings">
    <label class="dp-row">
      <span
        >Blood<small>Hits and falls show blood. Off: none at all.</small></span
      >
      <input
        type="checkbox"
        .checked=${s.blood}
        @change=${(e: Event) =>
          set("blood", (e.target as HTMLInputElement).checked)}
      />
    </label>
    <label class="dp-row">
      <span>Mouse sensitivity</span>
      <input
        type="range"
        min="0.3"
        max="2.5"
        step="0.1"
        .value=${String(s.sensitivity)}
        @input=${(e: Event) =>
          set("sensitivity", Number((e.target as HTMLInputElement).value))}
      />
    </label>
    <label class="dp-row">
      <span>Invert mouse Y</span>
      <input
        type="checkbox"
        .checked=${s.invertY}
        @change=${(e: Event) =>
          set("invertY", (e.target as HTMLInputElement).checked)}
      />
    </label>
    <label class="dp-row">
      <span
        >Graphics<small
          >Auto picks one for your graphics card. Low drops shadows and effects
          for speed; High adds contact shadows and sharper sun shadows. Applies
          the next time you enter the city.</small
        ></span
      >
      <select
        @change=${(e: Event) =>
          set(
            "quality",
            (e.target as HTMLSelectElement).value as Settings["quality"],
          )}
      >
        <option value="auto" ?selected=${s.quality === "auto"}>Auto</option>
        <option value="high" ?selected=${s.quality === "high"}>High</option>
        <option value="medium" ?selected=${s.quality === "medium"}>
          Medium
        </option>
        <option value="low" ?selected=${s.quality === "low"}>Low</option>
      </select>
    </label>
    <label class="dp-row">
      <span>Volume</span>
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        .value=${String(s.volume)}
        @input=${(e: Event) =>
          set("volume", Number((e.target as HTMLInputElement).value))}
      />
    </label>
  </div>`;
}
