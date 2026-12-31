// DTD: side quests in the game: the givers standing about the city, the
// offer when you talk to one, and the quest itself (engine/Mission.ts runs
// the script; this shows the lines, the objective, the marker, the timer,
// spawns the cars and pays out). Finished quests are kept in this browser.
// In a room, friends see the quest's objective and its lines, and vote on
// its choices.

import {
  available,
  type Command,
  type Facts,
  type MissionDef,
  MissionRun,
  type NpcKindName,
  type Place,
  type SceneryKind,
  tally,
} from "../../engine/Mission";
import type { DorpuEvent } from "../../engine/Protocol";
import type { World } from "../../engine/World";
import type { GiverDef } from "../Api";
import type { Dialogue } from "./Dialogue";
import type { Hud } from "./Hud";
import type { PersonDraw } from "./People";

/** Who's driving a quest car, and how. */
export interface QuestCarOpts {
  drive?: {
    mode: "route" | "flee" | "ram";
    to?: { x: number; y: number };
    speed?: number;
    target?: string;
  };
  driver?: "goon" | "snowbird" | "npc";
  driverAs?: string;
  blinker?: boolean;
}

export interface QuestHost {
  world: World;
  hud: Hud;
  dialogue: Dialogue;
  me(): { x: number; y: number; z: number; onFoot: boolean };
  /** The quest car this player is driving (and its air time), if any. */
  myCar(): { questId: string | null; air: number } | null;
  stars(): number;
  /** Friends in the room: where they are, and the quest car they're in (riding with us). */
  friends(): { x: number; y: number; car: string | null; air: number }[];
  spawnQuestCar(
    id: string,
    model: number,
    color: number,
    x: number,
    y: number,
    heading: number,
    opts?: QuestCarOpts,
  ): void;
  questCars(): Record<
    string,
    {
      x: number;
      y: number;
      wrecked: boolean;
      stopped: boolean;
      speed?: number;
      impact?: number;
    }
  >;
  clearQuestCars(): void;
  spawnNpcs(
    def: {
      group: string;
      kind: NpcKindName;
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
  ): void;
  /** Someone got a noose on one of a group: it follows them now (as group `into`). */
  catchNpc(group: string, into: string): void;
  /** A group's gone in the back of the truck. */
  stowNpcs(group: string): void;
  /** A piece of a car's load blew off (`left` still on). */
  cargoLost(
    car: string,
    left: number,
    what: string,
    line?: string,
    style?: "sheets" | "fireworks",
  ): void;
  /** A fireworks show over a place, for a while. */
  fireworks(x: number, y: number, seconds: number): void;
  /** The weather a quest wants (null: the city's own again). */
  weather(storm: number | null): void;
  npcStanding(): Record<string, number>;
  npcPositions(): Record<string, { x: number; y: number; h?: number }[]>;
  npcDowned(): Record<string, number>;
  /** Things a quest puts in the street (null: take them all away). */
  scenery(
    items:
      | {
          prop: SceneryKind;
          x: number;
          y: number;
          heading: number;
          text?: string;
        }[]
      | null,
  ): void;
  /** A quest sets off the alarm: the wanted level goes to at least this. */
  raiseWanted(stars: number): void;
  pay(money: number): void;
  setTarget(m: { x: number; y: number; r: number } | null): void;
  cutscene(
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
  ): void;
  send(e: DorpuEvent): void;
  /** Others in the room (their pids), and ours. */
  others(): number[];
  pid(): number;
  /** Turns the camera to frame a conversation with someone at (x, y). */
  faceTalk(x: number, y: number): void;
  /** A quest's just been finished: keep it (and the reward) now. */
  progress(done: string[]): void;
}

export class Quests {
  private readonly defs: MissionDef[];
  private readonly done: Set<string>;
  private run: MissionRun | null = null;
  private objectiveEl: HTMLDivElement;
  private objective = "";
  private timer: number | null = null;
  /** A friend's quest we're watching: its objective. */
  private friendObjective: { text: string; until: number } | null = null;
  private voteTimer = 0;
  private offering: MissionDef | null = null;

