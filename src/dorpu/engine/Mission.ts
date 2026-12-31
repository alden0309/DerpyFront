// DTD: side quests. A quest is a script of steps (talk, get in, go there,
// chase, take down, collect, jump, lose the police...), written as data
// on the server (src/dorpu/story/missions, gated like the map) and run
// here: a small state machine that reads what's happening in the world
// (the "facts" the game gathers each frame) and says what should happen
// next (show this line, spawn that car, put a marker there, pay out).
// Nothing in it knows three.js or the network, so the tests drive it
// directly. In co-op the player who started the quest runs it; the others
// see its objectives, and any of them can complete a step.

export type Place =
  | { poi: string; dx?: number; dy?: number }
  /** (h: which way something put there faces, a notice on a door, say) */
  | { x: number; y: number; h?: number }
  /** Where a quest car is now (and an offset). */
  | { car: string; dx?: number; dy?: number };

export interface Line {
  who: string;
  say: string;
}

export interface Choice {
  text: string;
  /** Flags to set when it's chosen. */
  set?: Record<string, number>;
  /** A step label to jump to. */
  goto?: string;
}

export type StepDef =
  | { k: "talk"; label?: string; lines: Line[]; choices?: Choice[] }
  | {
      k: "spawnCar";
      label?: string;
      id: string;
      model: number;
      color?: number;
      at: Place;
      heading?: number;
      driver?: "goon" | "snowbird" | "npc";
      flee?: boolean;
      /** Someone at the wheel (a giver's id: they look like them). */
      driverAs?: string;
      /**
       * Driven by someone: along the roads to a place at their own pace,
       * away from the players, or after a car to ram it (a quest car's id,
       * or "player": whoever's nearest).
       */
      drive?: {
        mode: "route" | "flee" | "ram";
        to?: Place;
        speed?: number;
        target?: string;
      };
      /** The left turn signal, on. (It's been on since 2019.) */
      blinker?: boolean;
    }
  | {
      k: "spawnNpcs";
      label?: string;
      group: string;
      at: Place;
      count: number;
      kind: NpcKindName;
      armed?: boolean;
      /** They come for the players (goons always do). */
      hostile?: boolean;
      /** Spread them out this far round the place (m). */
      spread?: number;
      /** Gators: a big one (Big Tony); one (or anyone) that runs from you. */
      big?: boolean;
      flee?: boolean;
      /** A quest giver in person (their id): looks like them, tags along like a tourist. */
      as?: string;
      /** Guards: pace between where they stand and here, looking about. */
      patrol?: Place;
    }
  | { k: "enter"; label?: string; text: string; car: string }
  | {
      k: "goto";
      label?: string;
      text: string;
      at: Place;
      radius?: number;
      car?: string;
      timer?: number;
      failText?: string;
      /** Bring them along: this many of a group of NPCs must be there too
       * (`stow`: and they go in the back of the truck when you get there). */
      with?: { group: string; count: number; stow?: boolean };
      /**
       * A load on the car that comes off if you drive too fast or hit
       * something: one piece each time (the quest fails if it's all gone).
       */
      cargo?: {
        count: number;
        maxSpeed: number;
        what: string;
        /**
         * Not a load but someone's patience: nothing falls off, they say
         * these instead (one each time), and this when it's all gone.
         */
        lines?: string[];
        failText?: string;
        /** What a piece coming off looks like: a sheet in the wind, or a crate going up. */
        style?: "sheets" | "fireworks";
      };
      /**
       * Work zones on the way: over `maxSpeed` (m/s) inside one, in the
       * car, and the police hear of it (a star for each zone).
       */
      zones?: { at: Place[]; radius: number; maxSpeed: number };
      /** Get there at least this fast (m/s), in the car: through the barrier, say. */
      minSpeed?: number;
      /**
       * Not seen on the way by any of this group: nobody within `radius`
       * of one, or within `sight` in front of one (see `spots`).
       */
      avoid?: {
        group: string;
        radius: number;
        sight: number;
        failText?: string;
      };
    }
  /**
   * See a quest car (someone driving it) safely to a place: it fails if
   * the car's wrecked, or if nobody's within `maxGap` of it for long.
   */
  | {
      k: "escort";
      label?: string;
      text: string;
      car: string;
      at: Place;
      radius?: number;
      maxGap?: number;
      failText?: string;
    }
  | {
      k: "chase";
      label?: string;
      text: string;
      car: string;
      timer?: number;
      failText?: string;
    }
  | {
      k: "defeat";
      label?: string;
      text: string;
      group: string;
      /** A marker on the nearest of them (someone running away). */
      mark?: boolean;
      /** Knocked out only: if one of them goes down for good, the quest fails. */
      alive?: boolean;
      failText?: string;
    }
  | {
      k: "collect";
      label?: string;
      text: string;
      at: Place[];
      radius?: number;
      /** What lies there to pick up (drawn by the game). */
      prop?: PropKind;
      /**
       * The other way round: something to put at each place (a notice, a
       * flamingo), which stays there once it's put.
       */
      drop?: boolean;
      /** Not seen doing it (as for a goto). */
      avoid?: {
        group: string;
        radius: number;
        sight: number;
        failText?: string;
      };
    }
  /**
   * Mow a lawn (a w x d rectangle round `at`, turned as its landmark is):
   * drive over this much of it (0..1), in the car if one's given.
   */
  | {
      k: "mow";
      label?: string;
      text: string;
      at: Place;
      w: number;
      d: number;
      need: number;
      car?: string;
      timer?: number;
      failText?: string;
    }
  /**
   * Get a noose on one of a group (a gator): stay this close to one for
   * this long (only the time someone's that close counts). Then it's
   * caught: it follows whoever caught it, in group `into` (its own if not
   * given). If none of the group is left alive, the quest fails.
   */
  | {
      k: "noose";
      label?: string;
      text: string;
      group: string;
      seconds: number;
      radius?: number;
      into?: string;
      failText?: string;
    }
  /** Things put in the street until the quest's over (cones, barrels, a barrier arm...). */
  | {
      k: "scenery";
      label?: string;
      items: {
        prop: SceneryKind;
        at: Place;
        heading?: number;
        text?: string;
      }[];
    }
  /** Fireworks over a place, for a while (the show). */
  | { k: "fireworks"; label?: string; at: Place; seconds: number }
  /** The weather turns (0 clear .. 1 a full storm) until the quest's over. */
  | { k: "weather"; label?: string; storm: number }
  /** Stay in a place this long (only the time someone's in it counts). */
  | {
      k: "hold";
      label?: string;
      text: string;
      at: Place;
      radius: number;
      seconds: number;
    }
  /** The alarm goes up: the wanted level to at least this, at once. */
  | { k: "wanted"; label?: string; stars: number }
  | {
      k: "stunt";
      label?: string;
      text: string;
      car?: string;
      air: number;
      ramp?: Place;
      rampHeading?: number;
    }
  /** Lose the police; with `stars`, the alarm goes up to that many first. */
  | { k: "lose"; label?: string; text: string; stars: number }
  | {
      k: "cutscene";
      label?: string;
      shots: {
        at: Place;
        look: Place;
        height?: number;
        seconds: number;
        caption?: string;
      }[];
    }
  | {
      k: "if";
      label?: string;
      flag: string;
      is: number;
      then: string;
      else?: string;
    }
  /** The end (a branch's own headline, if it has one). */
  | { k: "end"; label?: string; headline?: string };

