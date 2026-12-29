// DTD: the game itself: Orlando in 3D, the player on foot or at the wheel,
// the city's traffic and people, the camera, the HUD. Loaded only when the
// owner (or whoever may play) starts a game; Coming Soon never fetches it.

import * as THREE from "three";
import {
  CARS,
  carSpeed,
  newCar,
  newWalker,
  stepCar,
  stepWalker,
  type CarSpec,
  type CarState,
  type WalkerState,
} from "../../engine/Physics";
import { planRoute, type RoutePlan } from "../../engine/Route";
import { Pedestrians, Traffic } from "../../engine/Traffic";
import { World } from "../../engine/World";
import type { WorldData } from "../../engine/WorldData";
import type { Settings } from "../Settings";
import { CarRenderer, type CarDraw } from "./Cars";
import { buildCity, type City } from "./CityMesh";
import { Hud, type Blip } from "./Hud";
import { Input, type Controls } from "./Input";
import { buildLandmarks, type Landmarks } from "./Landmarks";
import { PeopleRenderer, type PersonDraw } from "./People";
import { clockText, SkyRig } from "./Sky";
import { toV3 } from "./Three";

export interface GameOptions {
  world: WorldData;
  settings: Settings;
  token: string;
  /** "solo", "new" (a room for friends), or a room's code. */
  join: string;
  onQuit: () => void;
  onSettings: (s: Settings) => void;
}

export interface GameHandle {
  dispose(): void;
}

export async function startGame(host: HTMLElement, opts: GameOptions): Promise<GameHandle> {
  const g = new Game(host, opts);
  await g.init();
  return g;
}

type Mode = "foot" | "drive";

/** A car the player left somewhere (theirs until they take another). */
interface Parked {
  id: number;
  model: number;
  color: number;
  s: CarState;
  spin: number;
}

const FIXED = 1 / 60;
const TRAFFIC_COUNT = 220;
const PED_COUNT = 420;

class Game implements GameHandle {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(62, 1, 0.3, 5000);
  private readonly world: World;
  private sky!: SkyRig;
  private city!: City;
  private landmarks!: Landmarks;
  private people!: PeopleRenderer;
  private cars!: CarRenderer;
  private traffic!: Traffic;
  private peds!: Pedestrians;
  private readonly input: Input;
  private hud!: Hud;
  private readonly canvas: HTMLCanvasElement;
  private raf = 0;
  private disposed = false;
  private last = 0;
  private acc = 0;
  private settings: Settings;
  private readonly shadows: boolean;

  /** The room's clock (seconds). */
  clock = 0;
  private seed = 0x5eed;

  // the player
  private mode: Mode = "foot";
  private walker!: WalkerState;
  private car: CarState | null = null;
  private carModel = 0;
  private carColor = 0xffffff;
  private carSpin = 0;
  private hp = 100;
  private money = 500;
  private walkPhase = 0;
  private parked: Parked[] = [];
  private nextParkedId = 1;
  private look = Math.floor(Math.random() * 1e6);
  private controls: Controls | null = null;

  // the camera
  private camYaw = 0;
  private camPitch = -0.18;
  private camDist = 4.6;
  private idleLook = 0;
  private readonly camPos = new THREE.Vector3();
  private readonly camTarget = new THREE.Vector3();

  private waypoint: { x: number; y: number } | null = null;
  private route: RoutePlan | null = null;
  private routeAge = 0;
  private placeTimer = 0;
  private paused = false;
  private pauseEl: HTMLDivElement | null = null;
  private fps = 60;