  constructor(
    private readonly host: QuestHost,
    host2: HTMLElement,
    missions: Record<string, unknown>,
    readonly givers: GiverDef[],
    done: string[],
  ) {
    this.defs = Object.values(missions) as MissionDef[];
    this.done = new Set(done);
    this.objectiveEl = document.createElement("div");
    this.objectiveEl.className = "dp-objective";
    host2.appendChild(this.objectiveEl);
  }

  /** The quests finished (a newer save from elsewhere may add some). */
  setDone(done: string[]): void {
    for (const d of done) this.done.add(d);
  }

  /** Things lying about for the current step to pick up (cones, a book). */
  /** A noose step under way: the group, and how close you have to be. */
  noosing(): { group: string; radius: number } | null {
    const run = this.run;
    if (!run || run.state !== "running") return null;
    const s = run.def.steps[run.step];
    return s?.k === "noose"
      ? { group: s.group, radius: s.radius ?? 2.6 }
      : null;
  }

  /** A load on the quest car now: how much is left, and on which car. */
  cargo(): { car: string; left: number; what: string } | null {
    const run = this.run;
    if (!run || run.state !== "running") return null;
    const s = run.def.steps[run.step];
    // (a load you can see: not somebody's patience)
    return s?.k === "goto" && s.cargo && s.car && !s.cargo.lines
      ? { car: s.car, left: run.cargoLeft, what: s.cargo.what }
      : null;
  }

  /** A step to do unseen: the group watching, and how far they see. */
  sneaking(): { group: string; radius: number; sight: number } | null {
    const run = this.run;
    if (!run || run.state !== "running") return null;
    const s = run.def.steps[run.step];
    return (s?.k === "goto" || s?.k === "collect") && s.avoid ? s.avoid : null;
  }

  props(): {
    x: number;
    y: number;
    prop: string;
    h?: number;
    placed?: boolean;
  }[] {
    return this.run ? this.run.props(this.place) : [];
  }

  /** A lawn to mow now: where, and which of its cells are cut. */
  lawn(): ReturnType<MissionRun["lawn"]> {
    return this.run && this.run.state === "running"
      ? this.run.lawn({ place: this.place, rot: (p) => this.rotOf(p) })
      : null;
  }

  get active(): boolean {
    return this.run !== null;
  }

  /**
   * A place: a landmark plus an offset in its own frame (dx along its
   * width, dy out of its front, towards the street), or plain x, y.
   */
  place = (p: Place): { x: number; y: number } => {
    if ("car" in p) {
      // where a quest car is now (a getaway van that's just stopped, say)
      const c = this.host.questCars()[p.car];
      return c
        ? { x: c.x + (p.dx ?? 0), y: c.y + (p.dy ?? 0) }
        : { x: 0, y: 0 };
    }
    if ("poi" in p) {
      const poi = this.host.world.data.pois.find((x) => x.id === p.poi);
      if (!poi) return { x: 0, y: 0 };
      const c = Math.cos(poi.rot);
      const s = Math.sin(poi.rot);
      const dx = p.dx ?? 0;
      const dy = p.dy ?? 0;
      return { x: poi.x + dx * c + dy * s, y: poi.y + dx * s - dy * c };
    }
    return p;
  };

  private rotOf(p: Place): number {
    return "poi" in p
      ? (this.host.world.data.pois.find((x) => x.id === p.poi)?.rot ?? 0)
      : 0;
  }

  /** The givers, for drawing (and the minimap). */
  giverSpots(): { g: GiverDef; x: number; y: number; has: boolean }[] {
    return this.givers
      .filter((g) => !g.extra)
      .map((g) => {
        const at = this.place(g.at);
        return {
          g,
          x: at.x,
          y: at.y,
          has: !!available(this.defs, this.done, g.id),
        };
      });
  }