export type NpcKindName =
  | "goon"
  | "worker"
  | "snowbird"
  | "tourist"
  | "gator"
  | "giver"
  | "guard";

/** What a scenery step can put out: road works, a toll barrier, a sign. */
export type SceneryKind =
  | "cone"
  | "barrel"
  | "arrowboard"
  | "sign"
  | "arm"
  | "gnome";

export type PropKind =
  | "cone"
  | "book"
  | "box"
  | "flamingo"
  | "groceries"
  | "notice"
  | "trophy";

export interface MissionDef {
  id: string;
  giver: string;
  /** Quests in a chain unlock one after another. */
  chain: string;
  order: number;
  title: string;
  blurb: string;
  reward: { money: number; headline?: string };
  steps: StepDef[];
}

/** What's going on in the world this frame, as the quest needs to know it. */
export interface Facts {
  /** Every player in the quest (this one and friends): where they are, and the quest car they're in. */
  players: { x: number; y: number; car: string | null; air: number }[];
  /** Quest cars: where they are and whether they're wrecked or stopped;
   * how fast (m/s) and how hard it hit something this frame (0: nothing). */
  cars: Record<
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
  /** Quest NPCs left standing, by group. */
  standing: Record<string, number>;
  /** Where each group's standing NPCs are (and which way they face). */
  npcs?: Record<string, { x: number; y: number; h?: number }[]>;
  /** How many of each group are down for good. */
  downed?: Record<string, number>;
  stars: number;
  /** Place lookup (POIs and offsets). */
  place(p: Place): { x: number; y: number };
  /** Which way a place's landmark is turned (radians; 0 if it isn't one). */
  rot?(p: Place): number;
}

