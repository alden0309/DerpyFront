// DTD: the heads-up display, plain DOM over the canvas: the minimap (a
// pre-drawn map of the whole city, turned with the camera), the money, the
// clock and the humidity (it's Florida: always high), the wanted stars, the
// weapon, health, speed, prompts and the big map with its GPS.

import type { RoutePlan } from "../../engine/Route";
import type { World } from "../../engine/World";
import { ROAD_SPEC } from "../../engine/WorldData";
import "./hud.css";

export interface Blip {
  x: number;
  y: number;
  kind: "player" | "friend" | "cop" | "target" | "giver" | "shop" | "waypoint";
  label?: string;
  heading?: number;
}

export interface HudState {
  x: number;
  y: number;
  heading: number;
  camYaw: number;
  money: number;
  hp: number;
  stars: number;
  /** Stars flashing: they're looking for you but can't see you. */
  starsFlash: boolean;
  weapon: string;
  ammo: string;
  clock: string;
  humidity: number;
  speedMph: number | null;
  driving: boolean;
  prompt: string;
  aiming: boolean;
  blips: Blip[];
  route: RoutePlan | null;
  storm: boolean;
}

const MAP_SCALE = 2.5; // metres per map pixel

export class Hud {
  readonly el: HTMLDivElement;
  private readonly mini: HTMLCanvasElement;
  private readonly mctx: CanvasRenderingContext2D;
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
  };
  private readonly big: HTMLDivElement;
  private readonly bigCanvas: HTMLCanvasElement;
  private readonly parts: Record<string, HTMLElement> = {};
  private readonly last: Record<string, string> = {};
  private bannerTimer = 0;
  private toastTimer = 0;
  private lastPlace = "";
  bigOpen = false;
  /** Where the player clicked on the big map. */
  onWaypoint: ((x: number, y: number) => void) | null = null;
  private lastState: HudState | null = null;

  constructor(
    host: HTMLElement,
    private readonly world: World,
  ) {
    this.el = document.createElement("div");
    this.el.className = "dh";
    this.el.innerHTML = `
      <div class="dh-mini-wrap"><canvas class="dh-mini" width="440" height="440"></canvas>
        <div class="dh-bars"><div class="dh-hp"><i></i></div></div>
      </div>
      <div class="dh-top">
        <div class="dh-clock"><span class="dh-time"></span><span class="dh-hum"></span></div>
        <div class="dh-money"></div>
        <div class="dh-stars"></div>
        <div class="dh-weapon"><span class="dh-wname"></span><span class="dh-ammo"></span></div>
      </div>
      <div class="dh-banner"><div class="dh-district"></div><div class="dh-street"></div></div>
      <div class="dh-prompt"></div>
      <div class="dh-speed"></div>
      <div class="dh-toast"></div>
      <div class="dh-cross"></div>
      <div class="dh-center"></div>
      <div class="dh-big"><canvas></canvas><div class="dh-big-help">Click to set a waypoint · M to close</div></div>
    `;
    host.appendChild(this.el);
    for (const k of [
      "time",
      "hum",
      "money",
      "stars",
      "wname",
      "ammo",
      "district",
      "street",
      "prompt",
      "speed",
      "toast",
      "cross",
      "center",
      "banner",
    ]) {
      this.parts[k] = this.el.querySelector(`.dh-${k}`)!;
    }
    this.parts.hp = this.el.querySelector(".dh-hp i")!;
    this.mini = this.el.querySelector(".dh-mini")!;
    this.mctx = this.mini.getContext("2d")!;
    this.big = this.el.querySelector(".dh-big")!;
    this.bigCanvas = this.big.querySelector("canvas")!;
    const b = world.data.bounds;
    this.bounds = {
      minX: b.minX - 100,
      minY: b.minY - 100,
      maxX: b.maxX + 100,
      maxY: b.maxY + 100,
    };
    this.mapCanvas = this.drawMap();
    this.bigCanvas.addEventListener("click", (e) => {
      const r = this.bigCanvas.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width;
      const fy = (e.clientY - r.top) / r.height;
      const x = this.bounds.minX + fx * (this.bounds.maxX - this.bounds.minX);
      const y = this.bounds.maxY - fy * (this.bounds.maxY - this.bounds.minY);
      this.onWaypoint?.(x, y);
      if (this.lastState) this.drawBig(this.lastState);
    });
  }

  /** The whole city, drawn once: ground, lakes, roads, buildings. */
  private drawMap(): HTMLCanvasElement {
    const b = this.bounds;
    const c = document.createElement("canvas");
    c.width = Math.ceil((b.maxX - b.minX) / MAP_SCALE);
    c.height = Math.ceil((b.maxY - b.minY) / MAP_SCALE);
    const g = c.getContext("2d")!;
    const X = (x: number) => (x - b.minX) / MAP_SCALE;
    const Y = (y: number) => (b.maxY - y) / MAP_SCALE;
    const d = this.world.data;
    g.fillStyle = "#24331f";
    g.fillRect(0, 0, c.width, c.height);
    const poly = (p: ArrayLike<number>) => {
      g.beginPath();
      for (let i = 0; i < p.length; i += 2) {
        if (i) g.lineTo(X(p[i]), Y(p[i + 1]));
        else g.moveTo(X(p[i]), Y(p[i + 1]));
      }
      g.closePath();
    };
    poly(d.edge);
    g.fillStyle = "#5d7346";
    g.fill();
    const park = d.districts.find((x) => x.id === "wonderwhelm");
    if (park) {
      poly(park.p);
      g.fillStyle = "#b9968f";
      g.fill();
    }
    g.fillStyle = "#3f88c5";
    for (const w of d.water) {
      poly(w.p);
      g.fill();
    }
    // buildings
    g.fillStyle = "#8d8a80";
    const L = d.lots;
    for (let i = 0; i < L.length; i += 7) {
      const a = L[i + 4] / 1000;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const w = L[i + 2] / 2;
      const h = L[i + 3] / 2;
      g.beginPath();
      [
        [-w, -h],
        [w, -h],
        [w, h],
        [-w, h],
      ].forEach(([u, v], k) => {
        const x = X(L[i] + u * ca - v * sa);
        const y = Y(L[i + 1] + u * sa + v * ca);
        if (k) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.closePath();
      g.fill();
    }
    // roads, wider ones on top
    g.lineCap = "round";
    g.lineJoin = "round";
    for (const kind of ["st", "art", "ramp", "hwy"] as const) {
      for (const pass of [0, 1]) {
        g.strokeStyle = pass
          ? kind === "hwy"
            ? "#f2c14e"
            : kind === "art"
              ? "#f4f1ea"
              : "#dcd7cc"
          : "#1d1d1d";
        for (const e of this.world.edges) {
          if (e.kind !== kind) continue;
          g.lineWidth = ROAD_SPEC[kind].width / MAP_SCALE + (pass ? 0 : 2);
          g.beginPath();
          for (let i = 0; i < e.pts.length; i += 2) {
            if (i) g.lineTo(X(e.pts[i]), Y(e.pts[i + 1]));
            else g.moveTo(X(e.pts[i]), Y(e.pts[i + 1]));
          }
          g.stroke();
        }
      }
    }
    return c;
  }

  private set(k: string, v: string, html = false): void {
    if (this.last[k] === v) return;
    this.last[k] = v;
    if (html) this.parts[k].innerHTML = v;
    else this.parts[k].textContent = v;
  }

  /** "You are here": the district and the street, when they change. */
  place(district: string, street: string): void {
    const key = `${district}|${street}`;
    if (key === this.lastPlace) return;
    const districtChanged = district !== this.lastPlace.split("|")[0];
    this.lastPlace = key;
    this.set("district", districtChanged ? district : "");
    this.set("street", street);
    this.parts.banner.classList.add("show");
    this.bannerTimer = districtChanged ? 4 : 2.5;
  }

  /** While talking (or in a cutscene): the street banner keeps out of the way. */
  quiet(on: boolean, cinema = false): void {
    this.el.classList.toggle("quiet", on);
    // a cutscene: no HUD at all
    this.el.classList.toggle("cinema", cinema);
  }

  toast(text: string, seconds = 3): void {
    this.parts.toast.textContent = text;
    this.parts.toast.classList.add("show");
    this.toastTimer = seconds;
  }

  /** A big message in the middle (downed, busted...), or "" to clear. */
  center(html: string): void {
    this.set("center", html, true);
    this.parts.center.classList.toggle("show", html !== "");
  }

  update(s: HudState, dt: number): void {
    this.lastState = s;
    this.set("time", s.clock);
    this.set("hum", `${s.storm ? "⛈" : "☀"} ${s.humidity}% humidity`);
    this.set("money", `$${Math.floor(s.money).toLocaleString("en-US")}`);
    const stars = Array.from(
      { length: 5 },
      (_, i) => `<b class="${i < s.stars ? "on" : ""}">★</b>`,
    ).join("");
    this.set("stars", stars, true);
    this.parts.stars.classList.toggle("flash", s.starsFlash && s.stars > 0);
    this.parts.stars.classList.toggle("hide", s.stars === 0);
    this.set("wname", s.weapon);
    this.set("ammo", s.ammo);
    (this.parts.hp as HTMLElement).style.width =
      `${Math.max(0, Math.min(100, s.hp))}%`;
    this.set(
      "speed",
      s.speedMph === null ? "" : `${Math.round(s.speedMph)}<small>mph</small>`,
      true,
    );
    this.parts.speed.classList.toggle("show", s.speedMph !== null);
    this.set("prompt", s.prompt, true);
    this.parts.prompt.classList.toggle("show", s.prompt !== "");
    this.parts.cross.classList.toggle("show", s.aiming);
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.parts.banner.classList.remove("show");
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.parts.toast.classList.remove("show");
    }
    this.drawMini(s);
    if (this.bigOpen) this.drawBig(s);
  }

  private drawMini(s: HudState): void {
    const g = this.mctx;
    const W = this.mini.width;
    const zoom = s.driving
      ? 0.75 + Math.min(1, (s.speedMph ?? 0) / 80) * 0.6
      : 0.5; // map px per screen px
    g.save();
    g.clearRect(0, 0, W, W);
    g.beginPath();
    g.arc(W / 2, W / 2, W / 2 - 4, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = "#24331f";
    g.fillRect(0, 0, W, W);
    g.translate(W / 2, W / 2);
    g.rotate(s.camYaw - Math.PI / 2);
    const k = 1 / zoom;
    const mx = (s.x - this.bounds.minX) / MAP_SCALE;
    const my = (this.bounds.maxY - s.y) / MAP_SCALE;
    g.scale(k, k);
    g.drawImage(this.mapCanvas, -mx, -my);
    // the GPS line
    if (s.route && s.route.pts.length >= 4) {
      g.strokeStyle = "#d45de8";
      g.lineWidth = 6 * zoom * 1.6;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      const p = s.route.pts;
      for (let i = 0; i < p.length; i += 2) {
        const x = (p[i] - this.bounds.minX) / MAP_SCALE - mx;
        const y = (this.bounds.maxY - p[i + 1]) / MAP_SCALE - my;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    }
    // blips (kept upright)
    for (const b of s.blips) {
      let x = (b.x - this.bounds.minX) / MAP_SCALE - mx;
      let y = (this.bounds.maxY - b.y) / MAP_SCALE - my;
      const r = Math.hypot(x, y) / zoom;
      const edge = W / 2 - 18;
      if (r > edge) {
        x *= edge / r;
        y *= edge / r;
      }
      blip(g, x, y, b, zoom, s.camYaw);
    }
    g.restore();
    // you
    g.save();
    g.translate(W / 2, W / 2);
    g.rotate(s.camYaw - s.heading);
    g.fillStyle = "#fff";
    g.strokeStyle = "#1b1030";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, -16);
    g.lineTo(11, 12);
    g.lineTo(0, 6);
    g.lineTo(-11, 12);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    // north
    const na = s.camYaw - Math.PI / 2;
    const nx = W / 2 + Math.sin(-na) * (W / 2 - 18);
    const ny = W / 2 - Math.cos(-na) * (W / 2 - 18);
    g.fillStyle = "#fff4e6";
    g.font = "bold 22px Archivo Variable, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("N", nx, ny);
  }

  toggleBig(open = !this.bigOpen): void {
    this.bigOpen = open;
    this.big.classList.toggle("show", open);
    if (open && this.lastState) this.drawBig(this.lastState);
  }

  private drawBig(s: HudState): void {
    const c = this.bigCanvas;
    const r = this.big.getBoundingClientRect();
    const aspect = this.mapCanvas.width / this.mapCanvas.height;
    let h = r.height * 0.92;
    let w = h * aspect;
    if (w > r.width * 0.96) {
      w = r.width * 0.96;
      h = w / aspect;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(w * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    }
    const g = c.getContext("2d")!;
    const k = c.width / this.mapCanvas.width;
    g.drawImage(this.mapCanvas, 0, 0, c.width, c.height);
    const P = (x: number, y: number): [number, number] => [
      ((x - this.bounds.minX) / MAP_SCALE) * k,
      ((this.bounds.maxY - y) / MAP_SCALE) * k,
    ];
    // district names
    g.font = `bold ${Math.round(13 * dpr)}px Archivo Variable, sans-serif`;
    g.textAlign = "center";
    for (const d of this.world.data.districts) {
      const [x, y] = P(d.x, d.y);
      g.lineWidth = 4 * dpr;
      g.strokeStyle = "rgba(20,10,30,0.8)";
      g.strokeText(d.name.toUpperCase(), x, y);
      g.fillStyle = "#fff4e6";
      g.fillText(d.name.toUpperCase(), x, y);
    }
    if (s.route && s.route.pts.length >= 4) {
      g.strokeStyle = "#d45de8";
      g.lineWidth = 3 * dpr;
      g.beginPath();
      for (let i = 0; i < s.route.pts.length; i += 2) {
        const [x, y] = P(s.route.pts[i], s.route.pts[i + 1]);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    }
    for (const b of s.blips) {
      const [x, y] = P(b.x, b.y);
      blip(g, x, y, b, 1 / dpr, Math.PI / 2);
    }
    const [px, py] = P(s.x, s.y);
    g.save();
    g.translate(px, py);
    g.rotate(Math.PI / 2 - s.heading);
    g.fillStyle = "#fff";
    g.strokeStyle = "#1b1030";
    g.lineWidth = 2 * dpr;
    g.beginPath();
    g.moveTo(0, -9 * dpr);
    g.lineTo(6 * dpr, 7 * dpr);
    g.lineTo(-6 * dpr, 7 * dpr);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }

  dispose(): void {
    this.el.remove();
  }
}

const BLIP_COLORS: Record<Blip["kind"], string> = {
  player: "#ffffff",
  friend: "#3fe0d0",
  cop: "#4d7cff",
  target: "#ffd27a",
  giver: "#ff8d6a",
  shop: "#7bd389",
  waypoint: "#d45de8",
};

function blip(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  b: Blip,
  zoom: number,
  camYaw: number,
): void {
  g.save();
  g.translate(x, y);
  g.rotate(-(camYaw - Math.PI / 2));
  const s = zoom * 2;
  g.fillStyle = BLIP_COLORS[b.kind];
  g.strokeStyle = "#1b1030";
  g.lineWidth = 2 * s;
  g.beginPath();
  if (b.kind === "waypoint") {
    g.moveTo(0, -9 * s);
    g.lineTo(7 * s, 0);
    g.lineTo(0, 9 * s);
    g.lineTo(-7 * s, 0);
    g.closePath();
  } else {
    g.arc(0, 0, (b.kind === "giver" ? 8 : 6) * s, 0, Math.PI * 2);
  }
  g.fill();
  g.stroke();
  if (b.label && b.kind === "giver") {
    g.fillStyle = "#1b1030";
    g.font = `bold ${Math.round(9 * s)}px Archivo Variable, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(b.label, 0, 0.5 * s);
  }
  g.restore();
}
