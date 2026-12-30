// DTD: Bongo River Golf: an explorer-themed mini golf on I-Drive (a fake
// mountain, a waterfall, a cave, a rope bridge, a pond of baby gators you
// can feed). Eighteen holes with a real putting game: turn to aim, hold
// the mouse to set the power, let go to putt. Play alone, with friends
// (best ball: the team keeps everyone's best score on each hole) or against
// them (lowest total wins); the best rounds go on the course's board.

import * as THREE from "three";
import {
  buildHole,
  coursePar,
  MAX_STROKES,
  moving,
  newBall,
  putt,
  roundScores,
  stepBall,
  toPar,
  type Ball,
  type CourseDef,
  type GolfMode,
  type Hole,
} from "../../engine/Golf";
import type { DorpuEvent } from "../../engine/Protocol";
import type { PoiDef } from "../../engine/WorldData";
import { toV3 } from "./Three";

export interface GolfHost {
  poi: PoiDef;
  scene: THREE.Scene;
  hud: { toast(text: string, s?: number): void };
  el: HTMLElement;
  money(): number;
  pay(n: number): void;
  send(e: DorpuEvent): void;
  pid(): number;
  names(): Map<number, string>;
  submit(
    strokes: number,
    mode: GolfMode,
  ): Promise<{
    board: { name: string; strokes: number }[];
    best: number | null;
  } | null>;
}

const GREEN_Y = 0.16;
const FEE = 8;