/** What the game should do now. */
export type Command =
  | { c: "say"; lines: Line[]; choices: Choice[] }
  | {
      c: "objective";
      text: string;
      marker: { x: number; y: number; r: number } | null;
      timer: number | null;
    }
  | { c: "spawnCar"; def: Extract<StepDef, { k: "spawnCar" }> }
  | { c: "spawnNpcs"; def: Extract<StepDef, { k: "spawnNpcs" }> }
  | { c: "ramp"; at: { x: number; y: number }; heading: number }
  /** Raise the wanted level to at least this. */
  | { c: "wanted"; stars: number }
  | { c: "cutscene"; def: Extract<StepDef, { k: "cutscene" }> }
  /** Those of a group someone's noosed: they follow whoever did it (now in group `into`). */
  | { c: "caught"; group: string; into: string }
  /** A group's gone in the back of the truck: take them out of the world. */
  | { c: "stow"; group: string }
  /** A piece of the load's come off (`left` still on). */
  | {
      c: "cargo";
      car: string;
      left: number;
      what: string;
      line?: string;
      style?: "sheets" | "fireworks";
    }
  | { c: "fireworks"; at: { x: number; y: number }; seconds: number }
  | { c: "weather"; storm: number }
  | { c: "scenery"; def: Extract<StepDef, { k: "scenery" }> }
  /** A word on screen (a toast). */
  | { c: "note"; text: string }
  /** A lawn's been mown this much (0..1): the game redraws the grass. */
  | { c: "mown"; part: number }
  | { c: "passed"; money: number; headline: string | null }
  | { c: "failed"; why: string };

/** How far each side of the mower's middle it cuts (m), and a lawn's cells. */
export const MOW_REACH = 1.1;
const MOW_CELL = 1.25;
export function mowGrid(s: { w: number; d: number }): {
  cols: number;
  rows: number;
  cell: number;
} {
  return {
    cols: Math.max(1, Math.round(s.w / MOW_CELL)),
    rows: Math.max(1, Math.round(s.d / MOW_CELL)),
    cell: MOW_CELL,
  };
}

const inRange = (
  a: { x: number; y: number },
  b: { x: number; y: number },
  r: number,
) => Math.hypot(a.x - b.x, a.y - b.y) <= r;

/** Half the width of a guard's view (radians): about 50 degrees each side. */
export const SIGHT_HALF = 0.87;

/**
 * Whether someone at (px, py) is seen by a guard at (n.x, n.y) facing
 * n.h: anywhere within `radius`, or within `sight` and in front.
 */
export function spots(
  n: { x: number; y: number; h?: number },
  px: number,
  py: number,
  radius: number,
  sight: number,
): boolean {
  const dx = px - n.x;
  const dy = py - n.y;
  const d = Math.hypot(dx, dy);
  if (d <= radius) return true;
  if (d > sight || n.h === undefined) return false;
  let a = Math.atan2(dy, dx) - n.h;
  a = Math.atan2(Math.sin(a), Math.cos(a));
  return Math.abs(a) <= SIGHT_HALF;
}

const mph = (ms: number) => Math.round((ms * 2.237) / 5) * 5;

export type RunState = "running" | "talking" | "cutscene" | "passed" | "failed";

