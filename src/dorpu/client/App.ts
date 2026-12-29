// DTD: Derp Theft Dorpu's page. Asks the server who may play: everyone else
// sees Coming Soon (the name, a line, and no way in). The owner gets the
// title screen: play alone, start a room for friends, or join one by its
// code. The 3D game itself is loaded only then.

import { html, LitElement, nothing, svg, TemplateResult, type SVGTemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { DERPY_ACCOUNT_EVENT, derpyToken } from "../../derpland/Account";
import "../../derpland/DerpBar";
import { ROOM_CODE_RE } from "../engine/Protocol";
import type { WorldData } from "../engine/WorldData";
import * as Api from "./Api";
import type { GameHandle } from "./game/Game";
import { loadSettings, saveSettings, type Settings } from "./Settings";
import { DORPU_TAGLINE, DORPU_TITLE } from "./Teaser";

type Screen = "loading" | "soon" | "title" | "settings" | "starting" | "play" | "broken";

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
            <button class="dp-btn" @click=${() => (this.screen = "title")}>Back</button>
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
            <button class="dp-btn primary big" @click=${() => void this.play("new")}>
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
                @input=${(e: InputEvent) => (this.code = (e.target as HTMLInputElement).value.toUpperCase().trim())}
              />
              <button class="dp-btn" ?disabled=${!okCode}>Join</button>
            </form>
            <button class="dp-btn ghost" @click=${() => (this.screen = "settings")}>Settings</button>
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
        <button class="dp-btn" @click=${() => (this.screen = "title")}>Done</button>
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
      <span>Blood<small>Hits and falls show blood. Off: none at all.</small></span>
      <input type="checkbox" .checked=${s.blood} @change=${(e: Event) => set("blood", (e.target as HTMLInputElement).checked)} />
    </label>
    <label class="dp-row">
      <span>Mouse sensitivity</span>
      <input type="range" min="0.3" max="2.5" step="0.1" .value=${String(s.sensitivity)} @input=${(e: Event) => set("sensitivity", Number((e.target as HTMLInputElement).value))} />
    </label>
    <label class="dp-row">
      <span>Invert mouse Y</span>
      <input type="checkbox" .checked=${s.invertY} @change=${(e: Event) => set("invertY", (e.target as HTMLInputElement).checked)} />
    </label>
    <label class="dp-row">
      <span>Graphics<small>Low turns off shadows and renders at a lower resolution.</small></span>
      <select @change=${(e: Event) => set("quality", (e.target as HTMLSelectElement).value as Settings["quality"])}>
        <option value="high" ?selected=${s.quality === "high"}>High</option>
        <option value="low" ?selected=${s.quality === "low"}>Low</option>
      </select>
    </label>
    <label class="dp-row">
      <span>Volume</span>
      <input type="range" min="0" max="1" step="0.05" .value=${String(s.volume)} @input=${(e: Event) => set("volume", Number((e.target as HTMLInputElement).value))} />
    </label>
  </div>`;
}

/** The title's art: a Florida sunset over a lake, palms, a wheel, I-4. */
function sunset(): TemplateResult {
  return html`<div class="dp-art" aria-hidden="true">
    <svg viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="dp-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#1b1030" />
          <stop offset="0.38" stop-color="#5a1f5c" />
          <stop offset="0.62" stop-color="#e2547a" />
          <stop offset="0.8" stop-color="#ff9a5a" />
          <stop offset="1" stop-color="#ffd27a" />
        </linearGradient>
        <linearGradient id="dp-lake" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#ff8d6a" />
          <stop offset="1" stop-color="#3a1840" />
        </linearGradient>
      </defs>
      <rect width="1200" height="700" fill="url(#dp-sky)" />
      <circle cx="760" cy="455" r="120" fill="#ffd98a" opacity="0.95" />
      ${[0, 1, 2, 3, 4].map(
        (i) => svg`<rect x="600" y=${432 + i * 16} width="320" height=${4 + i} fill="#e2547a" opacity="0.85" />`,
      )}
      <g fill="#24102e">
        <rect x="120" y="330" width="38" height="190" />
        <rect x="168" y="290" width="54" height="230" />
        <rect x="232" y="360" width="30" height="160" />
        <rect x="272" y="250" width="46" height="270" />
        <polygon points="272,250 295,214 318,250" />
        <rect x="330" y="310" width="40" height="210" />
        <rect x="380" y="380" width="60" height="140" />
        <circle cx="1010" cy="380" r="110" fill="none" stroke="#24102e" stroke-width="7" />
        ${Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return svg`<line x1="1010" y1="380" x2=${1010 + Math.cos(a) * 110} y2=${380 + Math.sin(a) * 110} stroke="#24102e" stroke-width="3" />
            <rect x=${1002 + Math.cos(a) * 110} y=${374 + Math.sin(a) * 110} width="16" height="13" rx="3" />`;
        })}
        <polygon points="990,520 1010,380 1030,520" />
        <rect x="0" y="505" width="1200" height="16" />
        ${[40, 160, 320, 480, 640, 800, 960, 1120].map((x) => svg`<rect x=${x} y="521" width="14" height="40" />`)}
      </g>
      <rect y="561" width="1200" height="139" fill="url(#dp-lake)" />
      ${palm(70, 700, 1.15)} ${palm(520, 700, 0.9)} ${palm(1150, 700, 1.3)} ${palm(860, 700, 0.7)}
    </svg>
  </div>`;
}

function palm(x: number, y: number, s: number): SVGTemplateResult {
  const top = y - 330 * s;
  const fronds = [-2.6, -2.1, -1.5, -0.9, -0.4, 0.15];
  return svg`<g fill="#160a1c" stroke="#160a1c">
    <path d="M${x} ${y} Q ${x + 30 * s} ${y - 170 * s} ${x + 12 * s} ${top}" fill="none" stroke-width=${14 * s} stroke-linecap="round" />
    ${fronds.map((a) => {
      const ex = x + 12 * s + Math.cos(a) * 130 * s;
      const ey = top + Math.sin(a) * 60 * s + 40 * s;
      return svg`<path d="M${x + 12 * s} ${top} Q ${(x + 12 * s + ex) / 2} ${top - 40 * s} ${ex} ${ey}" fill="none" stroke-width=${9 * s} stroke-linecap="round" />`;
    })}
  </g>`;
}
