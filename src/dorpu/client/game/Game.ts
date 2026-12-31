// DTD: the game itself: Orlando in 3D, the player on foot or at the wheel,
// the city's traffic and people, the police, fights and gunfire, the
// camera, the HUD. Loaded only when someone who may play starts a game;
// Coming Soon never fetches it.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { drive, newDriver, type Driver } from "../../engine/Drivers";
import type { GolfMode } from "../../engine/Golf";
import {
  personCapsule,
  rayCapsule,
  rayWorld,
  type Vec,
} from "../../engine/Hitscan";
import {
  carCircles,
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
import {
  Anim,
  EntKind,
  FLAG,
  MAX_ENTS,
  Mode as NetMode,
  type DorpuEvent,
  type NetEnt,
  type NetState,
} from "../../engine/Protocol";
import { planRoute, type RoutePlan } from "../../engine/Route";
import { SIGNAL_CYCLE } from "../../engine/Signals";
import { Pedestrians, Traffic } from "../../engine/Traffic";
import { Wanted, type Crime } from "../../engine/Wanted";
import { BODY_SECONDS, MAX_HP, WEAPONS } from "../../engine/Weapons";
import { World } from "../../engine/World";
import type { WorldData } from "../../engine/WorldData";
import * as Api from "../Api";
import type { Settings } from "../Settings";
import { Audio } from "./Audio";
import { CarRenderer, type CarDraw } from "./Cars";
import { buildCity, type City } from "./CityMesh";
import { Crowd } from "./Crowd";
import { Dialogue } from "./Dialogue";
import { Effects } from "./Effects";
import { clearCityEnv, env, setCityEnv } from "./Env";
import { GatorRenderer } from "./Gators";
import { GolfGame } from "./GolfGame";
import { tierConfig, type TierConfig } from "./Graphics";
import { headline, type HeadlineCause } from "./Headlines";
import { Hud, type Blip } from "./Hud";
import { Input, type Controls } from "./Input";
import { buildLandmarks, type Landmarks } from "./Landmarks";
import { Net, type RemoteEnt, type RemoteView } from "./Net";
import { type PersonDraw } from "./People";
import { Police, type Cop } from "./Police";
import { Post } from "./Post";
import { QuestNpcs, type Npc, type NpcKind } from "./QuestNpcs";
import { Quests, type QuestCarOpts } from "./Quests";
import { SaveSync } from "./Save";
import {
  Fireworks,
  QuestScenery,
  SightCones,
  TallGrass,
  type Bumper,
  type SceneryItem,
} from "./Scenery";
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

export async function startGame(
  host: HTMLElement,
  opts: GameOptions,
): Promise<GameHandle> {
  const g = new Game(host, opts);
  await g.init();
  return g;
}

type Mode = "foot" | "drive" | "ride";
/** Fine; knocked out (wakes up); downed (bleeding, a friend can help); gone (to hospital or jail). */
type Life = "ok" | "ko" | "downed" | "out";

/** A car the player left somewhere (theirs until they take another). */
interface Parked {
  id: number;
  model: number;
  color: number;
  s: CarState;
  spin: number;
  /** A car a quest needs (kept until the quest ends). */
  questId?: string;
  /** Someone driving it (a quest's), how, and after whom. */
  ai?: Driver;
  aiTarget?: string;
  /** Who's at the wheel, to draw: a look seed, or a giver's colours. */
  driverLook?: {
    look: number;
    colors?: PersonDraw["colors"];
    uniform?: "goon";
    /** A giver at the wheel (so they're not also standing at home). */
    as?: string;
  };
  blinker?: boolean;
}

interface Pickup {
  x: number;
  y: number;
  /** a weapon id, or -1 for a sub (health) */
  give: number;
  ammo: number;
  back: number;
}

/** What a bullet found. */
type RayHit = { point: Vec; dist: number } & (
  | { kind: "ped"; id: number }
  | { kind: "cop"; cop: Cop }
  | { kind: "npc"; npc: Npc }
  | { kind: "player"; pid: number }
  | { kind: "rent"; owner: number; id: number }
  | { kind: "car"; x: number; y: number }
  | { kind: "world"; normal: Vec; ground: boolean }
);

const FIXED = 1 / 60;
const TRAFFIC_COUNT = 220;
const PED_COUNT = 420;
/** How long a downed player has before they bleed out (s). */
const BLEED_SECONDS = 45;
/** Knocked-out lie-there time (s). */
const KO_SECONDS = 8;
/** A passer-by's health (two or three pistol shots, three punches). */
const PED_HP = 40;

/** Quest NPCs' kinds, by the index the room sees. */
// sent by index: only ever add to the end
const NPC_KINDS: NpcKind[] = [
  "goon",
  "worker",
  "snowbird",
  "tourist",
  "gator",
  "giver",
  "guard",
];

/** The mini golf ball's entity id (one per player). */
const GOLF_BALL_ID = 4000;
/** A quest's tag-along, sitting in someone's car (sent as their anim). */
const RIDE_ANIM = 98;

/** Entities that are cars (the rest are people and golf balls). */
function carEnt(kind: number): boolean {
  return (
    kind === EntKind.CopCar ||
    kind === EntKind.Parked ||
    kind === EntKind.QuestCar
  );
}

class Game implements GameHandle {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(62, 1, 0.3, 5000);
  private readonly world: World;
  private sky!: SkyRig;
  private city!: City;
  private landmarks!: Landmarks;
  private people!: Crowd;
  private cars!: CarRenderer;
  private traffic!: Traffic;
  private peds!: Pedestrians;
  private effects!: Effects;
  private gators!: GatorRenderer;
  private scenery!: QuestScenery;
  private sightCones!: SightCones;
  private tallGrass!: TallGrass;
  private fireworks!: Fireworks;
  /** How hard the car hit something this frame (a load can come off). */
  private carImpact = 0;
  /** A quest's load on the back of the truck, and pieces of it in the air. */
  private cargoMesh: THREE.InstancedMesh | null = null;
  private flying: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    spin: number;
    t: number;
  }[] = [];
  /** Ropes: on the gators someone's caught, and the noose going on one. */
  private ropes: THREE.LineSegments | null = null;
  private police!: Police;
  private readonly audio = new Audio();
  private readonly wanted = new Wanted();
  private readonly input: Input;
  private hud!: Hud;
  private readonly canvas: HTMLCanvasElement;
  private raf = 0;
  private disposed = false;
  private last = 0;
  private acc = 0;
  private settings: Settings;
  private readonly shadows: boolean;
  /** The graphics tier's switches (Settings.quality, or picked by the GPU). */
  private readonly gfx: TierConfig;
  /** Occlusion, bloom and the grade (none on Low). */
  private post: Post | null = null;
  /** This frame's controls (the brake lights read them). */
  private lastControls: Controls | null = null;

  /** The room's clock (seconds). */
  clock = 0;
  /** Hours added to the sky's clock (testing only: the room's day is shared). */
  private dayShift = 0;
  private seed = 0x5eed;
  private net: Net | null = null;
  /** Who we're riding with (their pid), when riding. */
  private rideWith = 0;
  private remotes: RemoteView[] = [];
  private remoteEnts: RemoteEnt[] = [];
  private readonly labels = new Map<number, HTMLDivElement>();
  private chatEl: HTMLDivElement | null = null;
  private quests: Quests | null = null;
  /** A quest's things to pick up: stacks of cones, a book, a box. */
  private propMeshes: Record<string, THREE.InstancedMesh> | null = null;
  /** People a quest has put in the city (goons, tourists). */
  private npcs!: QuestNpcs;
  /** Money and finished quests, kept by the server (and cached here). */
  private save: SaveSync | null = null;
  /** The dev server's test hooks can hold the camera here: x, y, z, then where it looks. */
  private debugCam: number[] | null = null;
  /** Bongo River Golf (once its course has loaded). */
  private golf: GolfGame | null = null;
  private dialogue!: Dialogue;
  /** The quest car being driven, if it is one. */
  private carQuestId: string | null = null;
  private target: { x: number; y: number; r: number } | null = null;
  private beacon: THREE.Mesh | null = null;
  private cut: {
    shots: {
      x: number;
      y: number;
      z: number;
      lx: number;
      ly: number;
      lz: number;
      seconds: number;
      caption?: string;
    }[];
    i: number;
    t: number;
    done: () => void;
    el: HTMLDivElement;
  } | null = null;
  private chatInput: HTMLInputElement | null = null;

  // the player
  private mode: Mode = "foot";
  private life: Life = "ok";
  private lifeT = 0;
  private downDamage = 0;
  private fallDir = 1;
  private walker!: WalkerState;
  private car: CarState | null = null;
  private carModel = 0;
  private carColor = 0xffffff;
  private carSpin = 0;
  private hp = MAX_HP;
  private money = 500;
  private walkPhase = 0;
  private parked: Parked[] = [];
  private nextParkedId = 1;
  private look = Math.floor(Math.random() * 1e6);
  private airVz = 0;

  // weapons
  private weapon = 0;
  private readonly ammo = new Map<number, { mag: number; spare: number }>();
  private fireCd = 0;
  private reloadT = 0;
  private punchT = 0;
  private aiming = false;
  /** Aiming held on from the console (testing). */
  private forceAim = false;
  private readonly pickups: Pickup[] = [];

  // the city's people's own state, on this client
  private readonly pedHp = new Map<number, number>();
  private readonly pedFall = new Map<number, { t0: number; dir: number }>();
  private readonly carFall = new Map<number, number>();
  private scare: { x: number; y: number; until: number } | null = null;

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
  private fadeEl: HTMLDivElement | null = null;
  private fps = 60;

  constructor(
    private readonly host: HTMLElement,
    private readonly opts: GameOptions,
  ) {
    this.settings = opts.settings;
    this.world = new World(opts.world);
    // no antialiasing on the canvas: Medium and High multisample the scene
    // in their own render target, Low does without
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: "high-performance",
    });
    this.gfx = tierConfig(this.settings.quality, this.renderer);
    this.shadows = this.gfx.shadows;
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.gfx.pixelRatio),
    );
    // counted over the whole frame (all the passes), reset in render()
    this.renderer.info.autoReset = false;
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
    this.audio.volume = this.settings.volume;
  }

  async init(): Promise<void> {
    await this.connect();
    this.sky = new SkyRig(
      this.scene,
      this.shadows
        ? { size: this.gfx.shadowSize, reach: this.gfx.shadowReach }
        : null,
    );
    if (this.gfx.tier !== "low")
      this.post = new Post(this.renderer, this.scene, this.camera, this.gfx);
    this.city = buildCity(this.world, {
      shadows: this.shadows,
      propReach: this.gfx.propReach,
    });
    this.scene.add(this.city.root);
    this.landmarks = buildLandmarks(this.world, this.shadows);
    this.scene.add(this.landmarks.root);
    this.people = new Crowd(this.scene, 440, this.shadows, this.gfx.peopleNear);
    this.cars = new CarRenderer(this.scene, 70, this.shadows);
    this.effects = new Effects(this.scene);
    this.gators = new GatorRenderer(this.scene, 24, this.shadows);
    this.scenery = new QuestScenery(this.scene, this.world, this.shadows);
    this.sightCones = new SightCones(this.scene);
    this.tallGrass = new TallGrass(this.scene, this.world, this.shadows);
    this.fireworks = new Fireworks(this.scene);
    this.effects.blood = this.settings.blood;
    this.police = new Police(this.world);
    this.npcs = new QuestNpcs(this.world);
    this.traffic = new Traffic(this.world, this.seed, TRAFFIC_COUNT);
    this.peds = new Pedestrians(this.world, this.seed, PED_COUNT);
    this.hud = new Hud(this.host, this.world);
    this.hud.onWaypoint = (x, y) => this.setWaypoint(x, y);
    this.dialogue = new Dialogue(this.host);
    this.save = await SaveSync.open();
    this.money = this.save.data.money;
    this.save.onExternal = (s) => {
      this.money = s.money;
      this.quests?.setDone(s.done);
    };
    try {
      const m = await Api.missions();
      this.quests = new Quests(
        this.questHost(),
        this.host,
        m.missions ?? {},
        m.givers ?? [],
        this.save.data.done,
      );
    } catch {
      this.quests = null;
    }
    void this.loadGolf();
    this.ammo.set(0, { mag: 0, spare: 0 });
    this.ammo.set(1, { mag: 0, spare: 0 });
    this.ammo.set(2, { mag: 12, spare: 48 });
    this.placePickups();
    this.spawn("bus_station");
    this.buildChat();
    window.addEventListener("resize", this.onResize);
    window.addEventListener("pagehide", this.onPageHide);
    document.addEventListener("visibilitychange", this.onPageHide);
    document.addEventListener("pointerlockchange", this.onLockChange);
    window.addEventListener("pointerdown", this.wakeAudio);
    window.addEventListener("keydown", this.wakeAudio);
    this.onResize();
    // test hooks for the dev server's screenshots, never in a production build
    if (process.env.GAME_ENV !== "prod") this.debugHooks();
    this.hud.toast(
      "Welcome to Orlando. WASD walk · Shift run · F take a car · Right mouse aim, left fire · 1-5 weapons · M map",
      8,
    );
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private wakeAudio = () => this.audio.wake();

  /** Leaving (or hiding) the page: whatever hasn't been saved goes now. */
  private onPageHide = () => {
    if (document.visibilityState === "hidden") void this.save?.send(true);
  };

  private async loadGolf(): Promise<void> {
    const poi = this.world.data.pois.find((p) => p.kind === "golf");
    if (!poi) return;
    try {
      const course = await Api.golfCourse();
      if (this.disposed) return;
      this.golf = new GolfGame(
        {
          poi,
          scene: this.scene,
          hud: this.hud,
          el: this.host,
          money: () => this.money,
          pay: (n) => (this.money = Math.max(0, this.money + n)),
          send: (e) => this.sendEvent(e),
          pid: () => this.net?.pid ?? 0,
          names: () => this.net?.names ?? new Map(),
          submit: async (strokes, mode) => {
            try {
              if (strokes >= 18) await Api.golfScore(strokes, mode);
              return await Api.golfBoard();
            } catch {
              return null;
            }
          },
        },
        course,
        this.shadows,
      );
    } catch {
      this.golf = null;
    }
  }

  /** E at the first tee: how to play. */
  private golfMenu(): void {
    const g = this.golf!;
    const friends = this.remotes.length > 0;
    const modes: GolfMode[] = friends ? ["solo", "versus", "coop"] : ["solo"];
    const labels: Record<GolfMode, string> = {
      solo: "Play a round on my own ($8)",
      versus: "Versus: start a round, friends can join ($8)",
      coop: "Co-op best ball: friends can join ($8)",
    };
    this.dialogue.say(
      [
        {
          who: "Bongo River Golf",
          say: "Eighteen holes of explorer-themed putting. Mind the waterfalls, the rope bridge and the cave. The baby gators are not part of the course. Please stop asking.",
        },
      ],
      [...modes.map((m) => ({ text: labels[m] })), { text: "Not now" }],
      (i) => {
        this.dialogue.close();
        if (i >= 0 && i < modes.length) g.start(modes[i]);
      },
    );
  }

  private spawn(poi: string): void {
    const p =
      this.world.data.pois.find((x) => x.id === poi) ?? this.world.data.pois[0];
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

  /** Weapons and subs lying about the city (a seeded handful). */
  private placePickups(): void {
    const kinds: [number, number][] = [
      [3, 64],
      [4, 18],
      [2, 36],
      [1, 0],
      [-1, 0],
      [-1, 0],
    ];
    let k = 0;
    for (const p of this.world.data.pois) {
      const near = this.world.nearestRoad(p.x + 30, p.y + 30, 200);
      if (!near) continue;
      const e = this.world.edges[near.e];
      const pt = this.world.pointOn(e, near.along, e.half + 2);
      const [give, ammo] = kinds[k++ % kinds.length];
      this.pickups.push({ x: pt.x, y: pt.y, give, ammo, back: 0 });
    }
  }

  private onResize = () => {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.post?.setSize(w, h, this.renderer.getPixelRatio());
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private onLockChange = () => {
    if (
      !this.input.locked &&
      !this.paused &&
      !this.hud.bigOpen &&
      !this.disposed
    )
      this.pause(true);
  };

  private frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000));
    this.last = now;
    this.fps = this.fps * 0.95 + (dt > 0 ? 1 / dt : 60) * 0.05;
    this.update(dt);
    this.render(dt);
  };

  // ---------------------------------------------------------- the loop

  private update(dt: number): void {
    const c = this.input.read();
    this.lastControls = c;
    // talking, or a cutscene: the keys go to that, the player stands still
    if (this.dialogue.open || this.cut) {
      if (this.dialogue.open) {
        if (c.next) this.dialogue.next();
        if (c.weaponSlot) this.dialogue.pick(c.weaponSlot - 1);
      } else if (c.next && this.cut)
        this.cut.t = this.cut.shots[this.cut.i].seconds;
      c.moveX = c.moveY = c.throttle = c.steer = 0;
      c.fire = c.aim = c.jump = c.enter = c.interact = c.chat = false;
      c.handbrake = true;
      c.weaponSlot = 0;
    }
    // a round of mini golf: the mouse (or A/D) aims, the left button putts, E quits
    let golfTurn = 0;
    let golfButton = false;
    if (this.golf?.active && !this.dialogue.open) {
      if (this.life !== "ok" || this.mode !== "foot") this.golf.quit();
      else {
        golfTurn = -c.lookX - c.moveX * dt * 0.9;
        golfButton = c.fire;
        if (c.interact) {
          this.golf.quit();
          this.hud.toast("You hand the putter back.");
        }
        c.moveX = c.moveY = c.lookX = c.lookY = 0;
        c.fire = c.aim = c.jump = c.enter = c.interact = c.run = false;
        c.weaponSlot = 0;
      }
    }
    if (c.pause) {
      if (this.hud.bigOpen) this.hud.toggleBig(false);
      else this.pause(!this.paused);
    }
    if (c.map) {
      this.hud.toggleBig();
      if (this.hud.bigOpen) this.input.unlock();
      else this.input.lock();
    }
    if (this.net) this.clock = this.net.clock();
    else this.clock += dt;
    if (this.net) {
      this.remotes = this.net.remotes();
      this.remoteEnts = this.net.ents();
    }
    if (c.chat && this.net && !this.paused) this.openChat();
    const live = !this.paused && !this.hud.bigOpen;
    if (live) {
      this.camYaw -= c.lookX;
      this.camPitch = Math.max(-1.2, Math.min(0.5, this.camPitch - c.lookY));
      if (Math.abs(c.lookX) + Math.abs(c.lookY) > 0.0005) this.idleLook = 0;
      else this.idleLook += dt;
      if (this.life === "ok") {
        if (c.enter) this.enterOrExit();
        if (c.interact) {
          if (this.quests?.nearGiver()) this.quests.talk();
          else if (!this.golfInteract()) this.interact();
        }
        if (c.camera) this.camDist = this.camDist > 6 ? 4.6 : 8;
        this.weapons(c, dt);
      } else if (this.life === "downed") {
        this.weapons(c, dt);
        if (c.giveUp) this.goOut("hospital", "bled");
      }
      this.acc += dt;
      while (this.acc >= FIXED) {
        this.step(c, FIXED);
        this.acc -= FIXED;
      }
      this.updateLife(dt);
      this.audio.setHorn(this.mode === "drive" && c.horn);
    }
    const me = this.position();
    // the city around the player
    const scared =
      this.scare && this.scare.until > this.clock ? this.scare : null;
    this.traffic.update(this.clock, this.blockers(), {
      x: me.x,
      y: me.y,
      r: 450,
    });
    this.peds.update(this.clock, this.blockers(scared), {
      x: me.x,
      y: me.y,
      r: 250,
    });
    this.parked.forEach((p) => {
      const inp = p.ai
        ? drive(
            this.world,
            CARS[p.model],
            p.s,
            p.ai,
            live ? dt : 0,
            this.aiContext(p),
          )
        : { throttle: 0, steer: 0, handbrake: true };
      stepCar(this.world, CARS[p.model], p.s, inp, dt);
      if (p.ai) this.collideAi(p);
    });
    // the police
    const cam = new THREE.Vector3();
    this.camera.getWorldDirection(cam);
    const meT = {
      x: me.x,
      y: me.y,
      z: me.z,
      driving: this.mode === "drive",
      speed: this.speed(),
      helpless: this.life !== "ok",
    };
    for (const sh of this.npcs.update(
      live ? dt : 0,
      this.clock,
      meT,
      this.remotes.map((r) => ({
        pid: r.pid,
        x: r.s.x,
        y: r.s.y,
        driving: r.s.mode === NetMode.Drive,
      })),
    ))
      this.copShot(sh.from, sh.to, sh.hit, sh.weapon, sh.damage);
    const frame = this.police.update(
      live ? dt : 0,
      this.clock,
      this.wanted.stars,
      {
        x: me.x,
        y: me.y,
        z: me.z,
        driving: this.mode === "drive",
        speed: this.speed(),
        helpless: this.life !== "ok",
      },
      { x: me.x, y: me.y, dirX: cam.x, dirY: -cam.z },
    );
    for (const s of frame.shots)
      this.copShot(s.from, s.to, s.hit, s.weapon, s.damage);
    if (frame.cuffing && this.life === "ok" && this.wanted.stars > 0)
      this.goOut("busted", "busted");
    if (this.wanted.update(live ? dt : 0, frame.sees)) {
      this.police.standDown();
      this.hud.toast("You lost them.");
    }
    this.audio.setSiren(frame.nearestSiren);
    if (this.mode === "drive" && this.car) {
      const sp = Math.abs(carSpeed(this.car));
      this.audio.setEngine(
        true,
        Math.min(
          1,
          sp / CARS[this.carModel].maxSpeed + Math.abs(c.throttle) * 0.15,
        ),
        CARS[this.carModel].kind === "cart",
      );
    } else this.audio.setEngine(false, 0);
    this.updatePickups(dt);
    this.effects.update(dt);
    this.dialogue.update(dt);
    this.quests?.update(live ? dt : 0);
    this.carImpact = 0;
    // money and quests: kept a few seconds after they change
    this.save?.update(this.money, null);
    this.save?.tick(dt);
    this.updateGolf(live ? dt : 0, golfTurn, golfButton);
    this.updateCutscene(dt);
    this.net?.tick(dt, () => this.netState());
    // the GPS: re-planned every couple of seconds while there's a waypoint
    if (this.waypoint) {
      this.routeAge += dt;
      if (Math.hypot(this.waypoint.x - me.x, this.waypoint.y - me.y) < 25) {
        this.waypoint = null;
        this.route = null;
        this.hud.toast("You've arrived.");
      } else if (this.routeAge > 2) {
        this.route = planRoute(
          this.world,
          me.x,
          me.y,
          this.waypoint.x,
          this.waypoint.y,
          { fromRaised: me.z > 3 },
        );
        this.routeAge = 0;
      }
    }
    this.placeTimer -= dt;
    if (this.placeTimer <= 0) {
      this.placeTimer = 0.5;
      this.hud.place(
        this.world.districtAt(me.x, me.y),
        this.world.streetAt(me.x, me.y),
      );
    }
  }

  private speed(): number {
    if (this.mode === "drive" && this.car) return Math.abs(carSpeed(this.car));
    return Math.hypot(this.walker.vx, this.walker.vy);
  }

  private step(c: Controls, dt: number): void {
    if (this.mode === "drive" && this.car) {
      const spec = CARS[this.carModel];
      const hpBefore = this.car.hp;
      const r = stepCar(
        this.world,
        spec,
        this.car,
        this.life === "ok"
          ? { throttle: c.throttle, steer: c.steer, handbrake: c.handbrake }
          : { throttle: 0, steer: 0, handbrake: true },
        dt,
      );
      this.carSpin += (carSpeed(this.car) * dt) / 0.36;
      if (r.impact > 6) this.audio.crash(r.impact);
      this.carImpact = Math.max(this.carImpact, r.impact);
      if (r.impact > 18) this.hurt((r.impact - 18) * 2.5, "car");
      this.collideCar(spec, this.car);
      if (this.car.sunk && this.car.hp > 0) {
        this.car.hp = 0;
        this.hud.toast(
          "Your car's in the lake. Press F to swim out (and mind the gators).",
        );
      }
      if (hpBefore > 0 && this.car.hp <= 0 && !this.car.sunk)
        this.hud.toast("That car's done for.");
      return;
    }
    if (this.mode === "ride") {
      const r = this.remote(this.rideWith);
      if (!r || r.s.mode !== NetMode.Drive) this.stopRiding();
      return;
    }
    // on foot: move relative to the camera (a crawl when downed, nothing when out)
    const k = this.life === "ok" ? 1 : this.life === "downed" ? 0.16 : 0;
    const f = c.moveY * k;
    const r = c.moveX * k;
    const fx = Math.cos(this.camYaw);
    const fy = Math.sin(this.camYaw);
    const mx = fx * f + fy * r;
    const my = fy * f - fx * r;
    const wasAir = !this.walker.onGround;
    if (!this.walker.onGround)
      this.airVz = Math.min(this.airVz, this.walker.vz);
    stepWalker(
      this.world,
      this.walker,
      {
        mx,
        my,
        run: c.run && this.life === "ok" && !this.aiming,
        jump: c.jump && this.life === "ok",
      },
      dt,
    );
    // a bad fall
    if (wasAir && this.walker.onGround) {
      if (this.airVz < -12) this.hurt((-this.airVz - 12) * 9, "fall");
      this.airVz = 0;
    }
    // aiming: face where the camera looks
    if (this.aiming && this.life === "ok") this.walker.heading = this.camYaw;
    const sp = Math.hypot(this.walker.vx, this.walker.vy);
    this.walkPhase += sp * dt * 2.3;
  }

  /** The player's car against everything that moves. */
  private collideCar(spec: CarSpec, s: CarState): void {
    const sp = carSpeed(s);
    // parked cars and the quests' driven ones: they shove, and both dent
    for (const p of this.parked) {
      const hit = this.carVsCar(spec, s, CARS[p.model], p.s);
      if (hit > 0) this.carImpact = Math.max(this.carImpact, hit);
    }
    // the city's traffic: you stop, they shrug
    for (const t of this.traffic.movers) {
      if (!t.visible) continue;
      const dx = s.x - t.x;
      const dy = s.y - t.y;
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8 || Math.abs(s.z - t.z) > 2)
        continue;
      const d = Math.hypot(dx, dy);
      const min = spec.wid / 2 + CARS[t.model].wid / 2 + 0.6;
      if (d < min && d > 0.01) this.bounce(s, dx / d, dy / d, min - d, 1.4);
    }
    // police cars
    for (const c of this.police.cars) {
      const dx = s.x - c.s.x;
      const dy = s.y - c.s.y;
      const d = Math.hypot(dx, dy);
      const min = spec.wid / 2 + 1.0 + 0.8;
      if (d < min && d > 0.01) {
        const hit = this.bounce(s, dx / d, dy / d, (min - d) / 2, 1.2);
        c.s.x -= (dx / d) * (min - d) * 0.5;
        c.s.y -= (dy / d) * (min - d) * 0.5;
        if (hit > 6) this.crime("hitCop", true);
      }
    }
    // people: run over
    if (Math.abs(sp) > 3) {
      const circles = carCircles(spec, s);
      for (const p of this.peds.movers) {
        if (!p.visible || this.peds.isDown(p.id)) continue;
        if (Math.abs(p.x - s.x) > 6 || Math.abs(p.y - s.y) > 6) continue;
        if (
          circles.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < c.r + 0.35)
        ) {
          const hard = Math.abs(sp) > 10;
          this.downPed(
            p.id,
            hard ? "down" : "ko",
            Math.cos(s.heading) * Math.sign(sp),
            Math.sin(s.heading) * Math.sign(sp),
          );
          if (hard) this.effects.roadSplat(p.x, p.y, p.z);
          this.audio.punch();
          this.crime(hard ? "downed" : "runOver", false);
        }
      }
      for (const n of this.npcs.list) {
        if (n.state === "down" || n.state === "ko" || n.riding) continue;
        if (
          circles.some((c) => Math.hypot(c.x - n.w.x, c.y - n.w.y) < c.r + 0.35)
        )
          this.hurtNpc(
            n,
            Math.abs(sp) > 10 ? 200 : 100,
            Math.abs(sp) > 10,
            Math.cos(s.heading),
            Math.sin(s.heading),
          );
      }
      for (const cop of this.police.cops) {
        if (cop.state !== "foot") continue;
        if (
          circles.some(
            (c) => Math.hypot(c.x - cop.w.x, c.y - cop.w.y) < c.r + 0.35,
          )
        ) {
          this.hurtCop(
            cop,
            Math.abs(sp) > 10 ? 200 : 100,
            Math.abs(sp) > 10,
            Math.cos(s.heading),
            Math.sin(s.heading),
          );
        }
      }
    }
  }

  /**
   * Two cars bumping (as three circles each, along their length): pushed
   * apart, the push shared, a little bounce, and dents both ways for a
   * hard one. Returns how hard (m/s into each other).
   */
  private carVsCar(sa: CarSpec, a: CarState, sb: CarSpec, b: CarState): number {
    if (Math.abs(a.x - b.x) > 9 || Math.abs(a.y - b.y) > 9) return 0;
    if (Math.abs(a.z - b.z) > 2.5) return 0;
    let worst = 0;
    for (const ca of carCircles(sa, a))
      for (const cb of carCircles(sb, b)) {
        const dx = ca.x - cb.x;
        const dy = ca.y - cb.y;
        const d = Math.hypot(dx, dy);
        const min = ca.r + cb.r;
        if (d >= min || d < 1e-4) continue;
        const nx = dx / d;
        const ny = dy / d;
        const push = (min - d) / 2;
        a.x += nx * push;
        a.y += ny * push;
        b.x -= nx * push;
        b.y -= ny * push;
        const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (vn < 0) {
          const j = (-(1 + 0.3) * vn) / 2;
          a.vx += j * nx;
          a.vy += j * ny;
          b.vx -= j * nx;
          b.vy -= j * ny;
          if (-vn > 6) {
            const dent = (-vn - 6) * 3;
            a.hp = Math.max(0, a.hp - dent);
            b.hp = Math.max(0, b.hp - dent);
          }
          worst = Math.max(worst, -vn);
        }
      }
    if (worst > 5) this.audio.crash(worst);
    return worst;
  }

  /** A quest's driven car against the traffic (which shrugs) and other parked cars. */
  private collideAi(p: Parked): void {
    const spec = CARS[p.model];
    const s = p.s;
    for (const t of this.traffic.movers) {
      if (!t.visible) continue;
      const dx = s.x - t.x;
      const dy = s.y - t.y;
      if (Math.abs(dx) > 8 || Math.abs(dy) > 8 || Math.abs(s.z - t.z) > 2)
        continue;
      const d = Math.hypot(dx, dy);
      const min = spec.wid / 2 + CARS[t.model].wid / 2 + 0.6;
      if (d < min && d > 0.01) {
        s.x += (dx / d) * (min - d);
        s.y += (dy / d) * (min - d);
        const vn = s.vx * (dx / d) + s.vy * (dy / d);
        if (vn < 0) {
          s.vx -= 1.4 * vn * (dx / d);
          s.vy -= 1.4 * vn * (dy / d);
        }
      }
    }
    for (const o of this.parked)
      if (o !== p && o.id > p.id) this.carVsCar(spec, s, CARS[o.model], o.s);
  }

  /** What a quest car's driver knows: who's after them, or whom they're after. */
  private aiContext(p: Parked) {
    const me = this.position();
    const meCar =
      this.mode === "drive" && this.car
        ? { x: this.car.x, y: this.car.y, vx: this.car.vx, vy: this.car.vy }
        : { x: me.x, y: me.y, vx: 0, vy: 0 };
    if (p.ai?.mode === "flee") {
      // the nearest of us (within 250 m; further off, they keep going)
      let best: { x: number; y: number; d: number } | null = null;
      for (const q of [
        { x: me.x, y: me.y },
        ...this.remotes.map((r) => ({ x: r.s.x, y: r.s.y })),
      ]) {
        const d = Math.hypot(q.x - p.s.x, q.y - p.s.y);
        if (d < 250 && (!best || d < best.d)) best = { ...q, d };
      }
      return { threat: best };
    }
    if (p.ai?.mode === "ram") {
      if (!p.aiTarget || p.aiTarget === "player")
        return { target: { ...meCar, z: me.z } };
      if (this.car && this.carQuestId === p.aiTarget) return { target: meCar };
      const o = this.parked.find((q) => q.questId === p.aiTarget);
      return {
        target: o
          ? { x: o.s.x, y: o.s.y, vx: o.s.vx, vy: o.s.vy, z: o.s.z }
          : null,
      };
    }
    return {};
  }

  private bounce(
    s: CarState,
    nx: number,
    ny: number,
    push: number,
    k: number,
  ): number {
    s.x += nx * push;
    s.y += ny * push;
    const vn = s.vx * nx + s.vy * ny;
    if (vn < 0) {
      s.vx -= k * vn * nx;
      s.vy -= k * vn * ny;
      if (-vn > 9) s.hp = Math.max(0, s.hp + vn * 1.5);
      if (-vn > 5) this.audio.crash(-vn);
      return -vn;
    }
    return 0;
  }

  private blockers(
    scared?: { x: number; y: number } | null,
  ): { x: number; y: number; r: number }[] {
    const me = this.position();
    const out = [{ x: me.x, y: me.y, r: this.mode === "drive" ? 2.2 : 0.6 }];
    for (const p of this.parked) out.push({ x: p.s.x, y: p.s.y, r: 2.2 });
    for (const c of this.police.cars) out.push({ x: c.s.x, y: c.s.y, r: 2.2 });
    for (const r of this.remotes)
      out.push({
        x: r.s.x,
        y: r.s.y,
        r: r.s.mode === NetMode.Drive ? 2.2 : 0.6,
      });
    for (const e of this.remoteEnts)
      if (carEnt(e.kind)) out.push({ x: e.x, y: e.y, r: 2.2 });
    // traffic that's stopped (wrecked, at a red light, in a queue): the
    // cars behind wait behind it, so queues form at the lights
    for (const t of this.traffic.movers)
      if (t.visible && (t.speed < 0.5 || this.traffic.isDown(t.id)))
        out.push({ x: t.x, y: t.y, r: 2.2 });
    // a gunfight: everyone near freezes (a ring of blockers)
    if (scared) {
      for (let a = 0; a < 8; a++)
        out.push({
          x: scared.x + Math.cos(a) * 12,
          y: scared.y + Math.sin(a) * 12,
          r: 30,
        });
    }
    return out;
  }

  private position(): { x: number; y: number; z: number; heading: number } {
    if (this.mode === "drive" && this.car)
      return {
        x: this.car.x,
        y: this.car.y,
        z: this.car.z,
        heading: this.car.heading,
      };
    if (this.mode === "ride") {
      const r = this.remote(this.rideWith);
      if (r) return { x: r.s.x, y: r.s.y, z: r.s.z, heading: r.s.h };
    }
    return {
      x: this.walker.x,
      y: this.walker.y,
      z: this.walker.z,
      heading: this.walker.heading,
    };
  }

  // ---------------------------------------------------------- cars

  private nearestCar(): {
    kind: "traffic" | "parked" | "cop";
    id: number;
    d: number;
  } | null {
    const me = this.walker;
    let best: {
      kind: "traffic" | "parked" | "cop";
      id: number;
      d: number;
    } | null = null;
    const consider = (
      kind: "traffic" | "parked" | "cop",
      id: number,
      x: number,
      y: number,
      z: number,
    ) => {
      const d = Math.hypot(x - me.x, y - me.y);
      if (d < 4.5 && Math.abs(z - me.z) < 2 && (!best || d < best.d))
        best = { kind, id, d };
    };
    for (const t of this.traffic.movers)
      if (t.visible) consider("traffic", t.id, t.x, t.y, t.z);
    for (const p of this.parked) consider("parked", p.id, p.s.x, p.s.y, p.s.z);
    for (const c of this.police.cars) {
      const crewIn = this.police.cops.some(
        (p) => p.car === c.id && p.state === "car",
      );
      if (!crewIn) consider("cop", c.id, c.s.x, c.s.y, c.s.z);
    }
    return best;
  }

  private enterOrExit(): void {
    if (this.mode === "ride") {
      this.stopRiding();
      return;
    }
    // a friend's car: hop in and ride along
    if (this.mode === "foot") {
      const friend = this.remotes.find(
        (r) =>
          r.s.mode === NetMode.Drive &&
          Math.hypot(r.s.x - this.walker.x, r.s.y - this.walker.y) < 4.5,
      );
      if (friend) {
        this.mode = "ride";
        this.rideWith = friend.pid;
        this.sendEvent({ k: "ride", to: friend.pid });
        this.hud.toast(`Riding with ${friend.name}. F to get out.`, 3);
        return;
      }
    }
    if (this.mode === "drive" && this.car) {
      if (Math.abs(carSpeed(this.car)) > 9 && !this.car.sunk) {
        this.hud.toast("Slow down first.");
        return;
      }
      // out of the driver's door (the left), into the world
      const c = this.car;
      const lx = -Math.sin(c.heading);
      const ly = Math.cos(c.heading);
      const spec = CARS[this.carModel];
      this.walker = newWalker(
        c.x + lx * (spec.wid / 2 + 0.7),
        c.y + ly * (spec.wid / 2 + 0.7),
        c.z,
        c.heading,
      );
      if (!c.sunk || this.carQuestId) {
        this.parked.push({
          id: this.nextParkedId++,
          model: this.carModel,
          color: this.carColor,
          s: c,
          spin: this.carSpin,
          questId: this.carQuestId ?? undefined,
        });
        this.trimParked();
      }
      this.car = null;
      this.carQuestId = null;
      this.mode = "foot";
      // stepping out of the AC: your sunglasses fog
      this.fogGlasses();
      return;
    }
    const near = this.nearestCar();
    if (!near) return;
    if (near.kind === "traffic") {
      const t = this.traffic.movers[near.id];
      const wasDown = this.traffic.isDown(near.id);
      this.traffic.take(near.id);
      this.sendEvent({ k: "npcTake", id: near.id });
      this.car = newCar(t.x, t.y, t.z, t.heading);
      if (wasDown) this.car.hp = 25;
      this.car.vx = Math.cos(t.heading) * t.speed * 0.5;
      this.car.vy = Math.sin(t.heading) * t.speed * 0.5;
      this.carModel = t.model;
      this.carColor = t.color;
      this.carQuestId = null;
      // a carjacking, if an officer's looking
      const copNear = this.police.cops.some(
        (p) => Math.hypot(p.w.x - t.x, p.w.y - t.y) < 50 && p.state !== "down",
      );
      this.crime("carjack", copNear);
    } else if (near.kind === "parked") {
      const i = this.parked.findIndex((p) => p.id === near.id);
      const p = this.parked[i];
      this.parked.splice(i, 1);
      this.car = p.s;
      this.carModel = p.model;
      this.carColor = p.color;
      this.carQuestId = p.questId ?? null;
    } else {
      const c = this.police.cars.find((x) => x.id === near.id)!;
      this.police.cars.splice(this.police.cars.indexOf(c), 1);
      this.car = c.s;
      this.carModel = 6;
      this.carColor = 0xf6f3ec;
      this.carQuestId = null;
      this.crime("hitCop", true);
    }
    this.mode = "drive";
    this.aiming = false;
    this.camYaw = this.car.heading;
  }

  /** Draws what the quest step has lying about, bobbing a little. */
  /**
   * The ropes: from whoever's pulling each caught gator to its snout, and
   * the noose going on, from your hand to the nearest gator in reach.
   */
  private drawRopes(): void {
    const segs: number[] = [];
    const rope = (
      ax: number,
      ay: number,
      az: number,
      bx: number,
      by: number,
      bz: number,
    ) => {
      const n = 6;
      for (let k = 0; k < n; k++) {
        const t0 = k / n;
        const t1 = (k + 1) / n;
        const sag = (t: number) => 4 * t * (1 - t) * 0.3;
        segs.push(
          ax + (bx - ax) * t0,
          az + (bz - az) * t0 - sag(t0),
          -(ay + (by - ay) * t0),
          ax + (bx - ax) * t1,
          az + (bz - az) * t1 - sag(t1),
          -(ay + (by - ay) * t1),
        );
      }
    };
    const me = this.position();
    const snout = (n: {
      w: { x: number; y: number; z: number; heading: number };
      big: boolean;
    }) => {
      const s = n.big ? 1.45 : 1;
      return {
        x: n.w.x + Math.cos(n.w.heading) * 1.2 * s,
        y: n.w.y + Math.sin(n.w.heading) * 1.2 * s,
        z: n.w.z + 0.3 * s,
      };
    };
    for (const { leader, n } of this.npcs.roped()) {
      const L =
        leader === 0 ? me : this.remotes.find((r) => r.pid === leader)?.s;
      if (!L) continue;
      const a = snout(n);
      rope(L.x, L.y, L.z + 1.0, a.x, a.y, a.z);
    }
    const noose = this.quests?.noosing();
    if (noose && this.mode === "foot") {
      let best: (typeof this.npcs.list)[number] | null = null;
      let bd = noose.radius + 0.6;
      for (const n of this.npcs.list) {
        if (n.group !== noose.group || n.state === "down") continue;
        const d = Math.hypot(n.w.x - me.x, n.w.y - me.y);
        if (d < bd) {
          bd = d;
          best = n;
        }
      }
      if (best) {
        const a = snout(best);
        rope(me.x, me.y, me.z + 1.3, a.x, a.y, a.z);
      }
    }
    if (!this.ropes) {
      if (!segs.length) return;
      this.ropes = new THREE.LineSegments(
        new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ color: 0xc9b48a }),
      );
      this.ropes.frustumCulled = false;
      this.scene.add(this.ropes);
    }
    this.ropes.geometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(segs, 3),
    );
    this.ropes.visible = segs.length > 0;
  }

  /**
   * A quest's load (plywood) stacked in the truck's bed while it's on, and
   * the sheets that blow off, tumbling away down the road.
   */
  private drawCargo(dt: number): void {
    const load = this.quests?.cargo();
    if (!this.cargoMesh) {
      if (!load && !this.flying.length) return;
      this.cargoMesh = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1.2, 0.04, 1.8),
        new THREE.MeshStandardMaterial({ color: 0xc9a66b, roughness: 0.9 }),
        40,
      );
      this.cargoMesh.castShadow = this.shadows;
      this.cargoMesh.frustumCulled = false;
      this.scene.add(this.cargoMesh);
    }
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    let n = 0;
    // on the truck (yours, or parked)
    if (load) {
      const s =
        this.car && this.carQuestId === load.car
          ? this.car
          : this.parked.find((p) => p.questId === load.car)?.s;
      if (s) {
        const spec =
          CARS[
            this.car && this.carQuestId === load.car
              ? this.carModel
              : (this.parked.find((p) => p.questId === load.car)?.model ?? 2)
          ];
        const back = -spec.len * 0.25;
        for (let k = 0; k < Math.min(load.left, 20); k++) {
          const x = s.x + Math.cos(s.heading) * back;
          const y = s.y + Math.sin(s.heading) * back;
          e.set(0, s.heading + Math.PI / 2 + (k % 3) * 0.03, 0, "YXZ");
          q.setFromEuler(e);
          m4.compose(
            new THREE.Vector3(x, s.z + 1.05 + k * 0.05, -y),
            q,
            new THREE.Vector3(1, 1, 1),
          );
          this.cargoMesh.setMatrixAt(n++, m4);
        }
      }
    }
    // the ones in the air
    for (const f of this.flying) {
      f.t += dt;
      f.vz -= 9.8 * dt * (f.z > 0.05 ? 1 : 0);
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z = Math.max(0.05, f.z + f.vz * dt);
      if (f.z <= 0.05) {
        f.vx *= 1 - Math.min(1, dt * 3);
        f.vy *= 1 - Math.min(1, dt * 3);
      }
      e.set(f.t * f.spin, f.t * f.spin * 0.6, 0, "YXZ");
      q.setFromEuler(e);
      m4.compose(
        new THREE.Vector3(f.x, f.z, -f.y),
        q,
        new THREE.Vector3(1, 1, 1),
      );
      if (n < 40) this.cargoMesh.setMatrixAt(n++, m4);
    }
    this.flying = this.flying.filter((f) => f.t < 6);
    this.cargoMesh.count = n;
    this.cargoMesh.instanceMatrix.needsUpdate = true;
  }

  private blinkMesh: THREE.InstancedMesh | null = null;
  /** Left turn signals that have been on since 2019. */
  private drawBlinkers(list: { x: number; y: number; z: number }[]): void {
    if (!this.blinkMesh) {
      if (!list.length) return;
      this.blinkMesh = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.13, 8, 6),
        new THREE.MeshBasicMaterial({ color: 0xffb020 }),
        8,
      );
      this.blinkMesh.frustumCulled = false;
      this.scene.add(this.blinkMesh);
    }
    const m4 = new THREE.Matrix4();
    let n = 0;
    for (const b of list.slice(0, 8)) {
      m4.makeTranslation(b.x, b.z, -b.y);
      this.blinkMesh.setMatrixAt(n++, m4);
    }
    this.blinkMesh.count = n;
    this.blinkMesh.instanceMatrix.needsUpdate = true;
  }

  /** Where each quest tag-along riding in a car sits, this frame. */
  private riderSeats(): Map<Npc, PersonDraw> {
    const out = new Map<Npc, PersonDraw>();
    for (const r of this.npcs.riders()) {
      let car: { x: number; y: number; z: number; h: number } | null = null;
      let model = -1;
      if (r.leader === 0) {
        if (this.mode === "drive" && this.car) {
          car = {
            x: this.car.x,
            y: this.car.y,
            z: this.car.z,
            h: this.car.heading,
          };
          model = this.carModel;
        }
      } else {
        const s = this.remote(r.leader)?.s;
        if (s && s.car >= 0) {
          car = s;
          model = s.car;
        }
      }
      if (car && model >= 0)
        out.set(r.n, this.seatAt(car, model, r.n.look, r.seat));
    }
    return out;
  }

  /** A step to do unseen: the red fans in front of whoever's watching. */
  private drawSightCones(): void {
    const sneak = this.quests?.sneaking();
    const list = sneak
      ? this.npcs.list
          .filter(
            (n) =>
              n.group === sneak.group && n.state !== "down" && n.state !== "ko",
          )
          .map((n) => ({ x: n.w.x, y: n.w.y, z: n.w.z, h: n.w.heading }))
      : [];
    this.sightCones.update(list, sneak?.radius ?? 0, sneak?.sight ?? 0);
  }

  /** The quest's cones and barrels: knocked flying by whoever drives into them. */
  private drawScenery(dt: number): void {
    const cars: Bumper[] = [];
    if (this.mode === "drive" && this.car) {
      const spec = CARS[this.carModel];
      cars.push({
        x: this.car.x,
        y: this.car.y,
        heading: this.car.heading,
        vx: this.car.vx,
        vy: this.car.vy,
        hl: spec.len / 2,
        hw: spec.wid / 2,
      });
    }
    if (this.scenery.update(dt, cars) > 0) this.audio.crash(4);
  }

  private setScenery(items: SceneryItem[] | null): void {
    this.scenery.set(items);
  }

  /** A sheet off the top of the load, into the wind. */
  private loseCargo(): void {
    const s = this.car;
    if (!s) return;
    const sp = carSpeed(s);
    this.flying.push({
      x: s.x - Math.cos(s.heading) * 1.2,
      y: s.y - Math.sin(s.heading) * 1.2,
      z: s.z + 1.6,
      vx: Math.cos(s.heading) * sp * 0.6 + (Math.random() - 0.5) * 4,
      vy: Math.sin(s.heading) * sp * 0.6 + (Math.random() - 0.5) * 4,
      vz: 5 + Math.random() * 3,
      spin: (Math.random() - 0.5) * 12,
      t: 0,
    });
    this.audio.crash(8);
  }

  private drawProps(): void {
    const list = this.quests?.props() ?? [];
    if (!this.propMeshes) {
      if (!list.length) return;
      const coneStack = new THREE.ConeGeometry(0.3, 0.75, 12).translate(
        0,
        0.375,
        0,
      );
      const book = new THREE.BoxGeometry(0.45, 0.12, 0.6).translate(0, 0.9, 0);
      const crate = new THREE.BoxGeometry(0.7, 0.6, 0.7).translate(0, 0.3, 0);
      // a lawn flamingo: a pink body on a neck, a head, two wire legs
      const flamingo = mergeGeometries(
        [
          new THREE.SphereGeometry(0.22, 10, 8)
            .scale(1.5, 1, 0.9)
            .translate(0, 0.75, 0),
          new THREE.TorusGeometry(0.2, 0.045, 6, 12, Math.PI * 1.2).translate(
            0.25,
            1.0,
            0,
          ),
          new THREE.SphereGeometry(0.09, 8, 6).translate(0.44, 1.18, 0),
          new THREE.CylinderGeometry(0.012, 0.012, 0.62, 4).translate(
            0,
            0.31,
            0.05,
          ),
          new THREE.CylinderGeometry(0.012, 0.012, 0.62, 4).translate(
            0,
            0.31,
            -0.05,
          ),
        ].map((g) => (g.index ? g.toNonIndexed() : g)),
      )!;
      // a bag of groceries: water, bread, batteries
      const groceries = new THREE.BoxGeometry(0.45, 0.5, 0.3).translate(
        0,
        0.25,
        0,
      );
      // a violation notice: a sheet of paper, at door height (it faces +x)
      const notice = new THREE.BoxGeometry(0.03, 0.5, 0.38).translate(
        0,
        1.45,
        0,
      );
      // the shuffleboard trophy: a gold cup on a stem
      const trophy = mergeGeometries(
        [
          new THREE.CylinderGeometry(0.12, 0.2, 0.15, 10).translate(0, 1.27, 0),
          new THREE.CylinderGeometry(0.06, 0.06, 0.35, 8).translate(0, 1.52, 0),
          new THREE.CylinderGeometry(0.32, 0.14, 0.45, 14).translate(
            0,
            1.92,
            0,
          ),
        ].map((g) => (g.index ? g.toNonIndexed() : g)),
      )!;
      const mk = (g: THREE.BufferGeometry, color: number) => {
        const m = new THREE.InstancedMesh(
          g,
          new THREE.MeshStandardMaterial({ color, roughness: 0.6 }),
          32,
        );
        m.count = 0;
        m.frustumCulled = false;
        m.castShadow = this.shadows;
        this.scene.add(m);
        return m;
      };
      this.propMeshes = {
        cone: mk(coneStack, 0xff6a1a),
        book: mk(book, 0x7a2b2b),
        box: mk(crate, 0xb08a5a),
        flamingo: mk(flamingo, 0xf27aa8),
        groceries: mk(groceries, 0xd9c7a0),
        notice: mk(notice, 0xfff1a8),
        trophy: mk(trophy, 0xf2c14e),
      };
    }
    const n: Record<string, number> = {
      cone: 0,
      book: 0,
      box: 0,
      flamingo: 0,
      groceries: 0,
      notice: 0,
      trophy: 0,
    };
    const m4 = new THREE.Matrix4();
    for (const p of list) {
      const mesh = this.propMeshes[p.prop];
      if (!mesh) continue;
      const h = this.world.surface(p.x, p.y, 50).h;
      // a stack: five cones, one on another
      const parts = p.prop === "cone" ? 5 : 1;
      // something still to put down: it hovers and turns where it goes
      const ghost = p.placed === false;
      for (let k = 0; k < parts && n[p.prop] < 32; k++) {
        const bob = ghost
          ? 0.3 + Math.sin(this.clock * 3 + p.x) * 0.12
          : p.prop === "book"
            ? Math.sin(this.clock * 3) * 0.08
            : 0;
        // flamingos in a storm wind: they rock and turn
        const wind =
          p.prop === "flamingo"
            ? Math.sin(this.clock * 4 + p.x) * 0.25 * (0.3 + this.sky.storm)
            : 0;
        m4.makeRotationY(
          ghost
            ? this.clock * 1.5 + p.x
            : (p.h ??
                (p.prop === "book"
                  ? this.clock
                  : p.prop === "flamingo"
                    ? p.x + wind
                    : 0)),
        ).setPosition(p.x, h + k * 0.14 + bob, -p.y);
        mesh.setMatrixAt(n[p.prop]++, m4);
      }
    }
    for (const [k, mesh] of Object.entries(this.propMeshes)) {
      mesh.count = n[k];
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** E at the mini golf: play, join a friend's round, feed the gators. */
  private golfInteract(): boolean {
    const g = this.golf;
    if (!g || g.active || this.mode !== "foot") return false;
    const w = this.walker;
    const inv =
      g.invite && g.invite.until > performance.now() ? g.invite : null;
    if (inv && (g.nearStart(w.x, w.y) || g.nearPond(w.x, w.y))) {
      g.start(inv.mode, inv.from);
      return true;
    }
    if (g.nearStart(w.x, w.y)) {
      this.golfMenu();
      return true;
    }
    if (g.nearPond(w.x, w.y)) {
      g.feed(w.x, w.y);
      return true;
    }
    return false;
  }

  /** What E does at the mini golf, for the prompt. */
  private golfPrompt(): string {
    const g = this.golf;
    if (!g) return "";
    if (g.active)
      return `<kbd>LMB</kbd>Hold to putt · <kbd>E</kbd>Quit the round`;
    if (this.mode !== "foot") return "";
    const w = this.walker;
    const inv =
      g.invite && g.invite.until > performance.now() ? g.invite : null;
    const near = g.nearStart(w.x, w.y);
    if (inv && (near || g.nearPond(w.x, w.y)))
      return `<kbd>E</kbd>Join ${this.net?.names.get(inv.from) ?? "a friend"}'s round (${inv.mode === "coop" ? "co-op" : "versus"}, $8)`;
    if (near) return `<kbd>E</kbd>Play Bongo River Golf`;
    if (g.nearPond(w.x, w.y)) return `<kbd>E</kbd>Feed the baby gators ($1)`;
    return "";
  }

  private updateGolf(dt: number, turn: number, button: boolean): void {
    const g = this.golf;
    if (!g) return;
    for (const e of this.remoteEnts) {
      if (e.kind !== EntKind.GolfBall) continue;
      const c = g.toCourse(e.x, e.y);
      g.setRemoteBall(e.owner, e.anim, c.u, c.v);
    }
    g.update(dt, turn, button);
    if (g.active) {
      const st = g.stance();
      if (st) {
        this.walker.x = st.x;
        this.walker.y = st.y;
        this.walker.vx = this.walker.vy = 0;
        this.walker.heading = st.heading;
        this.camYaw = st.heading - Math.PI / 2;
      }
    }
  }

  /** E: pick up a downed friend. */
  private interact(): void {
    if (this.mode !== "foot") return;
    const f = this.remotes.find(
      (r) =>
        r.s.mode === NetMode.Down &&
        (r.s.flags & FLAG.bleeding) !== 0 &&
        Math.hypot(r.s.x - this.walker.x, r.s.y - this.walker.y) < 2.5,
    );
    if (f) {
      this.sendEvent({ k: "revive", to: f.pid });
      this.hud.toast(`You pick ${f.name} up.`, 3);
    }
  }

  private fogGlasses(): void {
    if (this.sky.hour > 9 && this.sky.hour < 20 && this.sky.night < 0.5) {
      const el = document.createElement("div");
      el.className = "dp-fog";
      this.host.appendChild(el);
      setTimeout(() => el.remove(), 2600);
    }
  }

  private setWaypoint(x: number, y: number): void {
    const me = this.position();
    this.waypoint = { x, y };
    this.route = planRoute(this.world, me.x, me.y, x, y, {
      fromRaised: me.z > 3,
    });
    this.routeAge = 0;
  }

  // ---------------------------------------------------------- weapons

  private owned(): number[] {
    return WEAPONS.filter((w) => this.ammo.has(w.id)).map((w) => w.id);
  }

  private weapons(c: Controls, dt: number): void {
    this.fireCd -= dt;
    this.punchT = Math.max(0, this.punchT - dt * 2.5);
    const owned = this.owned();
    const downed = this.life === "downed";
    if (!downed) {
      if (c.weaponSlot && owned.includes(c.weaponSlot - 1))
        this.weapon = c.weaponSlot - 1;
      if (c.weaponNext || c.weaponPrev) {
        const i = owned.indexOf(this.weapon);
        this.weapon =
          owned[(i + (c.weaponNext ? 1 : owned.length - 1)) % owned.length];
        this.reloadT = 0;
      }
    } else if (this.weapon !== 2 && owned.includes(2)) this.weapon = 2;
    const w = WEAPONS[this.weapon];
    const a = this.ammo.get(this.weapon)!;
    this.aiming =
      (this.mode === "foot" || this.mode === "ride") &&
      (c.aim || this.forceAim || (downed && c.fire)) &&
      !w.melee;
    if (this.mode === "drive") return;
    if (this.mode === "ride" && w.melee) return;
    if (downed && (w.melee || this.weapon !== 2)) return;
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        const n = Math.min(w.mag - a.mag, a.spare);
        a.mag += n;
        a.spare -= n;
      }
      return;
    }
    if (c.reload && !w.melee && a.mag < w.mag && a.spare > 0) {
      this.reloadT = w.reload;
      return;
    }
    if (!c.fire || this.fireCd > 0) return;
    this.fireCd = w.cooldown;
    if (w.melee) {
      this.punchT = 1;
      this.melee(w.id);
      return;
    }
    if (a.mag <= 0) {
      if (a.spare > 0) this.reloadT = w.reload;
      else this.hud.toast(`Out of ${w.name.toLowerCase()} ammo.`, 2);
      return;
    }
    a.mag--;
    this.fire(w.id);
    if (a.mag === 0 && a.spare > 0) this.reloadT = w.reload;
  }

  /** A swing at whoever's in front, within reach. */
  private melee(weapon: number): void {
    const w = WEAPONS[weapon];
    const me = this.walker;
    const fx = Math.cos(me.heading);
    const fy = Math.sin(me.heading);
    const inFront = (x: number, y: number) => {
      const dx = x - me.x;
      const dy = y - me.y;
      const d = Math.hypot(dx, dy);
      return d < w.range + 0.4 && (dx * fx + dy * fy) / (d || 1) > 0.5;
    };
    this.audio.punch();
    for (const p of this.peds.movers) {
      if (!p.visible || this.peds.isDown(p.id) || !inFront(p.x, p.y)) continue;
      const hp = (this.pedHp.get(p.id) ?? PED_HP) - w.damage;
      this.pedHp.set(p.id, hp);
      if (hp <= 0) this.downPed(p.id, "ko", fx, fy);
      this.crime(hp <= 0 ? "knockout" : "assault", false);
      return;
    }
    for (const cop of this.police.cops) {
      if (cop.state !== "foot" || !inFront(cop.w.x, cop.w.y)) continue;
      this.hurtCop(cop, w.damage, false, fx, fy);
      return;
    }
    for (const n of this.npcs.list) {
      if (
        n.state === "down" ||
        n.state === "ko" ||
        n.riding ||
        !inFront(n.w.x, n.w.y)
      )
        continue;
      this.hurtNpc(n, w.damage, false, fx, fy);
      return;
    }
  }

  /** A gunshot from the player, through the crosshair. */
  private fire(weapon: number): void {
    const w = WEAPONS[weapon];
    const me =
      this.mode === "ride"
        ? { ...this.position(), heading: this.camYaw }
        : this.walker;
    const origin = this.toGame(this.camera.position);
    const look = new THREE.Vector3();
    this.camera.getWorldDirection(look);
    const muzzleV = toV3(
      me.x + Math.cos(me.heading) * 0.6 - Math.sin(me.heading) * -0.25,
      me.y + Math.sin(me.heading) * 0.6 + Math.cos(me.heading) * -0.25,
      me.z + (this.life === "downed" ? 0.4 : 1.42),
    );
    const skip = this.camera.position.distanceTo(toV3(me.x, me.y, me.z + 1.4));
    const spreadK = this.aiming ? 1 : 2.5;
    this.audio.gunshot(weapon);
    for (let k = 0; k < w.pellets; k++) {
      const d = look.clone();
      d.x += (Math.random() - 0.5) * w.spread * spreadK * 2;
      d.y += (Math.random() - 0.5) * w.spread * spreadK * 2;
      d.z += (Math.random() - 0.5) * w.spread * spreadK * 2;
      d.normalize();
      const dir = { x: d.x, y: -d.z, z: d.y };
      const max = w.range + skip;
      const hit = this.shootRay(origin, dir, max, skip);
      const end = hit
        ? hit.point
        : {
            x: origin.x + dir.x * max,
            y: origin.y + dir.y * max,
            z: origin.z + dir.z * max,
          };
      this.effects.shot(muzzleV, toV3(end.x, end.y, end.z), k === 0);
      if (k === 0)
        this.sendEvent({
          k: "shot",
          w: weapon,
          x: me.x,
          y: me.y,
          z: me.z + 1.4,
          tx: end.x,
          ty: end.y,
          tz: end.z,
        });
      if (hit) this.applyHit(hit, dir, w.damage, weapon);
    }
    this.scare = { x: me.x, y: me.y, until: this.clock + 8 };
    this.crime("gunfire", false);
  }

  private toGame(v: THREE.Vector3): Vec {
    return { x: v.x, y: -v.z, z: v.y };
  }

  /** The first thing a ray hits: a person (city, police), a car, a wall. */
  private shootRay(o: Vec, d: Vec, max: number, skip: number): RayHit | null {
    let best: RayHit | null = null;
    const at = (t: number): Vec => ({
      x: o.x + d.x * t,
      y: o.y + d.y * t,
      z: o.z + d.z * t,
    });
    const wh = rayWorld(this.world, o, d, max);
    if (wh && wh.dist > skip)
      best = {
        kind: "world",
        dist: wh.dist,
        point: wh.point,
        normal: wh.normal,
        ground: wh.ground,
      };
    const limit = () => best?.dist ?? max;
    for (const p of this.peds.movers) {
      if (!p.visible) continue;
      if (Math.abs(p.x - o.x) > max || Math.abs(p.y - o.y) > max) continue;
      const [a, b, r] = personCapsule(
        p.x,
        p.y,
        p.z,
        this.peds.isDown(p.id),
        p.heading,
      );
      const t = rayCapsule(o, d, a, b, r);
      if (t !== null && t > skip && t < limit())
        best = { kind: "ped", id: p.id, dist: t, point: at(t + 0.15) };
    }
    const cop = this.police.raycast(o, d, limit());
    if (cop && cop.dist > skip)
      best = {
        kind: "cop",
        cop: cop.cop,
        dist: cop.dist,
        point: at(cop.dist + 0.15),
      };
    const npc = this.npcs.raycast(o, d, limit());
    if (npc && npc.dist > skip)
      best = {
        kind: "npc",
        npc: npc.npc,
        dist: npc.dist,
        point: at(npc.dist + 0.15),
      };
    // the others in the room, and the police they run
    for (const r of this.remotes) {
      if (r.s.mode === NetMode.Drive || r.s.mode === NetMode.Ride) continue;
      const [a, b, rad] = personCapsule(
        r.s.x,
        r.s.y,
        r.s.z,
        r.s.mode === NetMode.Down,
        r.s.h,
      );
      const t = rayCapsule(o, d, a, b, rad);
      if (t !== null && t > skip && t < limit())
        best = { kind: "player", pid: r.pid, dist: t, point: at(t + 0.15) };
    }
    for (const e of this.remoteEnts) {
      if ((e.kind !== EntKind.CopFoot && e.kind !== EntKind.Goon) || e.hp <= 0)
        continue;
      const [a, b, rad] = personCapsule(e.x, e.y, e.z, false, e.h);
      const t = rayCapsule(o, d, a, b, rad);
      if (t !== null && t > skip && t < limit())
        best = {
          kind: "rent",
          owner: e.owner,
          id: e.id,
          dist: t,
          point: at(t + 0.15),
        };
    }
    // cars, as a sphere each (good enough for sparks)
    const carsAt: { x: number; y: number; z: number }[] = [
      ...this.traffic.movers.filter((t) => t.visible),
      ...this.parked.map((p) => p.s),
      ...this.police.cars.map((c) => c.s),
      ...this.remotes.filter((r) => r.s.mode === NetMode.Drive).map((r) => r.s),
      ...this.remoteEnts.filter((e) => carEnt(e.kind)),
    ];
    for (const c of carsAt) {
      if (Math.abs(c.x - o.x) > max || Math.abs(c.y - o.y) > max) continue;
      const t = rayCapsule(
        o,
        d,
        { x: c.x, y: c.y, z: c.z + 0.6 },
        { x: c.x, y: c.y, z: c.z + 1.0 },
        1.5,
      );
      if (t !== null && t > skip && t < limit())
        best = { kind: "car", x: c.x, y: c.y, dist: t, point: at(t) };
    }
    return best;
  }

  private applyHit(
    hit: RayHit,
    dir: Vec,
    damage: number,
    weapon: number,
  ): void {
    const p3 = toV3(hit.point.x, hit.point.y, hit.point.z);
    const d3 = new THREE.Vector3(dir.x, dir.z, -dir.y);
    if (hit.kind === "world") {
      this.effects.impact(
        p3,
        new THREE.Vector3(hit.normal.x, hit.normal.z, -hit.normal.y),
      );
      return;
    }
    if (hit.kind === "car") {
      this.effects.sparks(p3);
      return;
    }
    // a person: blood (or dust), on the ground and the wall behind
    const behind = rayWorld(this.world, hit.point, dir, 3);
    const wall =
      behind && !behind.ground
        ? {
            p: toV3(behind.point.x, behind.point.y, behind.point.z),
            n: new THREE.Vector3(behind.normal.x, 0, -behind.normal.y),
          }
        : null;
    const groundY = this.world.surface(hit.point.x, hit.point.y, hit.point.z).h;
    if (WEAPONS[weapon].bleeds) this.effects.hitPerson(p3, d3, groundY, wall);
    if (hit.kind === "player") {
      this.net?.sendHit(hit.pid, -1, weapon, damage);
      return;
    }
    if (hit.kind === "rent") {
      this.net?.sendHit(hit.owner, hit.id, weapon, damage);
      return;
    }
    if (hit.kind === "ped") {
      if (this.peds.isDown(hit.id)) return;
      const hp = (this.pedHp.get(hit.id) ?? PED_HP) - damage;
      this.pedHp.set(hit.id, hp);
      if (hp <= 0) {
        this.downPed(hit.id, "down", dir.x, dir.y);
        this.crime("downed", false);
      }
    } else if (hit.kind === "npc") {
      this.hurtNpc(hit.npc, damage, true, dir.x, dir.y);
    } else {
      this.hurtCop(hit.cop, damage, true, dir.x, dir.y);
    }
  }

  private hurtNpc(
    n: Npc,
    damage: number,
    gun: boolean,
    dx: number,
    dy: number,
  ): void {
    const out = this.npcs.hurt(n, damage, gun, dx, dy, this.clock);
    if (out === "down")
      setTimeout(() => this.effects.pool(n.w.x, n.w.y, n.w.z), 600);
    // a gator, or a thief on the run, stopped without a gun: a citizen's
    // arrest (Florida allows it, probably); anything else is a crime
    if ((n.kind === "gator" || n.flee) && !gun) return;
    // shooting at a crowd of goons is still a crime in Orlando-ish
    if (out) this.crime(out === "down" ? "downed" : "knockout", false);
    else this.crime("assault", false);
  }

  /** Someone in the city goes down: knocked out (gets up) or for good. */
  private downPed(
    id: number,
    how: "ko" | "down",
    dx: number,
    dy: number,
  ): void {
    const until = this.clock + (how === "ko" ? 22 : BODY_SECONDS);
    this.peds.knock(id, until, how === "ko");
    const p = this.peds.movers[id];
    // which way they fall: away from the hit
    const back =
      Math.cos(p.heading) * dx + Math.sin(p.heading) * dy > 0 ? -1 : 1;
    this.pedFall.set(id, { t0: this.clock, dir: back });
    if (how === "down") setTimeout(() => this.effects.pool(p.x, p.y, p.z), 600);
    this.pedHp.delete(id);
    this.sendEvent({ k: "npcDown", who: "ped", id, until, up: how === "ko" });
  }

  private hurtCop(
    cop: Cop,
    damage: number,
    gun: boolean,
    dx: number,
    dy: number,
  ): void {
    if (cop.state === "down") return;
    cop.hp -= damage;
    this.crime("hitCop", true);
    if (cop.hp <= 0) {
      const back =
        Math.cos(cop.w.heading) * dx + Math.sin(cop.w.heading) * dy > 0
          ? -1
          : 1;
      cop.fallDir = back;
      cop.downAt = this.clock;
      if (gun) {
        cop.state = "down";
        setTimeout(() => this.effects.pool(cop.w.x, cop.w.y, cop.w.z), 600);
        this.crime("downedCop", true);
      } else {
        cop.state = "ko";
        cop.koUntil = this.clock + 20;
      }
    }
  }

  /** An officer's shot (or swing, or taser) at the player. */
  private copShot(
    from: Vec,
    to: Vec,
    hit: boolean,
    weapon: number,
    damage: number,
  ): void {
    const me = this.position();
    const dist = Math.hypot(from.x - me.x, from.y - me.y);
    if (weapon !== 0) {
      this.audio.gunshot(weapon, dist);
      if (weapon !== 5)
        this.effects.shot(
          toV3(from.x, from.y, from.z),
          toV3(to.x, to.y, to.z),
          true,
        );
    } else this.audio.punch(dist);
    if (!hit) {
      if (weapon !== 0 && weapon !== 5) {
        const dir = norm({
          x: to.x - from.x,
          y: to.y - from.y,
          z: to.z - from.z,
        });
        const wh = rayWorld(this.world, to, dir, 15);
        if (wh)
          this.effects.impact(
            toV3(wh.point.x, wh.point.y, wh.point.z),
            new THREE.Vector3(wh.normal.x, wh.normal.z, -wh.normal.y),
          );
      }
      return;
    }
    if (weapon === 5) {
      this.hurt(MAX_HP, "taser");
      return;
    }
    if (weapon === 0) {
      this.hurt(damage, "melee");
      return;
    }
    if (this.mode === "drive" && this.car) {
      this.car.hp = Math.max(0, this.car.hp - damage * 0.6);
      this.hurt(damage * 0.4, "gun");
      this.effects.sparks(toV3(to.x, to.y, to.z));
      return;
    }
    const dir = norm({ x: to.x - from.x, y: to.y - from.y, z: to.z - from.z });
    const p3 = toV3(me.x, me.y, me.z + 1.2);
    this.effects.hitPerson(
      p3,
      new THREE.Vector3(dir.x, dir.z, -dir.y),
      me.z,
      null,
    );
    this.fallDir =
      Math.cos(me.heading) * dir.x + Math.sin(me.heading) * dir.y > 0 ? -1 : 1;
    this.hurt(damage, "gun");
  }

  private crime(kind: Crime, copSaw: boolean): void {
    const before = this.wanted.stars;
    const after = this.wanted.crime(kind, copSaw);
    if (after > before && before === 0)
      this.hud.toast("The police are after you.", 3);
  }

  // ---------------------------------------------------------- life

  /** Damage to the player, and what it does. */
  private hurt(
    damage: number,
    kind: "gun" | "melee" | "taser" | "car" | "fall",
  ): void {
    if (this.life === "out" || this.life === "ko") return;
    if (this.life === "downed") {
      if (kind === "gun" || kind === "car") {
        this.downDamage += damage;
        if (this.downDamage >= 30) this.goOut("hospital", "shot");
      }
      return;
    }
    this.hp -= damage;
    if (this.hp > 0) return;
    this.hp = 0;
    this.aiming = false;
    if (this.mode === "drive" && this.car) this.enterOrExitForce();
    if (kind === "gun") {
      // down, bleeding: crawl, fire a pistol, wait for a friend
      this.life = "downed";
      this.lifeT = BLEED_SECONDS;
      this.downDamage = 0;
      if (this.settings.blood)
        setTimeout(
          () => this.effects.pool(this.walker.x, this.walker.y, this.walker.z),
          500,
        );
    } else if (kind === "taser" && this.wanted.stars > 0) {
      this.life = "ko";
      this.lifeT = 2;
      this.goOutLater = "busted";
    } else {
      this.life = "ko";
      this.lifeT = KO_SECONDS;
      this.fallDir = Math.random() < 0.5 ? 1 : -1;
    }
  }

  private goOutLater: "busted" | null = null;

  private enterOrExitForce(): void {
    if (!this.car) return;
    const c = this.car;
    this.walker = newWalker(
      c.x - Math.sin(c.heading) * 1.8,
      c.y + Math.cos(c.heading) * 1.8,
      c.z,
      c.heading,
    );
    this.parked.push({
      id: this.nextParkedId++,
      model: this.carModel,
      color: this.carColor,
      s: c,
      spin: this.carSpin,
      questId: this.carQuestId ?? undefined,
    });
    this.trimParked();
    this.car = null;
    this.carQuestId = null;
    this.mode = "foot";
  }

  private updateLife(dt: number): void {
    if (this.life === "ok") {
      this.hud.center("");
      // slowly back up to full when nobody's after you
      if (this.wanted.stars === 0 && this.hp < MAX_HP)
        this.hp = Math.min(MAX_HP, this.hp + dt * 0.8);
      return;
    }
    this.lifeT -= dt;
    if (this.life === "ko") {
      this.hud.center(
        `<h2>Knocked out</h2><p>${Math.max(0, Math.ceil(this.lifeT))}</p>`,
      );
      if (this.lifeT <= 0) {
        if (
          this.goOutLater === "busted" ||
          (this.wanted.stars > 0 &&
            this.police.cops.some(
              (p) =>
                p.state === "foot" &&
                Math.hypot(p.w.x - this.walker.x, p.w.y - this.walker.y) < 12,
            ))
        ) {
          this.goOutLater = null;
          this.goOut("busted", "busted");
          return;
        }
        // you come to where you fell, a little lighter
        const lifted = Math.min(
          this.money,
          20 + Math.floor(Math.random() * 100),
        );
        this.money -= lifted;
        this.life = "ok";
        this.hp = 35;
        this.hud.toast(
          lifted > 0
            ? `You come to. Someone lifted $${lifted} from your pockets.`
            : "You come to.",
          5,
        );
      }
    } else if (this.life === "downed") {
      this.hud.center(
        `<h2>Down</h2><p>Bleeding out in ${Math.max(0, Math.ceil(this.lifeT))}s · a friend can pick you up · G to give up</p>`,
      );
      if (this.lifeT <= 0) this.goOut("hospital", "bled");
    }
  }

  /** To hospital (minus the deductible) or jail (minus bail and the guns). */
  private goOut(where: "hospital" | "busted", cause: HeadlineCause): void {
    if (this.life === "out") return;
    this.life = "out";
    if (this.cut) {
      this.cut.el.remove();
      this.cut = null;
    }
    this.quests?.abandon(
      where === "hospital" ? "You ended up in hospital." : "You got busted.",
    );
    const me = this.position();
    const ctx = {
      place: this.world.districtAt(me.x, me.y),
      car: this.mode === "drive" ? CARS[this.carModel].name : null,
      money: 0,
      stars: this.wanted.stars,
    };
    // some cash, not all of it: a fee and a tenth of what you carry
    const fee = Math.min(
      this.money,
      Math.round((where === "hospital" ? 200 : 150) + this.money * 0.1),
    );
    this.money -= fee;
    const title =
      where === "hospital" ? "Mostly Regional Medical Center" : "Busted";
    const sub =
      where === "hospital"
        ? `The deductible: $${fee}`
        : `Bail: $${fee}. They kept the guns.`;
    const news = headline(cause, ctx);
    if (this.mode === "drive") this.enterOrExitForce();
    this.fadeEl?.remove();
    const el = document.createElement("div");
    el.className = "dp-out";
    el.innerHTML = `<div><h2>${title}</h2><p>${sub}</p><blockquote>${news}</blockquote></div>`;
    this.host.appendChild(el);
    this.fadeEl = el;
    setTimeout(() => {
      this.wanted.clear();
      this.police.clear();
      if (where === "busted") {
        for (const id of [...this.ammo.keys()])
          if (id > 1) this.ammo.delete(id);
        this.weapon = 0;
      }
      this.spawn(where === "hospital" ? "hospital" : "police_hq");
      this.hp = where === "hospital" ? MAX_HP : 70;
      this.life = "ok";
      this.aiming = false;
      this.camPos.set(0, 0, 0);
      setTimeout(() => {
        el.classList.add("gone");
        setTimeout(() => el.remove(), 800);
      }, 2200);
    }, 2600);
  }

  // ---------------------------------------------------------- pickups

  private updatePickups(dt: number): void {
    if (this.mode !== "foot" || this.life !== "ok") return;
    const me = this.walker;
    for (const p of this.pickups) {
      if (p.back > 0) {
        p.back -= dt;
        continue;
      }
      if (Math.hypot(p.x - me.x, p.y - me.y) > 1.6) continue;
      p.back = 90;
      if (p.give < 0) {
        this.hp = MAX_HP;
        this.hud.toast(
          "A Two-Hand Sub from Grove Market. You feel whole again.",
          3,
        );
        continue;
      }
      const w = WEAPONS[p.give];
      const a = this.ammo.get(p.give);
      if (a) a.spare += p.ammo;
      else
        this.ammo.set(p.give, {
          mag: Math.min(w.mag, p.ammo),
          spare: Math.max(0, p.ammo - w.mag),
        });
      this.hud.toast(
        w.mag ? `Picked up: ${w.name} (+${p.ammo})` : `Picked up: ${w.name}`,
        3,
      );
    }
  }

  // ---------------------------------------------------------- the room

  /** Joins (or makes) a room: its seed and clock run the city. Offline if it can't. */
  private async connect(): Promise<void> {
    const solo = this.opts.join === "solo";
    const net = new Net();
    try {
      const room = await net.connect(
        this.opts.token,
        solo ? "new" : this.opts.join,
        solo,
      );
      this.net = net;
      this.seed = room.seed;
      this.clock = net.clock();
      net.handlers = {
        event: (from, e) => this.onEvent(from, e),
        hit: (from, ent, w, d) => this.onHit(from, ent, w, d),
        chat: (from, m) => this.chatLine(this.net?.names.get(from) ?? "?", m),
        joined: (m) => this.hud.toast(`${m.name} joined the room.`),
        left: (pid) => {
          this.labels.get(pid)?.remove();
          this.labels.delete(pid);
          if (this.rideWith === pid) this.stopRiding();
        },
        closed: (why) => this.hud.toast(`${why} You're on your own now.`, 6),
      };
      if (!room.solo) {
        history.replaceState(null, "", `/dorpu?room=${room.code}`);
        setTimeout(
          () =>
            this.hud.toast(
              `Room ${room.code}: friends join with this code (or this page's link).`,
              8,
            ),
          8500,
        );
      }
    } catch (e) {
      net.close();
      this.net = null;
      this.seed = 0x5eed;
      this.offlineNote = e instanceof Error ? e.message : String(e);
    }
  }

  private offlineNote = "";

  private onEvent(from: number, e: DorpuEvent): void {
    switch (e.k) {
      case "npcDown":
        if (e.who === "ped") {
          const p = this.peds.movers[e.id];
          if (!p) return;
          this.peds.knock(e.id, e.until, e.up);
          this.pedFall.set(e.id, { t0: this.clock, dir: 1 });
          if (!e.up) setTimeout(() => this.effects.pool(p.x, p.y, p.z), 600);
        } else this.traffic.knock(e.id, e.until, e.up);
        return;
      case "npcTake":
        this.traffic.take(e.id);
        return;
      case "shot": {
        const me = this.position();
        this.audio.gunshot(e.w, Math.hypot(e.x - me.x, e.y - me.y));
        this.effects.shot(toV3(e.x, e.y, e.z), toV3(e.tx, e.ty, e.tz), true);
        return;
      }
      case "takeParked": {
        const i = this.parked.findIndex((p) => p.id === e.id);
        if (i >= 0) this.parked.splice(i, 1);
        return;
      }
      case "qobj":
      case "qsay":
      case "qvote":
      case "qdone":
        this.quests?.onEvent(from, e, this.net?.names.get(from) ?? "A friend");
        return;
      case "golf":
        this.golf?.onEvent(from, e);
        return;
      case "revive":
        if (this.life === "downed") {
          this.life = "ok";
          this.hp = 35;
          this.hud.toast(
            `${this.net?.names.get(from) ?? "A friend"} picked you up.`,
            4,
          );
        }
        return;
      default:
        return;
    }
  }

  /** Someone in the room hit this player (ent -1) or the police it runs. */
  private onHit(_from: number, ent: number, w: number, d: number): void {
    const spec = WEAPONS[w];
    if (!spec) return;
    if (ent < 0) {
      if (spec.bleeds && this.mode === "foot") {
        const me = this.walker;
        this.effects.hitPerson(
          toV3(me.x, me.y, me.z + 1.2),
          new THREE.Vector3(0, 0.2, 0),
          me.z,
          null,
        );
      }
      this.hurt(d, spec.melee ? "melee" : "gun");
      return;
    }
    const cop = this.police.cops.find((p) => p.id === ent);
    if (cop) this.hurtCop(cop, d, !spec.melee, 0, 0);
    const npc = this.npcs.list.find((n) => n.id === ent);
    if (npc && !npc.riding) this.hurtNpc(npc, d, !spec.melee, 0, 0);
  }

  private sendEvent(e: DorpuEvent): void {
    this.net?.sendEvent(e);
  }

  /** This player, as the room sees them. */
  private netState(): { s: NetState; e: NetEnt[] } {
    const me = this.position();
    const driving = this.mode === "drive" && this.car;
    const w = this.walker;
    const sp = Math.hypot(w.vx, w.vy);
    let anim = Anim.Idle;
    if (this.mode === "foot") {
      if (w.swimming) anim = Anim.Swim;
      else if (this.aiming) anim = Anim.Aim;
      else if (this.punchT > 0) anim = Anim.Swing;
      else if (!w.onGround) anim = Anim.Jump;
      else if (sp > 5) anim = Anim.Run;
      else if (sp > 0.3) anim = Anim.Walk;
    }
    let flags = 0;
    if (driving && this.carModel === 6) flags |= FLAG.siren;
    if (this.life === "downed") flags |= FLAG.bleeding;
    if (this.aiming && this.fireCd > 0) flags |= FLAG.firing;
    const s: NetState = {
      x: me.x,
      y: me.y,
      z: me.z,
      h: me.heading,
      vx: driving ? this.car!.vx : w.vx,
      vy: driving ? this.car!.vy : w.vy,
      mode:
        this.life === "ko" || this.life === "downed"
          ? NetMode.Down
          : this.mode === "drive"
            ? NetMode.Drive
            : this.mode === "ride"
              ? NetMode.Ride
              : NetMode.Foot,
      car: driving ? this.carModel : -1,
      color: driving ? this.carColor : 0,
      anim,
      hp: Math.round(this.hp),
      weapon: this.weapon,
      stars: this.wanted.stars,
      ride: this.mode === "ride" ? this.rideWith : 0,
      aim: this.camYaw,
      flags,
      look: this.look,
      steer: driving ? this.car!.steer : 0,
    };
    const e: NetEnt[] = [];
    for (const c of this.police.cars)
      e.push([
        c.id,
        EntKind.CopCar,
        c.s.x,
        c.s.y,
        c.s.z,
        c.s.heading,
        c.siren ? 1 : 0,
        c.s.hp,
        6,
        0xf6f3ec,
      ]);
    for (const p of this.police.cops) {
      if (p.state === "car") continue;
      const down = p.state === "down" || p.state === "ko";
      const sp2 = Math.hypot(p.w.vx, p.w.vy);
      e.push([
        p.id,
        EntKind.CopFoot,
        p.w.x,
        p.w.y,
        p.w.z,
        p.w.heading,
        down
          ? 99
          : p.aiming
            ? Anim.Aim
            : sp2 > 4
              ? Anim.Run
              : sp2 > 0.3
                ? Anim.Walk
                : Anim.Idle,
        down ? 0 : p.hp,
        0,
        p.look,
      ]);
    }
    for (const p of this.parked)
      e.push([
        p.id,
        p.questId ? EntKind.QuestCar : EntKind.Parked,
        p.s.x,
        p.s.y,
        p.s.z,
        p.s.heading,
        0,
        p.s.hp,
        p.model,
        p.color,
      ]);
    const seats = this.riderSeats();
    for (const n of this.npcs.list) {
      const down = n.state === "down" || n.state === "ko";
      const sp2 = Math.hypot(n.w.vx, n.w.vy);
      // riding: sent sitting in their seat
      const seat = seats.get(n);
      e.push([
        n.id,
        EntKind.Goon,
        seat ? seat.x : n.w.x,
        seat ? seat.y : n.w.y,
        seat ? seat.z : n.w.z,
        seat ? seat.heading : n.w.heading,
        seat
          ? RIDE_ANIM
          : down
            ? 99
            : n.aiming
              ? Anim.Aim
              : sp2 > 4
                ? Anim.Run
                : sp2 > 0.3
                  ? Anim.Walk
                  : Anim.Idle,
        n.state === "down" ? 0 : Math.max(1, n.hp),
        NPC_KINDS.indexOf(n.kind),
        n.kind === "gator"
          ? n.big
            ? 1
            : 0
          : n.kind === "giver"
            ? Math.max(
                0,
                this.quests?.givers.findIndex((g) => g.id === n.as) ?? 0,
              )
            : n.look,
      ]);
    }
    const ball = this.golf?.myBall();
    if (ball) {
      const at = this.golf!.toWorld(ball.x, ball.y);
      e.push([
        GOLF_BALL_ID,
        EntKind.GolfBall,
        at.x,
        at.y,
        0.2,
        0,
        ball.hole,
        100,
        0,
        0,
      ]);
    }
    // the room takes so many: the nearest first
    if (e.length > MAX_ENTS) {
      e.sort(
        (a, b) =>
          Math.hypot(a[2] - me.x, a[3] - me.y) -
          Math.hypot(b[2] - me.x, b[3] - me.y),
      );
      e.length = MAX_ENTS;
    }
    return { s, e };
  }

  private remote(pid: number): RemoteView | undefined {
    return this.remotes.find((r) => r.pid === pid);
  }

  private stopRiding(): void {
    const r = this.remote(this.rideWith);
    const x = r ? r.s.x : this.walker.x;
    const y = r ? r.s.y : this.walker.y;
    const h = r ? r.s.h : this.walker.heading;
    this.walker = newWalker(
      x + Math.sin(h) * 2,
      y - Math.cos(h) * 2,
      r ? r.s.z : this.walker.z,
      h,
    );
    this.mode = "foot";
    this.rideWith = 0;
  }

  /** Only the last two cars you left stay (quest cars stay till the quest's done). */
  private trimParked(): void {
    const plain = this.parked.filter((p) => !p.questId);
    while (plain.length > 2) {
      const old = plain.shift()!;
      this.parked.splice(this.parked.indexOf(old), 1);
    }
  }

  // ---------------------------------------------------------- quests

  private questHost() {
    return {
      world: this.world,
      hud: this.hud,
      dialogue: this.dialogue,
      me: () => ({
        ...this.position(),
        onFoot: this.mode === "foot" && this.life === "ok",
      }),
      myCar: () =>
        this.mode === "drive" && this.car
          ? { questId: this.carQuestId, air: this.car.air }
          : null,
      stars: () => this.wanted.stars,
      friends: () =>
        this.remotes.map((r) => ({
          x: r.s.x,
          y: r.s.y,
          // riding with us in our quest car counts as being in it
          car:
            r.s.mode === NetMode.Ride && r.s.ride === this.net?.pid
              ? this.carQuestId
              : null,
          air: 0,
        })),
      spawnQuestCar: (
        id: string,
        model: number,
        color: number,
        x: number,
        y: number,
        heading: number,
        opts: QuestCarOpts = {},
      ) => {
        const extra = (): Partial<Parked> => {
          const dr = opts.drive;
          const g = opts.driverAs
            ? this.quests?.giverLook(opts.driverAs)
            : null;
          return {
            ...(dr
              ? {
                  ai: newDriver(dr.mode, dr.speed ?? 14, dr.to ?? null),
                  aiTarget: dr.target,
                }
              : {}),
            ...(g
              ? {
                  driverLook: {
                    look: g.look,
                    colors: g.colors,
                    as: opts.driverAs,
                  },
                }
              : opts.driver
                ? {
                    driverLook: {
                      look: Math.floor(Math.random() * 1e6),
                      uniform: opts.driver === "goon" ? "goon" : undefined,
                    },
                  }
                : {}),
            blinker: opts.blinker,
          };
        };
        // on the nearest street's kerbside lane, facing along it
        const n = this.world.nearestRoad(x, y, 60);
        if (n) {
          const e = this.world.edges[n.e];
          const p = this.world.pointOn(e, n.along, e.half - 1.6);
          const along =
            Math.cos(heading - p.heading) >= 0
              ? p.heading
              : p.heading + Math.PI;
          const q =
            Math.cos(heading - p.heading) >= 0
              ? p
              : this.world.pointOn(e, n.along, -(e.half - 1.6));
          this.parked.push({
            id: this.nextParkedId++,
            model,
            color,
            s: newCar(q.x, q.y, q.h, along),
            spin: 0,
            questId: id,
            ...extra(),
          });
          return;
        }
        this.parked.push({
          id: this.nextParkedId++,
          model,
          color,
          s: newCar(x, y, this.world.surface(x, y, 50, 100).h, heading),
          spin: 0,
          questId: id,
          ...extra(),
        });
      },
      questCars: () => {
        const out: Record<
          string,
          {
            x: number;
            y: number;
            wrecked: boolean;
            stopped: boolean;
            speed: number;
            impact: number;
          }
        > = {};
        for (const p of this.parked)
          if (p.questId)
            out[p.questId] = {
              x: p.s.x,
              y: p.s.y,
              wrecked: p.s.hp <= 0 || p.s.sunk,
              // a driven one's stopped when its driver's given up
              stopped: p.ai ? p.ai.gaveUp : Math.abs(carSpeed(p.s)) < 1,
              speed: Math.abs(carSpeed(p.s)),
              impact: 0,
            };
        if (this.car && this.carQuestId)
          out[this.carQuestId] = {
            x: this.car.x,
            y: this.car.y,
            wrecked: this.car.hp <= 0 || this.car.sunk,
            stopped: Math.abs(carSpeed(this.car)) < 1,
            speed: Math.abs(carSpeed(this.car)),
            impact: this.carImpact,
          };
        return out;
      },
      clearQuestCars: () => {
        // what's parked goes; the one you're in becomes yours
        this.parked = this.parked.filter((p) => !p.questId);
        this.carQuestId = null;
        this.npcs.clear();
      },
      spawnNpcs: (
        def: {
          group: string;
          kind: NpcKind;
          count: number;
          armed?: boolean;
          hostile?: boolean;
          spread?: number;
          big?: boolean;
          flee?: boolean;
          as?: string;
          patrol?: { x: number; y: number };
        },
        x: number,
        y: number,
      ) => this.npcs.spawn(def, x, y),
      catchNpc: (group: string, into: string) => {
        const me = this.position();
        this.npcs.catch(group, into, [
          { pid: 0, x: me.x, y: me.y },
          ...this.remotes.map((r) => ({ pid: r.pid, x: r.s.x, y: r.s.y })),
        ]);
      },
      stowNpcs: (group: string) => this.npcs.stow(group),
      cargoLost: (
        _car: string,
        left: number,
        what: string,
        line?: string,
        style?: "sheets" | "fireworks",
      ) => {
        // somebody's patience: they say so
        if (line) {
          this.hud.toast(line, 3);
          return;
        }
        // a crate of fireworks off the back: it goes up
        if (style === "fireworks" && this.car) {
          const c = this.car;
          this.fireworks.burst(
            c.x - Math.cos(c.heading) * 3,
            c.y - Math.sin(c.heading) * 3,
            c.z + 4,
            0.7,
          );
          this.audio.crash(10);
          this.hud.toast(
            left > 0
              ? `A crate went up! ${left} ${what} left`
              : `That was the last of the ${what}`,
            2,
          );
          return;
        }
        this.loseCargo();
        this.hud.toast(
          left > 0
            ? `Lost one! ${left} ${what} left`
            : `That was the last of the ${what}`,
          2,
        );
      },
      fireworks: (x: number, y: number, seconds: number) =>
        this.fireworks.start(x, y, seconds),
      weather: (storm: number | null) => {
        this.sky.stormOverride = storm;
      },
      npcStanding: () => this.npcs.standing(),
      npcPositions: () => this.npcs.positions(),
      npcDowned: () => this.npcs.downed(),
      scenery: (items: SceneryItem[] | null) => this.setScenery(items),
      raiseWanted: (stars: number) => {
        if (this.wanted.stars < stars) {
          this.wanted.stars = stars;
          this.wanted.searchLeft = 30;
        }
      },
      pay: (money: number) => {
        this.money += money;
      },
      setTarget: (m: { x: number; y: number; r: number } | null) => {
        this.target = m;
        if (m) this.setWaypoint(m.x, m.y);
        else {
          this.waypoint = null;
          this.route = null;
        }
      },
      cutscene: (
        shots: {
          x: number;
          y: number;
          z: number;
          lx: number;
          ly: number;
          lz: number;
          seconds: number;
          caption?: string;
        }[],
        done: () => void,
      ) => {
        const el = document.createElement("div");
        el.className = "dp-cut";
        this.host.appendChild(el);
        this.cut = { shots, i: 0, t: 0, done, el };
      },
      send: (e: DorpuEvent) => this.sendEvent(e),
      others: () => this.remotes.map((r) => r.pid),
      pid: () => this.net?.pid ?? 0,
      progress: (done: string[]) => this.save?.update(this.money, done, true),
      faceTalk: (x: number, y: number) => {
        // over the player's shoulder, at the one they're talking to
        const me = this.walker;
        const a = Math.atan2(y - me.y, x - me.x);
        this.walker.heading = a;
        this.camYaw = a - 0.55;
        this.camPitch = -0.08;
        this.idleLook = 0;
      },
    };
  }

  /** A cutscene: letterbox, a slow camera move per shot, a caption. */
  private updateCutscene(dt: number): void {
    const cut = this.cut;
    if (!cut) return;
    cut.t += dt;
    const shot = cut.shots[cut.i];
    if (!shot || cut.t >= shot.seconds) {
      cut.i++;
      cut.t = 0;
      if (cut.i >= cut.shots.length) {
        cut.el.remove();
        this.cut = null;
        this.camPos.set(0, 0, 0);
        cut.done();
        return;
      }
    }
    const s = cut.shots[cut.i];
    const html = `<div class="dp-cut-bar"></div><div class="dp-cut-bar bottom">${s.caption ? `<span>${s.caption.replace(/</g, "&lt;")}</span>` : ""}</div>`;
    if (cut.el.innerHTML !== html) cut.el.innerHTML = html;
  }

  private cutsceneCamera(): boolean {
    const cut = this.cut;
    if (!cut) return false;
    const s = cut.shots[cut.i];
    if (!s) return false;
    const k = Math.min(1, cut.t / s.seconds);
    // a slow push in towards what it looks at
    const x = s.x + (s.lx - s.x) * k * 0.25;
    const y = s.y + (s.ly - s.y) * k * 0.25;
    this.camera.position.copy(
      toV3(x, y, s.z + this.world.surface(x, y, 50, 100).h),
    );
    this.camera.lookAt(toV3(s.lx, s.ly, s.lz));
    if (Math.abs(this.camera.fov - 48) > 0.1) {
      this.camera.fov = 48;
      this.camera.updateProjectionMatrix();
    }
    return true;
  }

  /** The quest's target: a tall column of light. */
  private drawBeacon(): void {
    if (!this.beacon) {
      const g = new THREE.CylinderGeometry(1, 1, 60, 24, 1, true).translate(
        0,
        30,
        0,
      );
      const m = new THREE.MeshBasicMaterial({
        color: 0xffd27a,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this.beacon = new THREE.Mesh(g, m);
      this.beacon.frustumCulled = false;
      this.scene.add(this.beacon);
    }
    const t = this.target;
    this.beacon.visible = !!t;
    if (t) {
      this.beacon.position.copy(
        toV3(t.x, t.y, this.world.surface(t.x, t.y, 50, 100).h),
      );
      this.beacon.scale.set(
        Math.max(1.2, t.r * 0.35),
        1,
        Math.max(1.2, t.r * 0.35),
      );
    }
  }

  // ---------------------------------------------------------- chat

  private buildChat(): void {
    const el = document.createElement("div");
    el.className = "dp-chat";
    el.innerHTML = `<div class="dp-chat-lines"></div><input class="dp-chat-input" maxlength="200" placeholder="Say something (Enter to send, Esc to cancel)" />`;
    this.host.appendChild(el);
    this.chatEl = el;
    this.chatInput = el.querySelector("input");
    this.chatInput!.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        const m = this.chatInput!.value.trim();
        if (m) {
          this.net?.chat(m);
          this.chatLine("You", m);
        }
        this.closeChat();
      } else if (e.key === "Escape") this.closeChat();
    });
    if (this.offlineNote)
      this.hud.toast(`${this.offlineNote} Playing offline.`, 6);
  }

  private openChat(): void {
    if (!this.chatEl || !this.net) return;
    this.chatEl.classList.add("open");
    this.input.typing = true;
    this.input.unlock();
    setTimeout(() => this.chatInput?.focus(), 0);
  }

  private closeChat(): void {
    if (!this.chatEl) return;
    this.chatEl.classList.remove("open");
    this.chatInput!.value = "";
    this.chatInput!.blur();
    this.input.typing = false;
    this.input.lock();
  }

  private chatLine(who: string, text: string): void {
    const lines = this.chatEl?.querySelector(".dp-chat-lines");
    if (!lines) return;
    const row = document.createElement("div");
    row.className = "dp-chat-line";
    const b = document.createElement("b");
    b.textContent = `${who}: `;
    row.append(b, document.createTextNode(text));
    lines.appendChild(row);
    while (lines.children.length > 8) lines.firstChild?.remove();
    setTimeout(() => row.classList.add("old"), 12000);
  }

  // ---------------------------------------------------------- drawing

  private render(dt: number): void {
    const me = this.position();
    const focus = toV3(me.x, me.y, me.z);
    this.updateCamera(dt);
    this.sky.update(this.clock + this.dayShift, focus, dt);
    // the shaders' clock: the room's (the signal lamps run on it, like the
    // traffic does); wrapped at a whole number of signal cycles
    env.uTime.value = this.clock % (SIGNAL_CYCLE * 100);
    if (this.sky.updateEnv(this.renderer)) {
      this.cars.setEnv(this.sky.envMap);
      setCityEnv(this.sky.envMap);
    }
    this.city.update(me.x, me.y);
    this.landmarks.update(this.clock, dt);

    // people
    this.people.begin(this.camera.position.x, -this.camera.position.z);
    if (this.mode === "foot") {
      const w = this.walker;
      const sp = Math.hypot(w.vx, w.vy);
      const down =
        this.life === "ko" ||
        this.life === "downed" ||
        (this.life === "out" && this.fadeEl !== null);
      this.people.add({
        x: w.x,
        y: w.y,
        z: w.z,
        heading: w.heading,
        phase: this.walkPhase,
        swing: Math.min(1, sp / 5),
        pose: down
          ? "down"
          : w.swimming
            ? "swim"
            : this.aiming
              ? "aim"
              : "stand",
        fall: 1,
        fallDir: this.fallDir,
        pitch: this.camPitch + 0.18,
        look: this.look,
        punch: this.punchT > 0 ? 1 - this.punchT : undefined,
        // downed and moving: dragging yourself along
        crawl:
          this.life === "downed" && sp > 0.15
            ? this.walkPhase * 0.6
            : undefined,
      });
    } else if (this.mode === "drive" && this.car) {
      this.people.add(this.driverAt(this.car, this.carModel, this.look));
    } else if (this.mode === "ride") {
      const r = this.remote(this.rideWith);
      if (r && r.s.car >= 0)
        this.people.add(this.seatAt(r.s, r.s.car, this.look, 1));
    }
    // fewer, nearer people on the lower tiers
    const range = 170 * this.gfx.crowd;
    for (const p of this.peds.movers) {
      if (!p.visible) continue;
      const dx = p.x - me.x;
      const dy = p.y - me.y;
      if (dx * dx + dy * dy > range * range) continue;
      const down = this.peds.isDown(p.id);
      const f = this.pedFall.get(p.id);
      if (!down && f) this.pedFall.delete(p.id);
      const pd: PersonDraw = {
        x: p.x,
        y: p.y,
        z: p.z,
        heading: p.heading,
        phase: this.clock * p.speed * 2.3 + p.look,
        swing: Math.min(1, p.speed / 2),
        pose: down ? "down" : "stand",
        fall: f ? Math.min(1, (this.clock - f.t0) / 0.55) : 1,
        fallDir: f ? f.dir : p.look % 2 ? 1 : -1,
        look: p.look,
      };
      this.people.add(pd);
    }
    for (const cop of this.police.cops) {
      if (cop.state === "car") continue;
      const sp = Math.hypot(cop.w.vx, cop.w.vy);
      this.people.add({
        x: cop.w.x,
        y: cop.w.y,
        z: cop.w.z,
        heading: cop.w.heading,
        phase: this.clock * sp * 2.3 + cop.id,
        swing: Math.min(1, sp / 5),
        pose:
          cop.state === "down" || cop.state === "ko"
            ? "down"
            : cop.aiming
              ? "aim"
              : "stand",
        fall:
          cop.state === "down" || cop.state === "ko"
            ? Math.min(1, (this.clock - cop.downAt) / 0.55)
            : 1,
        fallDir: cop.fallDir,
        look: cop.look,
        uniform: "cop",
        punch: cop.punch > 0 ? 1 - cop.punch : undefined,
      });
    }
    this.gators.begin(dt);
    const seats = this.riderSeats();
    for (const n of this.npcs.list) {
      const sp = Math.hypot(n.w.vx, n.w.vy);
      const down = n.state === "down" || n.state === "ko";
      const seat = seats.get(n);
      // a giver in person (or anyone a quest dresses as one)
      const giver = n.as ? (this.quests?.giverLook(n.as) ?? null) : null;
      if (seat) {
        this.people.add({
          ...seat,
          ...(giver ?? { look: n.look }),
          uniform: n.kind === "tourist" ? "tourist" : undefined,
        });
        continue;
      }
      if (n.riding) continue;
      if (n.kind === "gator") {
        this.gators.add({
          x: n.w.x,
          y: n.w.y,
          z: n.w.z,
          heading: n.w.heading,
          scale: n.big ? 1.45 : 1,
          speed: sp,
          ko: down,
          seed: n.id,
        });
        continue;
      }
      this.people.add({
        x: n.w.x,
        y: n.w.y,
        z: n.w.z,
        heading: n.w.heading,
        phase: this.clock * sp * 2.3 + n.id,
        swing: Math.min(1, sp / 5),
        pose: down ? "down" : n.aiming ? "aim" : "stand",
        fall: down ? Math.min(1, (this.clock - n.downAt) / 0.55) : 1,
        fallDir: n.fallDir,
        look: giver ? giver.look : n.look,
        colors: giver?.colors,
        uniform:
          n.kind === "snowbird" || n.kind === "giver" || giver
            ? undefined
            : n.kind,
        punch: n.punch > 0 ? 1 - n.punch : undefined,
      });
    }
    if (this.quests) {
      const away = new Set([
        ...this.npcs.list.filter((n) => n.as).map((n) => n.as),
        ...this.parked.map((p) => p.driverLook?.as ?? ""),
      ]);
      for (const g of this.quests.giverDraws(this.clock, away))
        this.people.add(g);
    }
    this.drawSightCones();
    this.drawScenery(dt);
    this.tallGrass.update(this.quests?.lawn() ?? null);
    this.fireworks.update(dt);
    this.drawProps();
    this.drawBeacon();
    // cars
    this.cars.begin(dt, me.x, me.y);
    this.cars.setNight(this.sky.night);
    this.drawRemotes();
    const crange = 420 * this.gfx.crowd;
    for (const t of this.traffic.movers) {
      if (!t.visible) continue;
      const dx = t.x - me.x;
      const dy = t.y - me.y;
      if (dx * dx + dy * dy > crange * crange) continue;
      const wrecked = this.traffic.isDown(t.id);
      this.cars.add({
        model: t.model,
        x: t.x,
        y: t.y,
        z: t.z,
        heading: t.heading,
        color: t.color,
        spin: (this.clock * t.speed) / 0.36,
        steer: 0,
        damage: wrecked ? 0.8 : 0,
        // waiting at a light, in a queue, held up
        brake: t.speed < 0.5,
      });
      if (dx * dx + dy * dy < 90 * 90)
        this.people.add(this.driverAt(t, t.model, t.id * 7919));
    }
    const blinks: { x: number; y: number; z: number }[] = [];
    for (const p of this.parked) {
      const v = carSpeed(p.s);
      if (p.ai) p.spin += (v * dt) / 0.36;
      this.cars.add({
        model: p.model,
        x: p.s.x,
        y: p.s.y,
        z: p.s.z,
        heading: p.s.heading,
        color: p.color,
        spin: p.spin,
        steer: p.s.steer,
        damage: 1 - p.s.hp / 100,
        brake: !!p.ai && v < 1,
      });
      // whoever's driving (a fleeing one who's given up has run off)
      if (p.driverLook && !(p.ai?.gaveUp && p.ai.mode === "flee"))
        this.people.add({
          ...this.driverAt(p.s, p.model, p.driverLook.look, undefined),
          colors: p.driverLook.colors,
          uniform: p.driverLook.uniform,
        });
      if (p.blinker && this.clock % 0.8 < 0.45) {
        const spec = CARS[p.model];
        const c = Math.cos(p.s.heading);
        const sn = Math.sin(p.s.heading);
        const lx = -sn * (spec.wid / 2 - 0.05);
        const ly = c * (spec.wid / 2 - 0.05);
        for (const f of [spec.len / 2 - 0.1, -spec.len / 2 + 0.1])
          blinks.push({
            x: p.s.x + c * f + lx,
            y: p.s.y + sn * f + ly,
            z: p.s.z + 0.8,
          });
      }
    }
    this.drawBlinkers(blinks);
    for (const c of this.police.cars) {
      this.cars.add({
        model: 6,
        x: c.s.x,
        y: c.s.y,
        z: c.s.z,
        heading: c.s.heading,
        color: 0xf6f3ec,
        spin: c.spin,
        steer: c.s.steer,
        siren: c.siren,
        damage: 1 - c.s.hp / 100,
      });
      if (this.police.cops.some((p) => p.car === c.id && p.state === "car"))
        this.people.add(this.driverAt(c.s, 6, c.id, "cop"));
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
        siren: this.carModel === 6,
        // braking: pulling back against the way it's rolling, or the handbrake
        brake:
          !!this.lastControls &&
          (this.lastControls.handbrake ||
            this.lastControls.throttle * carSpeed(this.car) < -0.5),
      };
      this.cars.add(d);
    }
    this.cars.end();
    this.people.end();
    this.gators.end();
    this.drawRopes();
    this.drawCargo(dt);
    this.drawPickups();

    this.renderer.info.reset();
    if (this.post) {
      this.post.setMood(this.sky.night, this.sky.golden, this.sky.storm);
      this.post.render(dt);
    } else this.renderer.render(this.scene, this.camera);
    this.drawHud(dt);
  }

  /** The others in the room, their police and their parked cars. */
  private drawRemotes(): void {
    const riders = new Map<number, number>();
    for (const r of this.remotes) {
      const s = r.s;
      if (s.mode === NetMode.Drive && s.car >= 0) {
        this.cars.add({
          model: s.car,
          x: s.x,
          y: s.y,
          z: s.z,
          heading: s.h,
          color: s.color,
          spin: (this.clock * Math.hypot(s.vx, s.vy)) / 0.36,
          steer: s.steer,
          siren: (s.flags & FLAG.siren) !== 0,
        });
        this.people.add(
          this.driverAt(
            { x: s.x, y: s.y, z: s.z, heading: s.h },
            s.car,
            s.look,
          ),
        );
      } else if (s.mode === NetMode.Ride) {
        const seat = (riders.get(s.ride) ?? 0) + 1;
        riders.set(s.ride, seat);
        const driver =
          s.ride === this.net?.pid
            ? this.car
              ? {
                  x: this.car.x,
                  y: this.car.y,
                  z: this.car.z,
                  h: this.car.heading,
                  car: this.carModel,
                }
              : null
            : this.remote(s.ride)?.s;
        if (driver && driver.car >= 0)
          this.people.add(this.seatAt(driver, driver.car, s.look, seat));
      } else {
        const sp = Math.hypot(s.vx, s.vy);
        this.people.add({
          x: s.x,
          y: s.y,
          z: s.z,
          heading: s.h,
          phase: this.clock * sp * 2.3 + r.pid,
          swing: Math.min(1, sp / 5),
          pose:
            s.mode === NetMode.Down
              ? "down"
              : s.anim === Anim.Swim
                ? "swim"
                : s.anim === Anim.Aim
                  ? "aim"
                  : "stand",
          fall: 1,
          fallDir: 1,
          look: s.look,
          punch: s.anim === Anim.Swing ? 0.5 : undefined,
        });
      }
    }
    for (const e of this.remoteEnts) {
      if (e.kind === EntKind.CopFoot) {
        this.people.add({
          x: e.x,
          y: e.y,
          z: e.z,
          heading: e.h,
          phase: this.clock * 6 + e.id,
          swing: e.anim === Anim.Run ? 1 : e.anim === Anim.Walk ? 0.4 : 0,
          pose: e.anim === 99 ? "down" : e.anim === Anim.Aim ? "aim" : "stand",
          fall: 1,
          fallDir: 1,
          look: e.color,
          uniform: "cop",
        });
      } else if (e.kind === EntKind.Goon && NPC_KINDS[e.model] === "gator") {
        this.gators.add({
          x: e.x,
          y: e.y,
          z: e.z,
          heading: e.h,
          scale: e.color === 1 ? 1.45 : 1,
          speed: e.anim === Anim.Run ? 6 : e.anim === Anim.Walk ? 1.5 : 0,
          ko: e.anim === 99,
          seed: e.id,
        });
      } else if (e.kind === EntKind.Goon) {
        const kind = NPC_KINDS[e.model] ?? "goon";
        const g = kind === "giver" ? this.quests?.givers[e.color] : undefined;
        const giver = g ? this.quests?.giverLook(g.id) : null;
        this.people.add({
          x: e.x,
          y: e.y,
          z: e.z,
          heading: e.h,
          phase: this.clock * 6 + e.id,
          swing: e.anim === Anim.Run ? 1 : e.anim === Anim.Walk ? 0.4 : 0,
          pose:
            e.anim === RIDE_ANIM
              ? "sit"
              : e.anim === 99
                ? "down"
                : e.anim === Anim.Aim
                  ? "aim"
                  : "stand",
          fall: 1,
          fallDir: 1,
          look: giver ? giver.look : e.color,
          colors: giver?.colors,
          uniform:
            kind === "snowbird" || kind === "gator" || kind === "giver"
              ? undefined
              : kind,
        });
      } else if (carEnt(e.kind)) {
        this.cars.add({
          model: e.model,
          x: e.x,
          y: e.y,
          z: e.z,
          heading: e.h,
          color: e.color,
          spin: 0,
          steer: 0,
          siren: e.kind === EntKind.CopCar && e.anim === 1,
          damage: 1 - e.hp / 100,
        });
      }
    }
    this.drawLabels();
  }

  /** Names over the others' heads. */
  private drawLabels(): void {
    const seen = new Set<number>();
    const v = new THREE.Vector3();
    const W = this.canvas.clientWidth;
    const H = this.canvas.clientHeight;
    for (const r of this.remotes) {
      seen.add(r.pid);
      let el = this.labels.get(r.pid);
      if (!el) {
        el = document.createElement("div");
        el.className = "dp-label";
        el.textContent = r.name;
        this.host.appendChild(el);
        this.labels.set(r.pid, el);
      }
      toV3(
        r.s.x,
        r.s.y,
        r.s.z + (r.s.mode === NetMode.Drive ? 2.4 : 2.15),
        v,
      ).project(this.camera);
      const d = Math.hypot(r.s.x - this.camPos.x, r.s.y + this.camPos.z);
      const on =
        v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 && d < 260;
      el.style.display = on ? "block" : "none";
      if (on) {
        el.style.transform = `translate(${((v.x + 1) / 2) * W}px, ${((1 - v.y) / 2) * H}px) translate(-50%, -100%)`;
        el.classList.toggle("down", r.s.mode === NetMode.Down);
      }
    }
    for (const [pid, el] of this.labels) {
      if (!seen.has(pid)) {
        el.remove();
        this.labels.delete(pid);
      }
    }
  }

  /** Someone sitting in a car (seat 0 the driver, 1 beside them, 2.. behind). */
  private seatAt(
    c: { x: number; y: number; z: number; h: number },
    model: number,
    look: number,
    seat: number,
  ): PersonDraw {
    const spec = CARS[model];
    const lx = -Math.sin(c.h);
    const ly = Math.cos(c.h);
    const side = spec.wid * 0.22 * (seat % 2 === 0 ? 1 : -1);
    const back = seat >= 2 ? -1.0 : -0.15;
    return {
      x: c.x + lx * side + Math.cos(c.h) * back,
      y: c.y + ly * side + Math.sin(c.h) * back,
      z: c.z + Math.min(0.3, spec.height - 1.48),
      heading: c.h,
      phase: 0,
      swing: 0,
      pose: this.aiming && look === this.look ? "aim" : "sit",
      look,
    };
  }

  private pickupMesh: THREE.InstancedMesh | null = null;
  private drawPickups(): void {
    if (!this.pickupMesh) {
      const g = new THREE.OctahedronGeometry(0.35);
      const m = new THREE.MeshStandardMaterial({
        color: 0x3fe0d0,
        emissive: 0x1a8a80,
        emissiveIntensity: 0.6,
      });
      this.pickupMesh = new THREE.InstancedMesh(g, m, this.pickups.length);
      this.pickupMesh.frustumCulled = false;
      this.scene.add(this.pickupMesh);
    }
    const m4 = new THREE.Matrix4();
    let n = 0;
    for (const p of this.pickups) {
      if (p.back > 0) continue;
      m4.makeRotationY(this.clock * 2);
      m4.setPosition(p.x, 0.9 + Math.sin(this.clock * 3) * 0.12, -p.y);
      this.pickupMesh.setMatrixAt(n++, m4);
    }
    this.pickupMesh.count = n;
    this.pickupMesh.instanceMatrix.needsUpdate = true;
  }

  private driverAt(
    c: { x: number; y: number; z: number; heading: number },
    model: number,
    look: number,
    uniform?: "cop",
  ): PersonDraw {
    const spec = CARS[model];
    const lx = -Math.sin(c.heading);
    const ly = Math.cos(c.heading);
    // on a mower: in the middle, over the back wheels, up on the seat
    const mower = spec.kind === "mower";
    const side = mower ? 0 : spec.wid * 0.22;
    const back = mower ? 0.42 : 0.15;
    return {
      x: c.x + lx * side - Math.cos(c.heading) * back,
      y: c.y + ly * side - Math.sin(c.heading) * back,
      // seated so the head sits just under the roof
      z: c.z + (mower ? 0.22 : Math.min(0.3, spec.height - 1.48)),
      heading: c.heading,
      phase: 0,
      swing: 0,
      pose: "drive",
      look,
      uniform,
    };
  }

  private updateCamera(dt: number): void {
    if (this.cutsceneCamera()) return;
    if (this.debugCam) {
      this.camera.position.copy(
        toV3(this.debugCam[0], this.debugCam[1], this.debugCam[2]),
      );
      this.camera.lookAt(
        toV3(this.debugCam[3], this.debugCam[4], this.debugCam[5]),
      );
      return;
    }
    const gv = this.golf?.active ? this.golf.cameraAt() : null;
    if (gv) {
      this.camPos.lerp(
        gv.pos,
        this.camPos.lengthSq() === 0 ? 1 : Math.min(1, dt * 8),
      );
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(gv.look);
      if (Math.abs(this.camera.fov - 55) > 0.05) {
        this.camera.fov += (55 - this.camera.fov) * Math.min(1, dt * 10);
        this.camera.updateProjectionMatrix();
      }
      return;
    }
    const me = this.position();
    const driving = this.mode === "drive" && this.car;
    let dist = this.camDist;
    let height = 1.55;
    let shoulder = 0;
    let fov = 62;
    if (driving) {
      const sp = Math.abs(carSpeed(this.car!));
      dist = 6.8 + Math.min(3, sp / 12);
      height = 2.0 + CARS[this.carModel].height * 0.4;
      fov = 62 + Math.min(10, sp / 4);
      // swing round behind the car when the mouse rests
      if (this.idleLook > 1.2 && sp > 3) {
        let d = this.car!.heading - this.camYaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.camYaw += d * Math.min(1, dt * 2.5);
      }
    } else if (this.aiming) {
      dist = 2.4;
      shoulder = 0.65;
      height = 1.6;
      fov = 50;
    } else if (this.life !== "ok") {
      height = 0.8;
      dist = 3.5;
    }
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 10);
      this.camera.updateProjectionMatrix();
    }
    // the right shoulder: right of the camera's yaw
    const rx = Math.sin(this.camYaw) * shoulder;
    const ry = -Math.cos(this.camYaw) * shoulder;
    const target = toV3(me.x + rx, me.y + ry, me.z + height, this.camTarget);
    const cp = Math.cos(this.camPitch);
    const back = new THREE.Vector3(
      -Math.cos(this.camYaw) * cp,
      -Math.sin(this.camPitch),
      Math.sin(this.camYaw) * cp,
    );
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
    const k = this.aiming ? 1 : Math.min(1, dt * 14);
    this.camPos.lerp(want, this.camPos.lengthSq() === 0 ? 1 : k);
    this.camera.position.copy(this.camPos);
    // look past the target, so the crosshair sits on what's ahead
    const ahead = target.clone().addScaledVector(back, -30);
    this.camera.lookAt(this.aiming ? ahead : target);
  }

  private drawHud(dt: number): void {
    const me = this.position();
    const blips: Blip[] = [];
    if (this.waypoint)
      blips.push({ x: this.waypoint.x, y: this.waypoint.y, kind: "waypoint" });
    for (const c of this.police.cars)
      blips.push({ x: c.s.x, y: c.s.y, kind: "cop" });
    for (const r of this.remotes)
      blips.push({ x: r.s.x, y: r.s.y, kind: "friend", label: r.name });
    if (this.quests)
      for (const g of this.quests.giverSpots())
        if (g.has)
          blips.push({ x: g.x, y: g.y, kind: "giver", label: g.g.short });
    if (this.target)
      blips.push({ x: this.target.x, y: this.target.y, kind: "target" });
    for (const e of this.remoteEnts)
      if (e.kind === EntKind.CopCar)
        blips.push({ x: e.x, y: e.y, kind: "cop" });
    for (const p of this.police.cops)
      if (p.state === "foot") blips.push({ x: p.w.x, y: p.w.y, kind: "cop" });
    for (const n of this.npcs.list)
      if (n.hostile && n.state !== "down" && n.state !== "ko")
        blips.push({ x: n.w.x, y: n.w.y, kind: "cop" });
    let prompt = "";
    const friendCar =
      this.mode === "foot"
        ? this.remotes.find(
            (r) =>
              r.s.mode === NetMode.Drive &&
              Math.hypot(r.s.x - this.walker.x, r.s.y - this.walker.y) < 4.5,
          )
        : undefined;
    const friendDown =
      this.mode === "foot"
        ? this.remotes.find(
            (r) =>
              r.s.mode === NetMode.Down &&
              (r.s.flags & FLAG.bleeding) !== 0 &&
              Math.hypot(r.s.x - this.walker.x, r.s.y - this.walker.y) < 2.5,
          )
        : undefined;
    const giver =
      this.life === "ok" && !this.dialogue.open
        ? this.quests?.nearGiver()
        : null;
    const golfP = this.life === "ok" ? this.golfPrompt() : "";
    if (this.golf?.active) prompt = golfP;
    else if (giver) prompt = `<kbd>E</kbd>Talk to ${giver.g.name}`;
    else if (this.life === "ok" && friendDown)
      prompt = `<kbd>E</kbd>Pick ${friendDown.name} up`;
    else if (this.life === "ok" && friendCar)
      prompt = `<kbd>F</kbd>Ride with ${friendCar.name}`;
    else if (golfP) prompt = golfP;
    else if (this.mode === "foot" && this.life === "ok") {
      const near = this.nearestCar();
      if (near) {
        const model =
          near.kind === "traffic"
            ? this.traffic.movers[near.id].model
            : near.kind === "parked"
              ? this.parked.find((p) => p.id === near.id)!.model
              : 6;
        prompt = `<kbd>F</kbd>Take the ${CARS[model].name}`;
      }
    }
    // talking or watching: nothing else on screen asks for a key
    const talking = this.dialogue.open || this.cut !== null;
    if (talking) prompt = "";
    this.hud.quiet(talking, this.cut !== null);
    const w = WEAPONS[this.weapon];
    const a = this.ammo.get(this.weapon);
    const ammo =
      w.mag && a
        ? this.reloadT > 0
          ? "reloading…"
          : `${a.mag} / ${a.spare}`
        : "";
    this.hud.update(
      {
        x: me.x,
        y: me.y,
        heading: me.heading,
        camYaw: this.camYaw,
        money: this.money,
        hp: this.hp,
        stars: this.wanted.stars,
        starsFlash: this.wanted.searching,
        weapon: w.name,
        ammo,
        clock: clockText(this.sky.hour),
        humidity: Math.min(
          100,
          Math.round(93 + this.sky.storm * 7 + Math.sin(this.clock * 0.05) * 2),
        ),
        speedMph:
          this.mode === "drive" && this.car
            ? Math.abs(carSpeed(this.car)) * 2.237
            : null,
        driving: this.mode === "drive",
        prompt,
        aiming: this.aiming,
        blips,
        route: this.route,
        storm: this.sky.storm > 0.3,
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
        <label class="dp-row"><span>Blood<small>Hits and falls show blood.</small></span><input type="checkbox" data-s="blood" ${this.settings.blood ? "checked" : ""} /></label>
        <button class="dp-btn" data-a="quit">Quit to the title</button>
        <p class="dp-pause-keys">WASD move · Shift run · Space jump / handbrake · F car · Right mouse aim · Left mouse fire · R reload · 1-5 weapons · G give up when down · H horn · M map · V camera · Esc pause</p>
      </div>`;
      el.addEventListener("click", (e) => {
        const a = (e.target as HTMLElement).closest("button")?.dataset.a;
        if (a === "resume") {
          this.pause(false);
          this.input.lock();
        } else if (a === "quit") this.opts.onQuit();
      });
      el.addEventListener("change", (e) => {
        const t = e.target as HTMLInputElement;
        if (t.dataset.s === "blood") {
          this.settings = { ...this.settings, blood: t.checked };
          this.effects.blood = t.checked;
          if (!t.checked) this.effects.clearBlood();
          this.opts.onSettings(this.settings);
        }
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
        this.walker = newWalker(
          x,
          y,
          this.world.surface(x, y, 50, 100).h,
          heading,
        );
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
        this.dayShift = ((hour - 9 + 24) % 24) * 60 - this.clock;
      },
      camera: (yaw: number, pitch: number, dist?: number) => {
        this.camYaw = yaw;
        this.camPitch = pitch;
        if (dist) this.camDist = dist;
        this.idleLook = 0;
      },
      wanted: (stars: number) => {
        this.wanted.stars = stars;
        this.wanted.searchLeft = 30;
      },
      give: (weapon: number, ammo = 100) => {
        this.ammo.set(weapon, { mag: WEAPONS[weapon].mag, spare: ammo });
        this.weapon = weapon;
      },
      aim: (on: boolean) => (this.forceAim = on),
      fire: () => {
        this.fireCd = 0;
        this.fire(this.weapon);
      },
      hurt: (n: number, kind: "gun" | "melee" = "gun") => this.hurt(n, kind),
      poi: (id: string) => this.world.data.pois.find((p) => p.id === id),
      golf: () => this.golf,
      look: (at: number[] | null) => (this.debugCam = at),
      carModels: () => CARS.length,
      state: () => ({
        ...this.position(),
        mode: this.mode,
        life: this.life,
        hp: Math.round(this.hp),
        stars: this.wanted.stars,
        cops: this.police.cops.length,
        fps: Math.round(this.fps),
        calls: this.renderer.info.render.calls,
        tris: this.renderer.info.render.triangles,
        tier: this.gfx.tier,
      }),
      world: this.world,
      hud: this.hud,
      game: this,
    };
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pagehide", this.onPageHide);
    document.removeEventListener("visibilitychange", this.onPageHide);
    void this.save?.send(true);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    window.removeEventListener("pointerdown", this.wakeAudio);
    window.removeEventListener("keydown", this.wakeAudio);
    this.input.dispose();
    this.hud.dispose();
    this.pauseEl?.remove();
    this.fadeEl?.remove();
    this.people.dispose();
    this.cars.dispose();
    this.city.dispose();
    this.landmarks.dispose();
    this.post?.dispose();
    clearCityEnv();
    this.effects.dispose();
    this.gators.dispose();
    this.scenery.dispose();
    this.sightCones.dispose();
    this.tallGrass.dispose();
    this.fireworks.dispose();
    this.blinkMesh?.removeFromParent();
    this.blinkMesh?.geometry.dispose();
    this.cargoMesh?.removeFromParent();
    this.cargoMesh?.geometry.dispose();
    this.ropes?.removeFromParent();
    this.ropes?.geometry.dispose();
    this.audio.dispose();
    this.net?.close();
    this.quests?.dispose();
    this.golf?.dispose();
    for (const m of Object.values(this.propMeshes ?? {})) {
      m.removeFromParent();
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.dialogue.dispose();
    this.cut?.el.remove();
    for (const el of this.labels.values()) el.remove();
    this.chatEl?.remove();
    this.renderer.dispose();
    this.canvas.remove();
    delete (window as unknown as Record<string, unknown>).__dorpu;
  }
}

function norm(v: Vec): Vec {
  const L = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / L, y: v.y / L, z: v.z / L };
}