export class MissionRun {
  step = 0;
  state: RunState = "running";
  readonly flags: Record<string, number> = {};
  /** Seconds left on the current step's timer, if it has one. */
  timer: number | null = null;
  /** Collect steps: which items are taken. */
  private taken = new Set<number>();
  /** What earlier steps put down (notices, flamingos): it stays till the quest's over. */
  private leftProps: { prop: string; at: Place[] }[] = [];
  private entered = false;
  private bestAir = 0;
  private lastLeft = -1;
  /** Hold and noose steps: the seconds held so far. */
  held = 0;
  /** Goto steps with cargo: pieces left, and a moment's grace after one comes off. */
  cargoLeft = 0;
  private cargoGrace = 0;
  private overFor = 0;
  /** Goto steps through work zones: the one we're in (-1 none), and the tickets. */
  private zoneIn = -1;
  private ticketed = new Set<number>();
  tickets = 0;
  private slowNoted = false;
  private sinceMark = 0;
  /** Mow steps: which cells of the lawn are cut (1), row by row. */
  mown: Uint8Array | null = null;
  private mownCount = 0;
  private lastPct = -1;

  constructor(readonly def: MissionDef) {}

  private labelIndex(label: string): number {
    const i = this.def.steps.findIndex((s) => s.label === label);
    if (i < 0) throw new Error(`no step labelled ${label} in ${this.def.id}`);
    return i;
  }

  /** Starts the quest: the commands for its first step(s). */
  start(f: Facts): Command[] {
    this.step = 0;
    return this.enter(f);
  }

  /** Into the current step: what it shows or spawns. Instant steps run on. */
  private enter(f: Facts): Command[] {
    const out: Command[] = [];
    for (let guard = 0; guard < 100; guard++) {
      const s = this.def.steps[this.step];
      this.timer = null;
      this.taken = new Set();
      this.entered = false;
      this.bestAir = 0;
      this.lastLeft = -1;
      this.held = 0;
      this.cargoGrace = 0;
      this.overFor = 0;
      this.zoneIn = -1;
      this.ticketed = new Set();
      this.slowNoted = false;
      this.mown = null;
      this.mownCount = 0;
      this.lastPct = -1;
      if (s && s.k === "mow") {
        const g = mowGrid(s);
        this.mown = new Uint8Array(g.cols * g.rows);
        this.lastPct = 0;
      }
      if (s && s.k === "goto" && s.cargo) this.cargoLeft = s.cargo.count;
      if (!s || s.k === "end") {
        this.state = "passed";
        out.push({
          c: "passed",
          money: this.def.reward.money,
          headline:
            (s?.k === "end" ? s.headline : undefined) ??
            this.def.reward.headline ??
            null,
        });
        return out;
      }
      switch (s.k) {
        case "talk":
          this.state = "talking";
          out.push({ c: "say", lines: s.lines, choices: s.choices ?? [] });
          return out;
        case "spawnCar":
          out.push({ c: "spawnCar", def: s });
          this.step++;
          continue;
        case "spawnNpcs":
          out.push({ c: "spawnNpcs", def: s });
          this.step++;
          continue;
        case "wanted":
          out.push({ c: "wanted", stars: s.stars });
          this.step++;
          continue;
        case "weather":
          out.push({ c: "weather", storm: s.storm });
          this.step++;
          continue;
        case "scenery":
          out.push({ c: "scenery", def: s });
          this.step++;
          continue;
        case "fireworks":
          out.push({ c: "fireworks", at: f.place(s.at), seconds: s.seconds });
          this.step++;
          continue;
        case "if":
          this.step =
            (this.flags[s.flag] ?? 0) === s.is
              ? this.labelIndex(s.then)
              : s.else
                ? this.labelIndex(s.else)
                : this.step + 1;
          continue;
        case "cutscene":
          this.state = "cutscene";
          out.push({ c: "cutscene", def: s });
          return out;
        default: {
          this.state = "running";
          if ("timer" in s && s.timer) this.timer = s.timer;
          if (s.k === "lose" && s.stars > 0)
            out.push({ c: "wanted", stars: s.stars });
          if (s.k === "stunt" && s.ramp)
            out.push({
              c: "ramp",
              at: f.place(s.ramp),
              heading: s.rampHeading ?? 0,
            });
          out.push(this.objective(f));
          return out;
        }
      }
    }
    throw new Error(`quest ${this.def.id} loops`);
  }