  /** The givers where they stand (not those out with you in person). */
  giverDraws(clock: number, away: Set<string>): PersonDraw[] {
    return this.giverSpots()
      .filter(({ g }) => !away.has(g.id))
      .map(({ g, x, y }) => ({
        x,
        y,
        z: 0,
        heading: -Math.PI / 2 + Math.sin(clock * 0.3) * 0.3,
        phase: 0,
        swing: 0,
        pose: "stand" as const,
        look: hashLook(g.id),
        colors: g.look,
      }));
  }

  /** How a giver out in person looks (by id; null if there's no such giver). */
  giverLook(id: string): { look: number; colors: GiverDef["look"] } | null {
    const g = this.givers.find((x) => x.id === id);
    return g ? { look: hashLook(g.id), colors: g.look } : null;
  }

  /** The giver within reach, for the "E: talk" prompt. */
  nearGiver(): { g: GiverDef; has: boolean } | null {
    const me = this.host.me();
    if (!me.onFoot) return null;
    for (const s of this.giverSpots())
      if (Math.hypot(s.x - me.x, s.y - me.y) < 3.2)
        return { g: s.g, has: s.has };
    return null;
  }

  /** E near a giver: their next quest, offered. */
  talk(): void {
    if (this.run || this.host.dialogue.open) return;
    const near = this.nearGiver();
    if (!near) return;
    const spot = this.giverSpots().find((s) => s.g.id === near.g.id);
    if (spot) this.host.faceTalk(spot.x, spot.y);
    const next = available(this.defs, this.done, near.g.id);
    if (!next) {
      this.host.dialogue.say(
        [
          {
            who: near.g.name,
            say: "Nothing right now, kid. Go cause some trouble. Come back later.",
          },
        ],
        [],
        null,
      );
      return;
    }
    this.offering = next;
    this.host.dialogue.say(
      [{ who: near.g.name, say: `${next.title}: ${next.blurb}` }],
      [{ text: "Let's go." }, { text: "Not now." }],
      (i) => {
        const def = this.offering;
        this.offering = null;
        if (i === 0 && def) this.start(def);
      },
    );
  }

  private facts(): Facts {
    const me = this.host.me();
    const car = this.host.myCar();
    return {
      players: [
        { x: me.x, y: me.y, car: car?.questId ?? null, air: car?.air ?? 0 },
        ...this.host.friends(),
      ],
      cars: this.host.questCars(),
      standing: this.host.npcStanding(),
      npcs: this.host.npcPositions(),
      downed: this.host.npcDowned(),
      stars: this.host.stars(),
      place: this.place,
      rot: (p: Place) => this.rotOf(p),
    };
  }

  start(def: MissionDef): void {
    this.run = new MissionRun(def);
    this.host.hud.toast(`Quest: ${def.title}`, 3);
    this.apply(this.run.start(this.facts()));
  }