  constructor(
    private readonly host: HTMLElement,
    private readonly opts: GameOptions,
  ) {
    this.settings = opts.settings;
    this.shadows = this.settings.quality === "high";
    this.world = new World(opts.world);
    this.renderer = new THREE.WebGLRenderer({ antialias: this.shadows, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.shadows ? 1.5 : 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = this.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.canvas = this.renderer.domElement;
    this.canvas.className = "dp-canvas";
    this.canvas.tabIndex = 0;
    host.appendChild(this.canvas);
    this.input = new Input(this.canvas);
    this.input.sensitivity = this.settings.sensitivity;
    this.input.invertY = this.settings.invertY;
  }

  async init(): Promise<void> {
    this.sky = new SkyRig(this.scene, this.shadows);
    this.city = buildCity(this.world, { shadows: this.shadows });
    this.scene.add(this.city.root);
    this.landmarks = buildLandmarks(this.world, this.shadows);
    this.scene.add(this.landmarks.root);
    this.people = new PeopleRenderer(this.scene, 420, this.shadows);
    this.cars = new CarRenderer(this.scene, 70, this.shadows);
    this.traffic = new Traffic(this.world, this.seed, TRAFFIC_COUNT);
    this.peds = new Pedestrians(this.world, this.seed, PED_COUNT);
    this.hud = new Hud(this.host, this.world);
    this.hud.onWaypoint = (x, y) => this.setWaypoint(x, y);
    this.spawn("bus_station");
    window.addEventListener("resize", this.onResize);
    document.addEventListener("pointerlockchange", this.onLockChange);
    this.onResize();
    this.debugHooks();
    this.hud.toast("Welcome to Orlando. WASD to walk, Shift to run, F to take a car, M for the map.", 7);
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private spawn(poi: string): void {
    const p = this.world.data.pois.find((x) => x.id === poi) ?? this.world.data.pois[0];
    const near = this.world.nearestRoad(p.x, p.y, 300);
    let x = p.x;
    let y = p.y;
    let h = 0;
    if (near) {
      const e = this.world.edges[near.e];
      const pt = this.world.pointOn(e, near.along, e.half + 1.5);
      x = pt.x;
      y = pt.y;
      h = pt.heading;
    }
    this.walker = newWalker(x, y, 0, h);
    this.mode = "foot";
    this.car = null;
    this.camYaw = h;
  }

  private onResize = () => {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private onLockChange = () => {
    if (!this.input.locked && !this.paused && !this.hud.bigOpen && !this.disposed) this.pause(true);
  };

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.fps = this.fps * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05;
    this.update(dt);
    this.render(dt);
  };

  private update(dt: number): void {
    const c = this.input.read();
    this.controls = c;
    if (c.pause) {
      if (this.hud.bigOpen) this.hud.toggleBig(false);
      else this.pause(!this.paused);
    }
    if (c.map) {
      this.hud.toggleBig();
      if (this.hud.bigOpen) this.input.unlock();
      else this.input.lock();
    }
    this.clock += dt;
    if (!this.paused && !this.hud.bigOpen) {
      this.camYaw -= c.lookX;
      this.camPitch = Math.max(-1.2, Math.min(0.5, this.camPitch - c.lookY));
      if (Math.abs(c.lookX) + Math.abs(c.lookY) > 0.0005) this.idleLook = 0;
      else this.idleLook += dt;
      if (c.enter) this.enterOrExit();
      if (c.camera) this.camDist = this.camDist > 6 ? 4.6 : 8;
      this.acc += dt;
      while (this.acc >= FIXED) {
        this.step(c, FIXED);
        this.acc -= FIXED;
      }
    }
    // the city around the player
    const me = this.position();
    this.traffic.update(this.clock, this.blockers(), { x: me.x, y: me.y, r: 450 });
    this.peds.update(this.clock, this.blockers(), { x: me.x, y: me.y, r: 250 });
    this.parked.forEach((p) => stepCar(this.world, CARS[p.model], p.s, { throttle: 0, steer: 0, handbrake: true }, dt));
    // the GPS: re-planned every couple of seconds while there's a waypoint
    if (this.waypoint) {
      this.routeAge += dt;
      if (Math.hypot(this.waypoint.x - me.x, this.waypoint.y - me.y) < 25) {
        this.waypoint = null;
        this.route = null;
        this.hud.toast("You've arrived.");
      } else if (this.routeAge > 2) {
        this.route = planRoute(this.world, me.x, me.y, this.waypoint.x, this.waypoint.y);
        this.routeAge = 0;
      }
    }
    this.placeTimer -= dt;
    if (this.placeTimer <= 0) {
      this.placeTimer = 0.5;
      this.hud.place(this.world.districtAt(me.x, me.y), this.world.streetAt(me.x, me.y));
    }
  }

  private step(c: Controls, dt: number): void {
    if (this.mode === "drive" && this.car) {
      const spec = CARS[this.carModel];
      stepCar(this.world, spec, this.car, { throttle: c.throttle, steer: c.steer, handbrake: c.handbrake }, dt);
      this.carSpin += (carSpeed(this.car) * dt) / 0.36;
      this.collideCarWithTraffic(spec, this.car);
      return;
    }
    // on foot: move relative to the camera
    const f = c.moveY;
    const r = c.moveX;
    const fx = Math.cos(this.camYaw);
    const fy = Math.sin(this.camYaw);
    const mx = fx * f + fy * r;
    const my = fy * f - fx * r;
    stepWalker(this.world, this.walker, { mx, my, run: c.run, jump: c.jump }, dt);
    const sp = Math.hypot(this.walker.vx, this.walker.vy);
    this.walkPhase += sp * dt * 2.3;
  }

  /** Bumping into the city's traffic: you stop; they barely notice. */
  private collideCarWithTraffic(spec: CarSpec, s: CarState): void {
    for (const t of this.traffic.movers) {
      if (!t.visible) continue;
      const dx = s.x - t.x;
      const dy = s.y - t.y;
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8 || Math.abs(s.z - t.z) > 2) continue;
      const d = Math.hypot(dx, dy);
      const min = spec.wid / 2 + CARS[t.model].wid / 2 + 0.6;
      if (d < min && d > 0.01) {
        const nx = dx / d;
        const ny = dy / d;
        s.x += nx * (min - d);
        s.y += ny * (min - d);
        const vn = s.vx * nx + s.vy * ny;
        if (vn < 0) {
          s.vx -= 1.4 * vn * nx;
          s.vy -= 1.4 * vn * ny;
          if (-vn > 9) s.hp = Math.max(0, s.hp + vn * 1.5);
        }
      }
    }
  }

  private blockers(): { x: number; y: number; r: number }[] {
    const me = this.position();
    const out = [{ x: me.x, y: me.y, r: this.mode === "drive" ? 2.2 : 0.6 }];
    for (const p of this.parked) out.push({ x: p.s.x, y: p.s.y, r: 2.2 });
    return out;
  }

  private position(): { x: number; y: number; z: number; heading: number } {
    if (this.mode === "drive" && this.car) return { x: this.car.x, y: this.car.y, z: this.car.z, heading: this.car.heading };
    return { x: this.walker.x, y: this.walker.y, z: this.walker.z, heading: this.walker.heading };
  }

  private nearestCar(): { kind: "traffic" | "parked"; id: number; d: number } | null {
    const me = this.walker;
    let best: { kind: "traffic" | "parked"; id: number; d: number } | null = null;
    for (const t of this.traffic.movers) {
      if (!t.visible || this.traffic.isDown(t.id)) continue;
      const d = Math.hypot(t.x - me.x, t.y - me.y);
      if (d < 4.5 && Math.abs(t.z - me.z) < 2 && (!best || d < best.d)) best = { kind: "traffic", id: t.id, d };
    }
    for (const p of this.parked) {
      const d = Math.hypot(p.s.x - me.x, p.s.y - me.y);
      if (d < 4.5 && (!best || d < best.d)) best = { kind: "parked", id: p.id, d };
    }
    return best;
  }

  private enterOrExit(): void {
    if (this.mode === "drive" && this.car) {
      if (Math.abs(carSpeed(this.car)) > 9) {
        this.hud.toast("Slow down first.");
        return;
      }
      // out of the driver's door (the left), into the world
      const c = this.car;
      const lx = -Math.sin(c.heading);
      const ly = Math.cos(c.heading);
      const spec = CARS[this.carModel];
      this.walker = newWalker(c.x + lx * (spec.wid / 2 + 0.7), c.y + ly * (spec.wid / 2 + 0.7), c.z, c.heading);
      this.parked.push({ id: this.nextParkedId++, model: this.carModel, color: this.carColor, s: c, spin: this.carSpin });
      if (this.parked.length > 2) this.parked.shift();
      this.car = null;
      this.mode = "foot";
      return;
    }
    const near = this.nearestCar();
    if (!near) return;
    if (near.kind === "traffic") {
      const t = this.traffic.movers[near.id];
      this.traffic.take(near.id);
      this.car = newCar(t.x, t.y, t.z, t.heading);
      this.car.vx = Math.cos(t.heading) * t.speed * 0.5;
      this.car.vy = Math.sin(t.heading) * t.speed * 0.5;
      this.carModel = t.model;
      this.carColor = t.color;
    } else {
      const i = this.parked.findIndex((p) => p.id === near.id);
      const p = this.parked[i];
      this.parked.splice(i, 1);
      this.car = p.s;
      this.carModel = p.model;
      this.carColor = p.color;
    }
    this.mode = "drive";
    this.camYaw = this.car.heading;
  }

  private setWaypoint(x: number, y: number): void {
    const me = this.position();
    this.waypoint = { x, y };
    this.route = planRoute(this.world, me.x, me.y, x, y);
    this.routeAge = 0;
  }

  // ---------------------------------------------------------- drawing

  private render(dt: number): void {
    const me = this.position();
    const focus = toV3(me.x, me.y, me.z);
    this.updateCamera(dt);
    this.sky.update(this.clock, focus, dt);
    this.city.update(me.x, me.y);
    this.landmarks.update(this.clock, dt);

    // people
    this.people.begin();
    if (this.mode === "foot") {
      const w = this.walker;
      const sp = Math.hypot(w.vx, w.vy);
      this.people.add({
        x: w.x,
        y: w.y,
        z: w.z,
        heading: w.heading,
        phase: this.walkPhase,
        swing: Math.min(1, sp / 5),
        pose: w.swimming ? "swim" : "stand",
        look: this.look,
      });
    } else if (this.car) {
      this.people.add(this.driverAt(this.car, this.carModel, this.look));
    }
    const range = 170;
    for (const p of this.peds.movers) {
      if (!p.visible) continue;
      const dx = p.x - me.x;
      const dy = p.y - me.y;
      if (dx * dx + dy * dy > range * range) continue;
      const down = this.peds.isDown(p.id);
      const pd: PersonDraw = {
        x: p.x,
        y: p.y,
        z: p.z,
        heading: p.heading,
        phase: this.clock * p.speed * 2.3 + p.look,
        swing: Math.min(1, p.speed / 2),
        pose: down ? "down" : "stand",
        fall: 1,
        fallDir: p.look % 2 ? 1 : -1,
        look: p.look,
      };
      this.people.add(pd);
    }
    // cars
    this.cars.begin(dt);
    const crange = 420;
    for (const t of this.traffic.movers) {
      if (!t.visible) continue;
      const dx = t.x - me.x;
      const dy = t.y - me.y;
      if (dx * dx + dy * dy > crange * crange) continue;
      this.cars.add({ model: t.model, x: t.x, y: t.y, z: t.z, heading: t.heading, color: t.color, spin: (this.clock * t.speed) / 0.36, steer: 0 });
      // a driver in every car
      if (dx * dx + dy * dy < 90 * 90) this.people.add(this.driverAt(t, t.model, t.id * 7919));
    }
    for (const p of this.parked) {
      this.cars.add({ model: p.model, x: p.s.x, y: p.s.y, z: p.s.z, heading: p.s.heading, color: p.color, spin: p.spin, steer: 0 });
    }
    if (this.mode === "drive" && this.car) {
      const d: CarDraw = {
        model: this.carModel,
        x: this.car.x,
        y: this.car.y,
        z: this.car.z,
        heading: this.car.heading,
        color: this.carColor,
        spin: this.carSpin,
        steer: this.car.steer,
        damage: 1 - this.car.hp / 100,
      };
      this.cars.add(d);
    }
    this.cars.end();
    this.people.end();

    this.renderer.render(this.scene, this.camera);
    this.drawHud(dt);
  }

  private driverAt(c: { x: number; y: number; z: number; heading: number }, model: number, look: number): PersonDraw {
    const spec = CARS[model];
    const lx = -Math.sin(c.heading);
    const ly = Math.cos(c.heading);
    const side = spec.wid * 0.22;
    return {
      x: c.x + lx * side - Math.cos(c.heading) * 0.15,
      y: c.y + ly * side - Math.sin(c.heading) * 0.15,
      // seated so the head sits just under the roof
      z: c.z + Math.min(0.3, spec.height - 1.48),
      heading: c.heading,
      phase: 0,
      swing: 0,
      pose: "drive",
      look,
    };
  }

  private updateCamera(dt: number): void {
    const me = this.position();
    const driving = this.mode === "drive" && this.car;
    let dist = this.camDist;
    let height = 1.55;
    if (driving) {
      const sp = Math.abs(carSpeed(this.car!));
      dist = 6.8 + Math.min(3, sp / 12);
      height = 2.0 + CARS[this.carModel].height * 0.4;
      // swing round behind the car when the mouse rests
      if (this.idleLook > 1.2 && sp > 3) {
        let d = this.car!.heading - this.camYaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.camYaw += d * Math.min(1, dt * 2.5);
      }
    }
    const target = toV3(me.x, me.y, me.z + height, this.camTarget);
    // behind and above, along the camera's yaw and pitch
    const cp = Math.cos(this.camPitch);
    const back = new THREE.Vector3(-Math.cos(this.camYaw) * cp, -Math.sin(this.camPitch), Math.sin(this.camYaw) * cp);
    // keep it out of the buildings: march out until something's in the way
    let d = dist;
    const probe = new THREE.Vector3();
    for (let s = 0.6; s <= dist; s += 0.4) {
      probe.copy(target).addScaledVector(back, s);
      if (this.world.solidAt(probe.x, -probe.z, probe.y)) {
        d = Math.max(0.6, s - 0.5);
        break;
      }
    }
    const want = target.clone().addScaledVector(back, d);
    const ground = this.world.surface(want.x, -want.z, want.y).h;
    if (want.y < ground + 0.4) want.y = ground + 0.4;
    this.camPos.lerp(want, this.camPos.lengthSq() === 0 ? 1 : Math.min(1, dt * 14));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(target);
  }

  private drawHud(dt: number): void {
    const me = this.position();
    const blips: Blip[] = [];
    if (this.waypoint) blips.push({ x: this.waypoint.x, y: this.waypoint.y, kind: "waypoint" });
    const near = this.mode === "foot" ? this.nearestCar() : null;
    const prompt = near ? `<kbd>F</kbd>Take the ${CARS[near.kind === "traffic" ? this.traffic.movers[near.id].model : this.parked.find((p) => p.id === near.id)!.model].name}` : this.mode === "drive" ? "" : "";
    const storm = this.sky.storm > 0.3;
    this.hud.update(
      {
        x: me.x,
        y: me.y,
        heading: me.heading,
        camYaw: this.camYaw,
        money: this.money,
        hp: this.hp,
        stars: 0,
        starsFlash: false,
        weapon: "Fists",
        ammo: "",
        clock: clockText(this.sky.hour),
        humidity: Math.min(100, Math.round(93 + this.sky.storm * 7 + Math.sin(this.clock * 0.05) * 2)),
        speedMph: this.mode === "drive" && this.car ? Math.abs(carSpeed(this.car)) * 2.237 : null,
        driving: this.mode === "drive",
        prompt,
        aiming: false,
        blips,
        route: this.route,
        storm,
      },
      dt,
    );
  }

  // ---------------------------------------------------------- pause

  private pause(on: boolean): void {
    this.paused = on;
    if (on) {
      this.input.unlock();
      const el = document.createElement("div");
      el.className = "dp-pause";
      el.innerHTML = `<div class="dp-pause-box">
        <h2>Paused</h2>
        <button class="dp-btn primary" data-a="resume">Resume</button>
        <button class="dp-btn" data-a="quit">Quit to the title</button>
        <p class="dp-pause-keys">WASD move · Shift run · Space jump / handbrake · F car · M map · V camera · Esc pause</p>
      </div>`;
      el.addEventListener("click", (e) => {
        const a = (e.target as HTMLElement).closest("button")?.dataset.a;
        if (a === "resume") {
          this.pause(false);
          this.input.lock();
        } else if (a === "quit") this.opts.onQuit();
      });
      this.host.appendChild(el);
      this.pauseEl = el;
    } else {
      this.pauseEl?.remove();
      this.pauseEl = null;
    }
  }

  // ---------------------------------------------------------- testing

  /** For trying things from the console (and the screenshot scripts). */
  private debugHooks(): void {
    const w = window as unknown as Record<string, unknown>;
    w.__dorpu = {
      teleport: (x: number, y: number, heading = 0) => {
        this.walker = newWalker(x, y, this.world.surface(x, y, 50, 100).h, heading);
        this.mode = "foot";
        this.car = null;
        this.camYaw = heading;
      },
      drive: (model = 0, color = 0xd94141) => {
        const p = this.position();
        this.car = newCar(p.x, p.y, p.z, p.heading);
        this.carModel = model;
        this.carColor = color;
        this.mode = "drive";
      },
      setClock: (hour: number) => {
        this.clock = (((hour - 9 + 24) % 24) * 60) as number;
      },
      camera: (yaw: number, pitch: number, dist?: number) => {
        this.camYaw = yaw;
        this.camPitch = pitch;
        if (dist) this.camDist = dist;
        this.idleLook = 0;
      },
      poi: (id: string) => this.world.data.pois.find((p) => p.id === id),
      state: () => ({ ...this.position(), mode: this.mode, fps: Math.round(this.fps), calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles }),
      world: this.world,
      hud: this.hud,
      game: this,
    };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    this.input.dispose();
    this.hud.dispose();
    this.pauseEl?.remove();
    this.people.dispose();
    this.cars.dispose();
    this.city.dispose();
    this.landmarks.dispose();
    this.renderer.dispose();
    this.canvas.remove();
    delete (window as unknown as Record<string, unknown>).__dorpu;
  }
}