  /** What's lying about to pick up now (a collect step with a prop): where, and what. */
  props(place: (p: Place) => { x: number; y: number }): {
    x: number;
    y: number;
    prop: string;
    h?: number;
    placed?: boolean;
  }[] {
    if (this.state !== "running" && this.state !== "talking") return [];
    const h = (p: Place) => ("h" in p && p.h !== undefined ? { h: p.h } : {});
    // what earlier steps put down stays where it was put
    const before = this.leftProps.flatMap((l) =>
      l.at.map((p) => ({ ...place(p), ...h(p), prop: l.prop, placed: true })),
    );
    const s = this.def.steps[this.step];
    if (s?.k !== "collect" || !s.prop || this.state !== "running")
      return before;
    // things to put down: where they go (and those put there already)
    if (s.drop)
      return [
        ...before,
        ...s.at.map((p, i) => ({
          ...place(p),
          ...h(p),
          prop: s.prop!,
          placed: this.taken.has(i),
        })),
      ];
    return [
      ...before,
      ...s.at
        .map((p, i) => ({ p, i }))
        .filter((x) => !this.taken.has(x.i))
        .map((x) => ({ ...place(x.p), ...h(x.p), prop: s.prop! })),
    ];
  }

  /** A mow step's lawn: its middle, how it's turned, its cells. */
  lawn(f: Pick<Facts, "place" | "rot">): {
    x: number;
    y: number;
    rot: number;
    w: number;
    d: number;
    cols: number;
    rows: number;
    cell: number;
    mown: Uint8Array;
  } | null {
    const s = this.def.steps[this.step];
    if (s?.k !== "mow" || !this.mown) return null;
    const g = mowGrid(s);
    return {
      ...f.place(s.at),
      rot: f.rot?.(s.at) ?? 0,
      w: s.w,
      d: s.d,
      ...g,
      mown: this.mown,
    };
  }

  /** The current objective, with its marker. */
  objective(f: Facts): Command {
    const s = this.def.steps[this.step];
    let marker: { x: number; y: number; r: number } | null = null;
    let text = "";
    switch (s?.k) {
      case "goto":
        marker = { ...f.place(s.at), r: s.radius ?? 12 };
        text = s.cargo
          ? `${s.text} (${this.cargoLeft} ${s.cargo.what} on)`
          : s.text;
        break;
      case "noose": {
        // the nearest of them that's free
        const best = this.nearest(f, s.group);
        marker = best ? { x: best.x, y: best.y, r: s.radius ?? 2.6 } : null;
        text =
          this.held > 0
            ? `${s.text} (${Math.max(0, Math.ceil(s.seconds - this.held))}s)`
            : s.text;
        break;
      }
      case "lose":
        text = s.text;
        break;
      case "enter": {
        const c = f.cars[s.car];
        marker = c ? { x: c.x, y: c.y, r: 4 } : null;
        text = s.text;
        break;
      }
      case "chase":
      case "escort": {
        const c = f.cars[s.car];
        marker = c ? { x: c.x, y: c.y, r: 6 } : null;
        text = s.text;
        break;
      }
      case "collect": {
        const left = s.at
          .map((p, i) => ({ p, i }))
          .filter((x) => !this.taken.has(x.i));
        const first = left[0];
        marker = first ? { ...f.place(first.p), r: s.radius ?? 3 } : null;
        text = `${s.text} (${s.at.length - left.length}/${s.at.length})`;
        break;
      }
      case "mow": {
        const at = f.place(s.at);
        // (a small marker: the lawn itself shows what's left)
        marker = { ...at, r: 3 };
        const pct = this.mown
          ? Math.floor((this.mownCount / this.mown.length) * 100)
          : 0;
        text = `${s.text} (${pct}% of ${Math.round(s.need * 100)}%)`;
        break;
      }
      case "stunt":
        marker = s.ramp ? { ...f.place(s.ramp), r: 8 } : null;
        text = s.text;
        break;
      case "hold": {
        marker = { ...f.place(s.at), r: s.radius };
        const left = Math.max(0, Math.ceil(s.seconds - this.held));
        text = `${s.text} (${left}s)`;
        break;
      }
      case "defeat": {
        const left = f.standing[s.group] ?? 0;
        text = left > 0 && !s.mark ? `${s.text} (${left} left)` : s.text;
        if (s.mark) {
          const n = this.nearest(f, s.group);
          marker = n ? { x: n.x, y: n.y, r: 2 } : null;
        }
        break;
      }
    }
    return { c: "objective", text, marker, timer: this.timer };
  }