  private apply(cs: Command[]): void {
    const run = this.run;
    if (!run) return;
    for (const c of cs) {
      switch (c.c) {
        case "say":
          this.say(
            c.lines,
            c.choices.map((x) => x.text),
            (i) => this.run && this.apply(this.run.advance(this.facts(), i)),
          );
          break;
        case "objective":
          this.objective = c.text;
          this.timer = c.timer;
          this.host.setTarget(c.marker);
          this.host.send({
            k: "qobj",
            id: run.def.id,
            text: c.text.slice(0, 200),
            ...(c.marker
              ? { x: c.marker.x, y: c.marker.y, r: c.marker.r }
              : {}),
            ...(c.timer ? { t: c.timer } : {}),
          });
          break;
        case "spawnCar": {
          const at = this.place(c.def.at);
          const dr = c.def.drive;
          this.host.spawnQuestCar(
            c.def.id,
            c.def.model,
            c.def.color ?? 0xffffff,
            at.x,
            at.y,
            (c.def.heading ?? 0) + this.rotOf(c.def.at),
            {
              ...(dr
                ? {
                    drive: {
                      mode: dr.mode,
                      speed: dr.speed,
                      target: dr.target,
                      ...(dr.to ? { to: this.place(dr.to) } : {}),
                    },
                  }
                : {}),
              driver: c.def.driver ?? (dr ? "npc" : undefined),
              driverAs: c.def.driverAs,
              blinker: c.def.blinker,
            },
          );
          break;
        }
        case "ramp":
          // the ramps are part of the city already; nothing to build
          break;
        case "cutscene": {
          const shots = c.def.shots.map((s) => {
            const a = this.place(s.at);
            const l = this.place(s.look);
            return {
              x: a.x,
              y: a.y,
              z: s.height ?? 3,
              lx: l.x,
              ly: l.y,
              lz: 1.5,
              seconds: s.seconds,
              caption: s.caption,
            };
          });
          this.objective = "";
          this.host.setTarget(null);
          this.host.cutscene(
            shots,
            () => this.run && this.apply(this.run.advance(this.facts())),
          );
          break;
        }
        case "passed":
          this.finish(true, `+$${c.money}`, c.headline);
          this.host.pay(c.money);
          this.done.add(run.def.id);
          this.host.progress([...this.done]);
          break;
        case "failed":
          this.finish(false, c.why, null);
          break;
        case "spawnNpcs": {
          const at = this.place(c.def.at);
          const { patrol, ...def } = c.def;
          this.host.spawnNpcs(
            { ...def, ...(patrol ? { patrol: this.place(patrol) } : {}) },
            at.x,
            at.y,
          );
          break;
        }
        case "scenery":
          this.host.scenery(
            c.def.items.map((it) => ({
              prop: it.prop,
              ...this.place(it.at),
              heading: (it.heading ?? 0) + this.rotOf(it.at),
              text: it.text,
            })),
          );
          break;
        case "note":
          this.host.hud.toast(c.text, 2.5);
          break;
        case "wanted":
          this.host.raiseWanted(c.stars);
          break;
        case "caught":
          this.host.catchNpc(c.group, c.into);
          this.host.hud.toast("Got him!", 2);
          break;
        case "stow":
          this.host.stowNpcs(c.group);
          break;
        case "cargo":
          this.host.cargoLost(c.car, c.left, c.what, c.line, c.style);
          break;
        case "fireworks":
          this.host.fireworks(c.at.x, c.at.y, c.seconds);
          break;
        case "weather":
          this.host.weather(c.storm);
          break;
      }
    }
  }

  /** Lines for everyone; the choice for us (with the room's votes). */
  private say(
    lines: { who: string; say: string }[],
    choices: string[],
    done: (i: number) => void,
  ): void {
    for (const l of lines)
      this.host.send({
        k: "qsay",
        who: l.who.slice(0, 60),
        say: l.say.slice(0, 400),
        choices: [],
      });
    const others = this.host.others();
    const d = this.host.dialogue;
    if (choices.length && others.length) {
      this.host.send({
        k: "qsay",
        who: "",
        say: "",
        choices: choices.map((c) => c.slice(0, 120)),
      });
      d.voting = true;
      d.me = this.host.pid();
      d.onPick = (i) => this.host.send({ k: "qvote", i });
      this.voteTimer = 12;
      d.voteLeft = 12;
    } else d.voting = false;
    d.say(
      lines,
      choices.map((text) => ({ text })),
      (i) => {
        d.voting = false;
        done(i);
      },
    );
  }

  private finish(ok: boolean, sub: string, headline: string | null): void {
    const def = this.run?.def;
    this.run = null;
    if (this.host.dialogue.open) this.host.dialogue.close();
    this.objective = "";
    this.timer = null;
    this.host.setTarget(null);
    this.host.clearQuestCars();
    this.host.weather(null);
    this.host.scenery(null);
    if (!def) return;
    this.banner(ok, def.title, sub, headline);
    this.host.send({
      k: "qdone",
      title: def.title.slice(0, 80),
      ok,
      text: (headline ?? sub).slice(0, 240),
    });
  }