export class GolfGame {
  private readonly holes: Hole[];
  private readonly root = new THREE.Group();
  private readonly ball: THREE.Mesh;
  private readonly aimLine: THREE.Mesh;
  private readonly others: THREE.InstancedMesh;
  private readonly gators: THREE.Group[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly card: HTMLDivElement;
  // the round
  active = false;
  mode: GolfMode = "solo";
  hole = 0;
  private b: Ball | null = null;
  private strokes = 0;
  aim = 0;
  private charging = false;
  private power = 0;
  private powerDir = 1;
  private holeDone = 0;
  /** The final card stays up until then. */
  private cardUntil = 0;
  private debugHold = false;
  readonly scores = new Map<number, number[]>();
  private food: { x: number; y: number; t: number } | null = null;
  /** A friend's round you could join: who and how. */
  invite: { from: number; mode: GolfMode; until: number } | null = null;
  /** Others' balls, by player: hole, course-frame x, y. */
  private readonly remoteBalls = new Map<
    number,
    { hole: number; x: number; y: number; t: number }
  >();

  constructor(
    private readonly host: GolfHost,
    readonly course: CourseDef,
    shadows: boolean,
  ) {
    this.holes = course.holes.map(buildHole);
    const p = host.poi;
    this.root.position.set(p.x, 0, -p.y);
    this.root.rotation.y = p.rot;
    host.scene.add(this.root);
    this.build(shadows);
    const ballMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
    });
    const ballGeo = new THREE.SphereGeometry(0.06, 12, 8);
    this.mats.push(ballMat);
    this.geos.push(ballGeo);
    this.ball = new THREE.Mesh(ballGeo, ballMat);
    this.ball.castShadow = shadows;
    this.ball.visible = false;
    this.root.add(this.ball);
    const aimMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.85,
    });
    const aimGeo = new THREE.BoxGeometry(1, 0.01, 0.05).translate(0.5, 0, 0);
    this.mats.push(aimMat);
    this.geos.push(aimGeo);
    this.aimLine = new THREE.Mesh(aimGeo, aimMat);
    this.aimLine.visible = false;
    this.root.add(this.aimLine);
    const otherMat = new THREE.MeshStandardMaterial({
      color: 0x3fe0d0,
      roughness: 0.3,
    });
    this.mats.push(otherMat);
    this.others = new THREE.InstancedMesh(ballGeo, otherMat, 16);
    this.others.count = 0;
    this.others.frustumCulled = false;
    this.root.add(this.others);
    this.card = document.createElement("div");
    this.card.className = "dp-golf";
    host.el.appendChild(this.card);
  }

  /** Course frame (u, v) to the world's x, y. */
  toWorld(u: number, v: number): { x: number; y: number } {
    const c = Math.cos(this.host.poi.rot);
    const s = Math.sin(this.host.poi.rot);
    return {
      x: this.host.poi.x + u * c - v * s,
      y: this.host.poi.y + u * s + v * c,
    };
  }

  /** The world's x, y to the course frame. */
  toCourse(x: number, y: number): { u: number; v: number } {
    const c = Math.cos(this.host.poi.rot);
    const s = Math.sin(this.host.poi.rot);
    const dx = x - this.host.poi.x;
    const dy = y - this.host.poi.y;
    return { u: dx * c + dy * s, v: -dx * s + dy * c };
  }

  /** In the course's frame, game metres: three's local (u, height, -v). */
  private v3(u: number, v: number, h: number): THREE.Vector3 {
    return new THREE.Vector3(u, h, -v);
  }

  private build(shadows: boolean): void {
    const felt = new THREE.MeshStandardMaterial({
      color: 0x2fa84f,
      roughness: 0.95,
    });
    const rail = new THREE.MeshStandardMaterial({
      color: 0x8a5a33,
      roughness: 0.8,
    });
    const rock = new THREE.MeshStandardMaterial({
      color: 0x8c8172,
      roughness: 1,
      flatShading: true,
    });
    const water = new THREE.MeshStandardMaterial({
      color: 0x3b9fd1,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.85,
    });
    const cupMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0xff8d6a,
      side: THREE.DoubleSide,
    });
    const pole = new THREE.MeshStandardMaterial({ color: 0xf4f1ea });
    const teeMat = new THREE.MeshStandardMaterial({ color: 0x1f7a3a });
    const wood = new THREE.MeshStandardMaterial({
      color: 0x6b4a2b,
      roughness: 0.9,
    });
    const stone = new THREE.MeshStandardMaterial({
      color: 0x77705f,
      roughness: 1,
      flatShading: true,
    });
    this.mats.push(
      felt,
      rail,
      rock,
      water,
      cupMat,
      flagMat,
      pole,
      teeMat,
      wood,
      stone,
    );
    const add = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => {
      this.geos.push(g);
      const o = new THREE.Mesh(g, m);
      o.castShadow = shadows && cast;
      o.receiveShadow = shadows;
      this.root.add(o);
      return o;
    };
    for (const h of this.holes) {
      const d = h.def;
      // the green: a ribbon along the lane
      const pos: number[] = [];
      const idx: number[] = [];
      const n = d.path.length / 2;
      // walls give the lane's two sides: rebuild them in order
      const left: THREE.Vector3[] = [];
      const right: THREE.Vector3[] = [];
      for (let i = 0; i < n - 1; i++) {
        const wl = h.walls[i * 2];
        const wr = h.walls[i * 2 + 1];
        if (i === 0) {
          left.push(this.v3(wl.ax, wl.ay, GREEN_Y));
          right.push(this.v3(wr.ax, wr.ay, GREEN_Y));
        }
        left.push(this.v3(wl.bx, wl.by, GREEN_Y));
        right.push(this.v3(wr.bx, wr.by, GREEN_Y));
      }
      for (let i = 0; i < left.length; i++) {
        pos.push(
          left[i].x,
          left[i].y,
          left[i].z,
          right[i].x,
          right[i].y,
          right[i].z,
        );
        if (i > 0) {
          const a = (i - 1) * 2;
          idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      // ribbons may wind either way: face them up
      const nrm = g.getAttribute("normal");
      for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
      const green = add(
        g,
        new THREE.MeshStandardMaterial({
          color: 0x2fa84f,
          roughness: 0.95,
          side: THREE.DoubleSide,
        }),
        false,
      );
      this.mats.push(green.material as THREE.Material);
      // rails
      for (const w of h.walls) {
        const len = Math.hypot(w.bx - w.ax, w.by - w.ay);
        const r = add(new THREE.BoxGeometry(len + 0.1, 0.18, 0.1), rail);
        r.position.copy(
          this.v3((w.ax + w.bx) / 2, (w.ay + w.by) / 2, GREEN_Y + 0.09),
        );
        r.rotation.y = Math.atan2(w.by - w.ay, w.bx - w.ax);
      }
      for (const rk of d.rocks ?? []) {
        const o = add(new THREE.DodecahedronGeometry(rk[2], 0), rock);
        o.position.copy(this.v3(rk[0], rk[1], GREEN_Y + rk[2] * 0.6));
      }
      for (const wt of d.water ?? []) {
        const o = add(
          new THREE.CircleGeometry(wt[2], 20).rotateX(-Math.PI / 2),
          water,
          false,
        );
        o.position.copy(this.v3(wt[0], wt[1], GREEN_Y + 0.01));
      }
      // the cup, its flag; the tee mat
      const cup = add(
        new THREE.CircleGeometry(0.14, 16).rotateX(-Math.PI / 2),
        cupMat,
        false,
      );
      cup.position.copy(this.v3(h.cup.x, h.cup.y, GREEN_Y + 0.012));
      const po = add(
        new THREE.CylinderGeometry(0.015, 0.015, 1.4, 6).translate(0, 0.7, 0),
        pole,
      );
      po.position.copy(this.v3(h.cup.x, h.cup.y, GREEN_Y));
      const fl = add(
        new THREE.PlaneGeometry(0.45, 0.28).translate(0.24, 1.25, 0),
        flagMat,
      );
      fl.position.copy(this.v3(h.cup.x, h.cup.y, GREEN_Y));
      const tee = add(new THREE.BoxGeometry(0.6, 0.02, 0.6), teeMat, false);
      tee.position.copy(this.v3(h.tee.x, h.tee.y, GREEN_Y + 0.01));
      // scenery
      for (const pr of d.props ?? []) {
        if (pr.kind === "cave") {
          const s = pr.s ?? 6;
          for (const side of [-1, 1]) {
            const wall = add(new THREE.BoxGeometry(s, 2.2, 0.8), stone);
            wall.position.copy(
              this.v3(pr.x, pr.y + side * (d.width / 2 + 0.6), 1.1),
            );
          }
          const roof = add(new THREE.BoxGeometry(s, 0.7, d.width + 2.4), stone);
          roof.position.copy(this.v3(pr.x, pr.y, 2.4));
        } else if (pr.kind === "bridge") {
          const s = pr.s ?? 10;
          for (const side of [-1, 1]) {
            for (let k = 0; k <= s; k += 2) {
              const post = add(
                new THREE.CylinderGeometry(0.06, 0.06, 1.1, 6),
                wood,
              );
              post.position.copy(
                this.v3(
                  pr.x - s / 2 + k,
                  pr.y + side * (d.width / 2 + 0.1),
                  GREEN_Y + 0.55,
                ),
              );
            }
          }
          const river = add(
            new THREE.PlaneGeometry(s + 4, 5).rotateX(-Math.PI / 2),
            water,
            false,
          );
          river.position.copy(this.v3(pr.x, pr.y, 0.13));
          // the ropes
          for (const side of [-1, 1]) {
            const rope = add(
              new THREE.CylinderGeometry(0.025, 0.025, s, 4).rotateZ(
                Math.PI / 2,
              ),
              wood,
              false,
            );
            rope.position.copy(
              this.v3(pr.x, pr.y + side * (d.width / 2 + 0.1), GREEN_Y + 1.0),
            );
          }
        } else if (pr.kind === "falls") {
          const r = add(new THREE.DodecahedronGeometry(1.8, 0), stone);
          r.position.copy(this.v3(pr.x, pr.y - 1.6, 1.4));
          const sheet = add(
            new THREE.PlaneGeometry(1.2, 2.6).rotateY(Math.PI),
            water,
            false,
          );
          sheet.position.copy(this.v3(pr.x, pr.y - 0.2, 1.3));
          const pool = add(
            new THREE.CircleGeometry(1.1, 14).rotateX(-Math.PI / 2),
            water,
            false,
          );
          pool.position.copy(this.v3(pr.x, pr.y + 0.2, 0.14));
        }
      }
    }
    // the baby gators' pond (the landmark draws the water): five little gators
    const gatorMat = new THREE.MeshStandardMaterial({
      color: 0x3f5f2a,
      roughness: 0.8,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xf2e85c });
    this.mats.push(gatorMat, eyeMat);
    const body = new THREE.CapsuleGeometry(0.12, 0.5, 3, 6).rotateZ(
      Math.PI / 2,
    );
    const snout = new THREE.BoxGeometry(0.28, 0.08, 0.12).translate(
      0.42,
      -0.02,
      0,
    );
    const tail = new THREE.ConeGeometry(0.08, 0.5, 5)
      .rotateZ(Math.PI / 2)
      .translate(-0.5, 0, 0);
    const eye = new THREE.SphereGeometry(0.03, 6, 4);
    this.geos.push(body, snout, tail, eye);
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Group();
      for (const geo of [body, snout, tail])
        g.add(new THREE.Mesh(geo, gatorMat));
      for (const z of [-0.06, 0.06]) {
        const e = new THREE.Mesh(eye, eyeMat);
        e.position.set(0.3, 0.1, z);
        g.add(e);
      }
      g.position.copy(
        this.v3(
          this.pond.u + Math.cos(i * 1.3) * 4,
          this.pond.v + Math.sin(i * 1.3) * 4,
          0.28,
        ),
      );
      this.root.add(g);
      this.gators.push(g);
    }
  }

  /** Where the pond is (as the landmark draws it), course frame. */
  readonly pond = { u: 16.5, v: -16, r: 7 };

  /** Near the first tee, not playing: the "play" prompt. */
  nearStart(x: number, y: number): boolean {
    const c = this.toCourse(x, y);
    const t = this.holes[0].tee;
    return Math.hypot(c.u - t.x, c.v - t.y) < 5;
  }

  nearPond(x: number, y: number): boolean {
    const c = this.toCourse(x, y);
    return Math.hypot(c.u - this.pond.u, c.v - this.pond.v) < this.pond.r + 3;
  }

  /** Throws a handful of gator chow at the pond. */
  feed(x: number, y: number): void {
    if (this.host.money() < 1) {
      this.host.hud.toast("You need a dollar for gator chow.");
      return;
    }
    this.host.pay(-1);
    const c = this.toCourse(x, y);
    const a = Math.atan2(this.pond.v - c.v, this.pond.u - c.u);
    this.food = { x: c.u + Math.cos(a) * 3, y: c.v + Math.sin(a) * 3, t: 8 };
    this.host.hud.toast(
      "The baby gators come zooming over. Tiny. Hungry. Adorable. Do not pet.",
      4,
    );
  }

  /** Starts a round (or joins a friend's: `with` is who started it). */
  start(mode: GolfMode, withPid = 0): boolean {
    if (this.host.money() < FEE) {
      this.host.hud.toast(`A round costs $${FEE}.`);
      return false;
    }
    this.host.pay(-FEE);
    this.active = true;
    this.mode = mode;
    this.hole = 0;
    this.scores.clear();
    this.scores.set(this.host.pid(), []);
    if (withPid) this.scores.set(withPid, []);
    this.invite = null;
    this.startHole();
    if (withPid) this.host.send({ k: "golf", op: "join", mode, to: withPid });
    else if (mode !== "solo") this.host.send({ k: "golf", op: "start", mode });
    this.host.hud.toast(
      mode === "coop"
        ? "Co-op, best ball: the team keeps everyone's best score on each hole."
        : mode === "versus"
          ? "Versus: lowest total wins."
          : "Bongo River Golf. Mouse or A/D to aim, hold the left button for power, let go to putt. E to quit.",
      6,
    );
    return true;
  }

  private startHole(): void {
    const h = this.holes[this.hole];
    this.b = newBall(h);
    this.strokes = 0;
    this.holeDone = 0;
    const p = h.def.path;
    this.aim = Math.atan2(p[3] - p[1], p[2] - p[0]);
    this.ball.visible = true;
  }

  quit(): void {
    if (!this.active) return;
    this.active = false;
    this.ball.visible = false;
    this.aimLine.visible = false;
    this.card.classList.remove("show");
    this.host.send({ k: "golf", op: "quit" });
  }

  /** The player's stance: beside the ball, facing along the aim (world). */
  stance(): { x: number; y: number; heading: number } | null {
    if (!this.b) return null;
    const side = this.aim - Math.PI / 2;
    const at = this.toWorld(
      this.b.x + Math.cos(side) * 0.6 - Math.cos(this.aim) * 0.15,
      this.b.y + Math.sin(side) * 0.6 - Math.sin(this.aim) * 0.15,
    );
    return { ...at, heading: this.aim + this.host.poi.rot + Math.PI / 2 };
  }

  /** The camera: behind the ball, looking down the aim (world coordinates). */
  cameraAt(): { pos: THREE.Vector3; look: THREE.Vector3 } | null {
    if (!this.b) return null;
    // behind the ball and a little to the left, so the player stands off to the right
    const back = 3.6;
    const left = 0.9;
    const ca = Math.cos(this.aim);
    const sa = Math.sin(this.aim);
    const c = this.toWorld(
      this.b.x - ca * back - sa * left,
      this.b.y - sa * back + ca * left,
    );
    const l = this.toWorld(this.b.x + ca * 2.5, this.b.y + sa * 2.5);
    return { pos: toV3(c.x, c.y, 2.3), look: toV3(l.x, l.y, 0.1) };
  }

  /** The player's input this frame: turn (radians), button down or not. */
  update(dt: number, turn: number, button: boolean): void {
    button ||= this.debugHold;
    this.animateGators(dt);
    this.drawOthers();
    if (!this.active || !this.b) {
      if (performance.now() > this.cardUntil)
        this.card.classList.remove("show");
      return;
    }
    const h = this.holes[this.hole];
    const b = this.b;
    if (this.holeDone > 0) {
      this.holeDone -= dt;
      if (this.holeDone <= 0) this.nextHole();
      this.drawCard();
      return;
    }
    if (moving(b)) {
      const ev = stepBall(h, b, dt);
      if (ev === "cup") this.sunk();
      else if (ev === "water") {
        this.strokes++;
        this.host.hud.toast("Splash. That's a stroke.", 2);
      }
    } else {
      this.aim += turn;
      if (button) {
        this.charging = true;
        this.power += this.powerDir * dt * 0.9;
        if (this.power >= 1) {
          this.power = 1;
          this.powerDir = -1;
        } else if (this.power <= 0) {
          this.power = 0;
          this.powerDir = 1;
        }
      } else if (this.charging) {
        this.charging = false;
        putt(b, this.aim, this.power);
        this.strokes++;
        this.power = 0;
        this.powerDir = 1;
      }
      if (this.strokes >= MAX_STROKES && !moving(b)) {
        this.host.hud.toast(`That's ${MAX_STROKES}. Pick it up.`, 2);
        this.sunk();
      }
    }
    this.ball.position.copy(this.v3(b.x, b.y, GREEN_Y + 0.06));
    this.aimLine.visible = !moving(b) && this.holeDone <= 0;
    this.aimLine.position.copy(this.v3(b.x, b.y, GREEN_Y + 0.02));
    this.aimLine.rotation.y = this.aim;
    this.aimLine.scale.x = 0.6 + this.power * 4;
    this.drawCard();
  }

  private sunk(): void {
    const mine = this.scores.get(this.host.pid())!;
    mine[this.hole] = Math.min(MAX_STROKES, this.strokes);
    const par = this.holes[this.hole].def.par;
    const s = mine[this.hole];
    const word =
      s === 1
        ? "Hole in one!"
        : s - par <= -2
          ? "Eagle!"
          : s - par === -1
            ? "Birdie!"
            : s === par
              ? "Par."
              : s - par === 1
                ? "Bogey."
                : `${s} strokes.`;
    this.host.hud.toast(word, 2);
    this.host.send({ k: "golf", op: "score", hole: this.hole, strokes: s });
    this.holeDone = 2.4;
    if (this.b) this.b.vx = this.b.vy = 0;
  }

  private nextHole(): void {
    if (this.hole < this.holes.length - 1) {
      this.hole++;
      this.startHole();
      return;
    }
    // the round's over: the card, and the board
    const par = coursePar(this.course);
    const { total, team } = roundScores(this.mode, this.scores);
    const mine =
      this.mode === "coop"
        ? team.reduce((a, b) => a + b, 0)
        : (total.get(this.host.pid()) ?? 0);
    if (this.mode === "versus" && this.scores.size > 1) {
      const done = [...this.scores].filter(
        ([, c]) =>
          c.filter((x) => x !== undefined).length === this.holes.length,
      );
      done.sort((a, b) => (total.get(a[0]) ?? 0) - (total.get(b[0]) ?? 0));
      const win = done[0]?.[0];
      if (win !== undefined)
        this.host.hud.toast(
          win === this.host.pid()
            ? "You win the round!"
            : `${this.host.names().get(win) ?? "A friend"} wins the round (so far).`,
          5,
        );
    } else
      this.host.hud.toast(
        `${mine} strokes, ${toPar(mine, par)}. The gators are unimpressed.`,
        5,
      );
    this.active = false;
    this.ball.visible = false;
    this.aimLine.visible = false;
    this.drawCard(true);
    this.cardUntil = performance.now() + 15000;
    this.host.send({ k: "golf", op: "quit" });
    void this.host.submit(mine, this.mode).then((r) => {
      if (!r) return;
      const rows = r.board
        .map(
          (x, i) =>
            `<li><b>${i + 1}.</b> ${esc(x.name)} <span>${x.strokes} (${toPar(x.strokes, par)})</span></li>`,
        )
        .join("");
      this.card.insertAdjacentHTML(
        "beforeend",
        `<div class="dp-golf-board"><h4>The best rounds</h4><ol>${rows}</ol>${r.best ? `<p>Your best: ${r.best} (${toPar(r.best, par)})</p>` : ""}</div>`,
      );
    });
  }

  /** A friend's golf news. */
  onEvent(from: number, e: Extract<DorpuEvent, { k: "golf" }>): void {
    if (e.op === "start" && !this.active && e.mode && e.mode !== "solo")
      this.invite = { from, mode: e.mode, until: performance.now() + 90_000 };
    if (
      e.op === "join" &&
      this.active &&
      e.to === this.host.pid() &&
      !this.scores.has(from)
    ) {
      this.scores.set(from, []);
      this.host.hud.toast(
        `${this.host.names().get(from) ?? "A friend"} joins your round.`,
        3,
      );
    }
    const card = this.scores.get(from);
    if (
      e.op === "score" &&
      e.hole !== undefined &&
      e.strokes !== undefined &&
      card
    )
      card[e.hole] = e.strokes;
    if (e.op === "quit") {
      this.remoteBalls.delete(from);
      if (this.invite?.from === from) this.invite = null;
    }
  }

  /** Where a friend's ball is (from their entities). */
  setRemoteBall(pid: number, hole: number, x: number, y: number): void {
    this.remoteBalls.set(pid, { hole, x, y, t: performance.now() });
  }

  /** This player's ball, for the room. */
  myBall(): { hole: number; x: number; y: number } | null {
    return this.active && this.b
      ? { hole: this.hole, x: this.b.x, y: this.b.y }
      : null;
  }

  private drawOthers(): void {
    const m = new THREE.Matrix4();
    let n = 0;
    const now = performance.now();
    for (const [pid, r] of this.remoteBalls) {
      if (now - r.t > 3000) {
        this.remoteBalls.delete(pid);
        continue;
      }
      m.makeTranslation(r.x, GREEN_Y + 0.06, -r.y);
      if (n < 16) this.others.setMatrixAt(n++, m);
    }
    this.others.count = n;
    this.others.instanceMatrix.needsUpdate = true;
  }

  private animateGators(dt: number): void {
    const t = performance.now() / 1000;
    if (this.food) {
      this.food.t -= dt;
      if (this.food.t <= 0) this.food = null;
    }
    this.gators.forEach((g, i) => {
      const cur = { u: g.position.x, v: -g.position.z };
      let tu: number;
      let tv: number;
      if (this.food) {
        tu = this.food.x + Math.cos(i * 2.1) * 0.5;
        tv = this.food.y + Math.sin(i * 2.1) * 0.5;
      } else {
        const a = t * 0.12 + i * 1.26;
        tu = this.pond.u + Math.cos(a) * (3 + (i % 3));
        tv = this.pond.v + Math.sin(a) * (3 + (i % 3));
      }
      const du = tu - cur.u;
      const dv = tv - cur.v;
      const d = Math.hypot(du, dv);
      const sp = (this.food ? 1.6 : 0.5) * dt;
      if (d > 0.05) {
        g.position.x += (du / d) * Math.min(d, sp);
        g.position.z -= (dv / d) * Math.min(d, sp);
        g.rotation.y = Math.atan2(dv, du);
      }
      // a little waggle as they swim
      g.children[2].rotation.y = Math.sin(t * 6 + i) * 0.4;
    });
  }

  private drawCard(final = false): void {
    if (!this.active && !final) return;
    const par = this.holes.map((h) => h.def.par);
    const pid = this.host.pid();
    const mine = this.scores.get(pid) ?? [];
    const played = par.reduce(
      (a, p, i) => a + (mine[i] !== undefined ? p : 0),
      0,
    );
    const total = mine.reduce<number>((a, c) => a + (c ?? 0), 0);
    const h = this.holes[this.hole];
    let html: string;
    if (!final && this.holeDone <= 0) {
      // putting: just this hole, the round so far, and the power
      html = `<h3>Hole ${this.hole + 1} · ${esc(h.def.name ?? "")} <small>par ${h.def.par} · stroke ${this.strokes + 1} · round ${played ? toPar(total, played) : "E"}</small></h3>${
        this.charging
          ? `<div class="dp-golf-power"><i style="width:${Math.round(this.power * 100)}%"></i></div>`
          : ""
      }`;
    } else {
      const pids = [...this.scores.keys()];
      const names = this.host.names();
      const { team } = roundScores(this.mode, this.scores);
      const row = (label: string, cells: (number | undefined)[]) => {
        const all = par.map((_, i) => cells[i]);
        const sum = all.reduce<number>((a, c) => a + (c ?? 0), 0);
        return `<tr><th>${esc(label)}</th>${all.map((c, i) => `<td${c !== undefined && c < par[i] ? ' class="under"' : ""}>${c ?? ""}</td>`).join("")}<td><b>${sum || ""}</b></td></tr>`;
      };
      const head = final
        ? `<h3>${esc(this.course.name)} · the card</h3>`
        : `<h3>Hole ${this.hole + 1} · ${esc(h.def.name ?? "")} <small>par ${h.def.par}</small></h3>`;
      html = `${head}<table><tr><th></th>${par.map((_, i) => `<th>${i + 1}</th>`).join("")}<th>Tot</th></tr>${row("Par", par)}${pids
        .map((p) =>
          row(p === pid ? "You" : (names.get(p) ?? "?"), this.scores.get(p)!),
        )
        .join("")}${this.mode === "coop" ? row("Team", team) : ""}</table>`;
    }
    if (!final && this.card.dataset.h === html) return;
    this.card.dataset.h = html;
    this.card.innerHTML = html;
    this.card.classList.add("show");
  }

  /** For the dev server's test hooks: jump to a hole, putt, fill in a card. */
  debug = {
    hole: (n: number) => {
      this.hole = Math.max(0, Math.min(this.holes.length - 1, n));
      this.startHole();
    },
    putt: (angle: number, power: number) => {
      if (!this.active || !this.b || moving(this.b) || this.holeDone > 0)
        return;
      this.aim = angle;
      putt(this.b, angle, power);
      this.strokes++;
    },
    charge: (power: number) => {
      this.charging = true;
      this.power = power;
    },
    /** The angle from the ball to the lane's next corner (or the cup). */
    toward: () => {
      if (!this.b) return { a: 0, d: 0 };
      const h = this.holes[this.hole];
      const p = h.def.path;
      let tx = h.cup.x;
      let ty = h.cup.y;
      for (let i = 1; i < p.length / 2 - 1; i++) {
        // the first corner still ahead of the ball
        const d = Math.hypot(p[i * 2] - this.b.x, p[i * 2 + 1] - this.b.y);
        const dc = Math.hypot(h.cup.x - p[i * 2], h.cup.y - p[i * 2 + 1]);
        if (
          dc < Math.hypot(h.cup.x - this.b.x, h.cup.y - this.b.y) &&
          d > 0.8
        ) {
          tx = p[i * 2];
          ty = p[i * 2 + 1];
          break;
        }
      }
      return {
        a: Math.atan2(ty - this.b.y, tx - this.b.x),
        d: Math.hypot(tx - this.b.x, ty - this.b.y),
      };
    },
    hold: (on: boolean) => (this.debugHold = on),
    card: (strokes: number[]) => {
      const mine = this.scores.get(this.host.pid()) ?? [];
      strokes.forEach((x, i) => (mine[i] = x));
      this.scores.set(this.host.pid(), mine);
    },
    ball: () =>
      this.b
        ? {
            ...this.b,
            hole: this.hole,
            strokes: this.strokes,
            active: this.active,
          }
        : null,
  };

  dispose(): void {
    this.root.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && !this.geos.includes(o.geometry))
        o.geometry.dispose();
    });
    this.card.remove();
  }
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
}