  /** The one of a group nearest this player (the first in the facts). */
  private nearest(f: Facts, group: string): { x: number; y: number } | null {
    const me = f.players[0];
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    for (const n of f.npcs?.[group] ?? []) {
      const d = me ? Math.hypot(n.x - me.x, n.y - me.y) : 0;
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  /** Each frame: checks the current step; returns any commands. */
  update(dt: number, f: Facts): Command[] {
    if (this.state !== "running") return [];
    const s = this.def.steps[this.step];
    if (!s) return [];
    if (this.timer !== null) {
      this.timer -= dt;
      if (this.timer <= 0)
        return this.fail(
          "failText" in s && s.failText ? s.failText : "Out of time.",
        );
    }
    const near = (p: Place, r: number, car?: string) => {
      const at = f.place(p);
      return f.players.some(
        (pl) =>
          Math.hypot(pl.x - at.x, pl.y - at.y) <= r && (!car || pl.car === car),
      );
    };
    let done = false;
    // things to say on the way (a work zone, a ticket), whatever else happens
    const extra: Command[] = [];
    switch (s.k) {
      case "enter":
        if (f.cars[s.car]?.wrecked) return this.fail("The car's wrecked.");
        done = f.players.some((p) => p.car === s.car);
        break;
      case "goto":
        if (s.car && f.cars[s.car]?.wrecked)
          return this.fail("The car's wrecked.");
        if (s.car && s.cargo) {
          const c = f.cars[s.car];
          this.cargoGrace = Math.max(0, this.cargoGrace - dt);
          const over = (c?.speed ?? 0) > s.cargo.maxSpeed;
          this.overFor = over ? this.overFor + dt : 0;
          if (
            c &&
            this.cargoGrace <= 0 &&
            (this.overFor > 0.6 || (c.impact ?? 0) > 5)
          ) {
            const lost = s.cargo.count - this.cargoLeft;
            const lines = s.cargo.lines;
            const line = {
              ...(lines?.length
                ? { line: lines[Math.min(lost, lines.length - 1)] }
                : {}),
              ...(s.cargo.style ? { style: s.cargo.style } : {}),
            };
            this.cargoLeft--;
            this.cargoGrace = lines ? 2.5 : 1.4;
            this.overFor = 0;
            if (this.cargoLeft <= 0)
              return [
                {
                  c: "cargo",
                  car: s.car,
                  left: 0,
                  what: s.cargo.what,
                  ...line,
                },
                ...this.fail(
                  s.cargo.failText ??
                    `The last of the ${s.cargo.what} blew off.`,
                ),
              ];
            return [
              {
                c: "cargo",
                car: s.car,
                left: this.cargoLeft,
                what: s.cargo.what,
                ...line,
              },
              this.objective(f),
            ];
          }
        }
        if (s.car && s.zones) {
          const c = f.cars[s.car];
          const z = s.zones;
          const inZone = c
            ? z.at.findIndex((p) => {
                const a = f.place(p);
                return Math.hypot(c.x - a.x, c.y - a.y) <= z.radius;
              })
            : -1;
          if (inZone !== this.zoneIn) {
            this.zoneIn = inZone;
            if (inZone >= 0)
              extra.push({
                c: "note",
                text: `Work zone: ${mph(z.maxSpeed)} mph. Fines doubled.`,
              });
          }
          if (
            c &&
            inZone >= 0 &&
            !this.ticketed.has(inZone) &&
            (c.speed ?? 0) > z.maxSpeed
          ) {
            this.ticketed.add(inZone);
            this.tickets++;
            extra.push(
              { c: "wanted", stars: Math.min(5, this.tickets) },
              {
                c: "note",
                text: "Speeding in a work zone! Somebody called it in.",
              },
            );
          }
        }
        if (s.avoid) {
          const a = s.avoid;
          const seen = (f.npcs?.[a.group] ?? []).some((n) =>
            f.players.some((p) => spots(n, p.x, p.y, a.radius, a.sight)),
          );
          if (seen) return this.fail(a.failText ?? "Spotted.");
        }
        done = near(s.at, s.radius ?? 12, s.car);
        if (done && s.minSpeed && s.car) {
          const fast = (f.cars[s.car]?.speed ?? 0) >= s.minSpeed;
          if (!fast && !this.slowNoted) {
            this.slowNoted = true;
            extra.push({
              c: "note",
              text: `Faster! (${mph(s.minSpeed)} mph or more)`,
            });
          }
          done = fast;
        }
        if (done && s.with) {
          const at = f.place(s.at);
          const r = (s.radius ?? 12) + 6;
          const here = (f.npcs?.[s.with.group] ?? []).filter(
            (n) => Math.hypot(n.x - at.x, n.y - at.y) <= r,
          ).length;
          done = here >= s.with.count;
        }
        if (done && s.with?.stow) {
          this.step++;
          return [
            ...extra,
            { c: "stow", group: s.with.group },
            ...this.enter(f),
          ];
        }
        break;
      case "noose": {
        if ((f.standing[s.group] ?? 0) === 0)
          return this.fail(
            s.failText ?? "That one was meant to go home alive.",
          );
        const r = s.radius ?? 2.6;
        const close = (f.npcs?.[s.group] ?? []).some((n) =>
          f.players.some((p) => Math.hypot(p.x - n.x, p.y - n.y) <= r),
        );
        const before = Math.ceil(s.seconds - this.held);
        if (close) this.held += dt;
        else this.held = Math.max(0, this.held - dt * 0.5);
        done = this.held >= s.seconds;
        if (done) {
          this.step++;
          return [
            { c: "caught", group: s.group, into: s.into ?? s.group },
            ...this.enter(f),
          ];
        }
        if (
          Math.ceil(s.seconds - this.held) !== before ||
          (close && this.held < dt * 1.5)
        )
          return [this.objective(f)];
        break;
      }
      case "chase": {
        const c = f.cars[s.car];
        done = !c || c.wrecked || c.stopped;
        // a marker that moves (now and then: it goes to friends too)
        this.sinceMark += dt;
        if (!done && this.sinceMark >= 0.5) {
          this.sinceMark = 0;
          return [this.objective(f)];
        }
        break;
      }
      case "escort": {
        const c = f.cars[s.car];
        if (!c || c.wrecked)
          return this.fail(s.failText ?? "They didn't make it.");
        const gap = Math.min(
          ...f.players.map((p) => Math.hypot(p.x - c.x, p.y - c.y)),
        );
        // too far behind for too long: they're on their own
        this.overFor = gap > (s.maxGap ?? 150) ? this.overFor + dt : 0;
        if (this.overFor > 8)
          return this.fail("You lost them. They're on their own now.");
        done = inRange(c, f.place(s.at), s.radius ?? 14);
        this.sinceMark += dt;
        if (!done && this.sinceMark >= 0.5) {
          this.sinceMark = 0;
          return [this.objective(f)];
        }
        break;
      }
      case "defeat": {
        if (s.alive && (f.downed?.[s.group] ?? 0) > 0)
          return this.fail(s.failText ?? "They were wanted alive.");
        const left = f.standing[s.group] ?? 0;
        done = left === 0;
        // a marker that moves: a fresh one now and then (it goes to friends too)
        this.sinceMark += dt;
        const moved = !!s.mark && this.sinceMark >= 0.5;
        if (!done && (left !== this.lastLeft || moved)) {
          this.lastLeft = left;
          this.sinceMark = 0;
          return [this.objective(f)];
        }
        break;
      }
      case "collect": {
        if (s.avoid) {
          const a = s.avoid;
          const seen = (f.npcs?.[a.group] ?? []).some((n) =>
            f.players.some((p) => spots(n, p.x, p.y, a.radius, a.sight)),
          );
          if (seen) return this.fail(a.failText ?? "Spotted.");
        }
        const before = this.taken.size;
        s.at.forEach((p, i) => {
          if (!this.taken.has(i) && near(p, s.radius ?? 3)) this.taken.add(i);
        });
        done = this.taken.size === s.at.length;
        if (done && s.drop && s.prop)
          this.leftProps.push({ prop: s.prop, at: s.at });
        // (a new objective only when the count changes: it goes to friends too)
        if (!done && this.taken.size !== before) return [this.objective(f)];
        break;
      }
      case "mow": {
        if (s.car && f.cars[s.car]?.wrecked)
          return this.fail("The mower's wrecked.");
        const g = mowGrid(s);
        const at = f.place(s.at);
        const rot = f.rot?.(s.at) ?? 0;
        const c = Math.cos(rot);
        const sn = Math.sin(rot);
        for (const p of f.players) {
          if (s.car && p.car !== s.car) continue;
          // into the lawn's frame (dx along its width, dy out of its front)
          const ox = p.x - at.x;
          const oy = p.y - at.y;
          const u = ox * c + oy * sn + s.w / 2;
          const v = ox * sn - oy * c + s.d / 2;
          const r = MOW_REACH / g.cell;
          const i0 = Math.floor(u / g.cell - r);
          const i1 = Math.floor(u / g.cell + r);
          const j0 = Math.floor(v / g.cell - r);
          const j1 = Math.floor(v / g.cell + r);
          for (let j = Math.max(0, j0); j <= Math.min(g.rows - 1, j1); j++)
            for (let i = Math.max(0, i0); i <= Math.min(g.cols - 1, i1); i++) {
              const cu = (i + 0.5) * g.cell - u;
              const cv = (j + 0.5) * g.cell - v;
              if (cu * cu + cv * cv > MOW_REACH * MOW_REACH) continue;
              const k = j * g.cols + i;
              if (!this.mown![k]) {
                this.mown![k] = 1;
                this.mownCount++;
              }
            }
        }
        const part = this.mownCount / this.mown!.length;
        done = part >= s.need;
        const pct = Math.floor(part * 100);
        if (!done && pct !== this.lastPct) {
          this.lastPct = pct;
          return [{ c: "mown", part }, this.objective(f)];
        }
        break;
      }
      case "hold": {
        const before = Math.ceil(s.seconds - this.held);
        if (near(s.at, s.radius)) this.held += dt;
        done = this.held >= s.seconds;
        if (!done && Math.ceil(s.seconds - this.held) !== before)
          return [this.objective(f)];
        break;
      }
      case "stunt": {
        for (const p of f.players)
          if (!s.car || p.car === s.car)
            this.bestAir = Math.max(this.bestAir, p.air);
        done = this.bestAir >= s.air;
        break;
      }
      case "lose":
        if (f.stars > 0) this.entered = true;
        done = this.entered && f.stars === 0;
        if (!this.entered && s.stars === 0) done = true;
        break;
    }
    if (!done) return extra;
    this.step++;
    return [...extra, ...this.enter(f)];
  }

  /** The talk (or cutscene) finished, with the choice made (index), if any. */
  advance(f: Facts, choice = -1): Command[] {
    if (this.state !== "talking" && this.state !== "cutscene") return [];
    const s = this.def.steps[this.step];
    if (s.k === "talk" && s.choices && s.choices.length) {
      const c = s.choices[Math.max(0, Math.min(s.choices.length - 1, choice))];
      if (c.set) Object.assign(this.flags, c.set);
      this.step = c.goto ? this.labelIndex(c.goto) : this.step + 1;
    } else this.step++;
    this.state = "running";
    return this.enter(f);
  }

  /** Something went wrong outside the steps (the player went down, say). */
  fail(why: string): Command[] {
    this.state = "failed";
    return [{ c: "failed", why }];
  }
}

/** A choice from everyone's votes: the most votes; a tie goes to the host. */
export function tally(
  votes: Map<number, number>,
  host: number,
  options: number,
): number {
  const count = new Array<number>(options).fill(0);
  for (const v of votes.values()) if (v >= 0 && v < options) count[v]++;
  const best = Math.max(...count);
  const tied = count.map((n, i) => (n === best ? i : -1)).filter((i) => i >= 0);
  if (tied.length === 1) return tied[0];
  const hostVote = votes.get(host);
  if (hostVote !== undefined && tied.includes(hostVote)) return hostVote;
  return tied[0];
}

/** Which quests a giver offers now: the next in each chain not yet done. */
export function available(
  all: MissionDef[],
  done: Set<string>,
  giver: string,
): MissionDef | null {
  const chain = all
    .filter((m) => m.giver === giver)
    .sort((a, b) => a.order - b.order);
  return chain.find((m) => !done.has(m.id)) ?? null;
}