  private banner(
    ok: boolean,
    title: string,
    sub: string,
    headline: string | null,
  ): void {
    const el = document.createElement("div");
    el.className = `dp-quest-end ${ok ? "ok" : "fail"}`;
    el.innerHTML = `<div class="dp-quest-end-title">${ok ? "Quest complete" : "Quest failed"}</div><div class="dp-quest-end-name">${esc(title)}</div><div class="dp-quest-end-sub">${esc(sub)}</div>${headline ? `<blockquote>${esc(headline)}</blockquote>` : ""}`;
    this.objectiveEl.parentElement?.appendChild(el);
    setTimeout(() => el.classList.add("gone"), 6500);
    setTimeout(() => el.remove(), 7500);
  }

  /** A friend's quest: what they sent. */
  onEvent(from: number, e: DorpuEvent, name: string): void {
    const d = this.host.dialogue;
    switch (e.k) {
      case "qobj":
        this.friendObjective = {
          text: `${name}'s quest: ${e.text}`,
          until: performance.now() + 60_000,
        };
        if (!this.run)
          this.host.setTarget(
            e.x !== undefined && e.y !== undefined
              ? { x: e.x, y: e.y, r: e.r ?? 10 }
              : null,
          );
        return;
      case "qsay":
        if (this.run) return;
        if (e.choices.length) {
          // the quest's runner asks for votes
          d.voting = true;
          d.me = this.host.pid();
          d.onPick = (i) => this.host.send({ k: "qvote", i });
          d.say(
            [{ who: name, say: "What do we do?" }],
            e.choices.map((text) => ({ text })),
            null,
            false,
          );
          d.voteLeft = 12;
        } else if (e.say)
          d.say([{ who: e.who, say: e.say }], [], () => {}, true);
        return;
      case "qvote":
        if (this.run && d.open && d.voting) d.vote(from, e.i);
        else if (!this.run && d.open) d.vote(from, e.i);
        return;
      case "qdone":
        this.friendObjective = null;
        if (!this.run) this.host.setTarget(null);
        if (d.open && !this.run) d.close();
        this.banner(e.ok, `${name}: ${e.title}`, "", e.text);
        return;
      default:
        return;
    }
  }

  /** Gives up on the quest (the player went down, say). */
  abandon(why: string): void {
    if (this.run) this.apply(this.run.fail(why));
  }

  update(dt: number): void {
    // our votes: count down, then the most votes (a tie: ours)
    const d = this.host.dialogue;
    if (this.run && d.open && d.voting) {
      this.voteTimer -= dt;
      const everyone = this.host.others().length + 1;
      if (this.voteTimer <= 0 || d.allVotes.size >= everyone) {
        const choice = tally(d.allVotes, this.host.pid(), 4);
        d.finishVote(d.allVotes.size ? choice : 0);
      }
    }
    if (this.run && this.run.state === "running") {
      const cs = this.run.update(dt, this.facts());
      if (cs.length) this.apply(cs);
      if (this.run) this.timer = this.run.timer;
    }
    // the objective line
    let text = "";
    if (this.run && this.objective) {
      text =
        this.objective +
        (this.timer !== null ? ` <b>${fmt(this.timer)}</b>` : "");
    } else if (
      !this.run &&
      this.friendObjective &&
      this.friendObjective.until > performance.now()
    ) {
      text = esc(this.friendObjective.text);
    }
    if (this.objectiveEl.innerHTML !== text) this.objectiveEl.innerHTML = text;
    this.objectiveEl.classList.toggle("show", text !== "");
  }

  dispose(): void {
    this.objectiveEl.remove();
  }
}

function fmt(t: number): string {
  const s = Math.max(0, Math.ceil(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function hashLook(id: string): number {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}
