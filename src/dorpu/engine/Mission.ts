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
  | { x: number; y: number };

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
      /** Gators: a big one (Big Tony), and one that runs from you. */
      big?: boolean;
      flee?: boolean;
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
      cargo?: { count: number; maxSpeed: number; what: string };
    }
  | {
      k: "chase";
      label?: string;
      text: string;
      car: string;
      timer?: number;
      failText?: string;
    }
  | { k: "defeat"; label?: string; text: string; group: string }
  | {
      k: "collect";
      label?: string;
      text: string;
      at: Place[];
      radius?: number;
      /** What lies there to pick up (drawn by the game). */
      prop?: PropKind;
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
  | { k: "end"; label?: string };

export type NpcKindName = "goon" | "worker" | "snowbird" | "tourist" | "gator";

export type PropKind = "cone" | "book" | "box" | "flamingo" | "groceries";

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
  /** Where each group's standing NPCs are. */
  npcs?: Record<string, { x: number; y: number }[]>;
  stars: number;
  /** Place lookup (POIs and offsets). */
  place(p: Place): { x: number; y: number };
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
  | { c: "cargo"; car: string; left: number; what: string }
  | { c: "weather"; storm: number }
  | { c: "passed"; money: number; headline: string | null }
  | { c: "failed"; why: string };

export type RunState = "running" | "talking" | "cutscene" | "passed" | "failed";

export class MissionRun {
  step = 0;
  state: RunState = "running";
  readonly flags: Record<string, number> = {};
  /** Seconds left on the current step's timer, if it has one. */
  timer: number | null = null;
  /** Collect steps: which items are taken. */
  private taken = new Set<number>();
  private entered = false;
  private bestAir = 0;
  private lastLeft = -1;
  /** Hold and noose steps: the seconds held so far. */
  held = 0;
  /** Goto steps with cargo: pieces left, and a moment's grace after one comes off. */
  cargoLeft = 0;
  private cargoGrace = 0;
  private overFor = 0;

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
      if (s && s.k === "goto" && s.cargo) this.cargoLeft = s.cargo.count;
      if (!s || s.k === "end") {
        this.state = "passed";
        out.push({
          c: "passed",
          money: this.def.reward.money,
          headline: this.def.reward.headline ?? null,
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
  props(
    place: (p: Place) => { x: number; y: number },
  ): { x: number; y: number; prop: string }[] {
    const s = this.def.steps[this.step];
    if (this.state !== "running" || s?.k !== "collect" || !s.prop) return [];
    return s.at
      .map((p, i) => ({ p, i }))
      .filter((x) => !this.taken.has(x.i))
      .map((x) => ({ ...place(x.p), prop: s.prop! }));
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
        const list = f.npcs?.[s.group] ?? [];
        const me = f.players[0];
        let best: { x: number; y: number } | null = null;
        for (const n of list)
          if (
            !best ||
            (me &&
              Math.hypot(n.x - me.x, n.y - me.y) <
                Math.hypot(best.x - me.x, best.y - me.y))
          )
            best = n;
        marker = best ? { ...best, r: s.radius ?? 2.6 } : null;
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
      case "chase": {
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
        text = left > 0 ? `${s.text} (${left} left)` : s.text;
        break;
      }
    }
    return { c: "objective", text, marker, timer: this.timer };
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
            this.cargoLeft--;
            this.cargoGrace = 1.4;
            this.overFor = 0;
            if (this.cargoLeft <= 0)
              return [
                { c: "cargo", car: s.car, left: 0, what: s.cargo.what },
                ...this.fail(`The last of the ${s.cargo.what} blew off.`),
              ];
            return [
              {
                c: "cargo",
                car: s.car,
                left: this.cargoLeft,
                what: s.cargo.what,
              },
              this.objective(f),
            ];
          }
        }
        if (s.car && !f.players.some((p) => p.car === s.car) && this.entered) {
          // out of the quest car: point back at it
        }
        done = near(s.at, s.radius ?? 12, s.car);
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
          return [{ c: "stow", group: s.with.group }, ...this.enter(f)];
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
        break;
      }
      case "defeat": {
        const left = f.standing[s.group] ?? 0;
        done = left === 0;
        if (!done && left !== this.lastLeft) {
          this.lastLeft = left;
          return [this.objective(f)];
        }
        break;
      }
      case "collect": {
        s.at.forEach((p, i) => {
          if (!this.taken.has(i) && near(p, s.radius ?? 3)) this.taken.add(i);
        });
        done = this.taken.size === s.at.length;
        if (!done) return [this.objective(f)];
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
    if (!done) return [];
    this.step++;
    return this.enter(f);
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
