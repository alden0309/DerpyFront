// DTD: the connection to a room. Sends this player's state (and the police
// and parked cars it owns) 15 times a second; keeps everyone else's last
// few snapshots and plays them back a little behind, smoothly. Keeps a
// running estimate of the room's clock, which the traffic, the people and
// the time of day all run on.

import {
  decodeState,
  DORPU_WS_PATH,
  encodeEnt,
  encodeState,
  ENT_LEN,
  type DorpuEvent,
  type NetEnt,
  type NetState,
  type RoomInfo,
  type RoomMember,
  type ServerMsg,
} from "../../engine/Protocol";

/** How far behind real time others are drawn (ms). */
const DELAY = 130;

interface Snap {
  c: number;
  s: NetState;
}

export interface RemoteView {
  pid: number;
  name: string;
  s: NetState;
}

export interface RemoteEnt {
  owner: number;
  id: number;
  kind: number;
  x: number;
  y: number;
  z: number;
  h: number;
  anim: number;
  hp: number;
  model: number;
  color: number;
}

export interface NetHandlers {
  event(from: number, e: DorpuEvent): void;
  hit(from: number, ent: number, weapon: number, damage: number): void;
  chat(from: number, text: string): void;
  joined(m: RoomMember): void;
  left(pid: number): void;
  closed(reason: string): void;
}

export class Net {
  private ws: WebSocket | null = null;
  pid = 0;
  room: RoomInfo | null = null;
  readonly names = new Map<number, string>();
  private readonly snaps = new Map<number, Snap[]>();
  private entSnaps: { c: number; e: number[][] }[] = [];
  /** room clock (ms) = performance.now() + offset */
  private offset = 0;
  private offsetSet = false;
  private pingTimer = 0;
  private sendTimer = 0;
  handlers: NetHandlers | null = null;

  /** Opens the socket and joins (or makes) a room. */
  connect(
    token: string,
    join: string,
    solo: boolean,
    timeoutMs = 8000,
  ): Promise<RoomInfo> {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${proto}//${location.host}${DORPU_WS_PATH}`);
      this.ws = ws;
      const timer = setTimeout(() => {
        reject(new Error("The room didn't answer."));
        ws.close();
      }, timeoutMs);
      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            t: "hello",
            token,
            join: solo ? "new" : join,
            solo,
          }),
        );
      };
      ws.onmessage = (ev) => {
        let msg: ServerMsg;
        try {
          msg = JSON.parse(String(ev.data)) as ServerMsg;
        } catch {
          return;
        }
        if (msg.t === "welcome") {
          clearTimeout(timer);
          this.pid = msg.pid;
          this.room = msg.room;
          for (const m of msg.room.members) this.names.set(m.pid, m.name);
          this.setClock(msg.room.clock);
          this.pingTimer = window.setInterval(() => this.ping(), 2000);
          resolve(msg.room);
          return;
        }
        if (msg.t === "err" && !this.room) {
          clearTimeout(timer);
          reject(new Error(ERRORS[msg.code] ?? msg.code));
          return;
        }
        this.receive(msg);
      };
      ws.onclose = () => {
        clearTimeout(timer);
        if (!this.room) reject(new Error("Couldn't reach the room."));
        else this.handlers?.closed("The connection to the room was lost.");
        if (this.pingTimer) clearInterval(this.pingTimer);
      };
    });
  }

  private setClock(serverMs: number, rtt = 0): void {
    const o = serverMs + rtt / 2 - performance.now();
    if (!this.offsetSet) {
      this.offset = o;
      this.offsetSet = true;
    } else {
      // ease towards the new estimate; never jump backwards much
      this.offset += (o - this.offset) * 0.2;
    }
  }

  private ping(): void {
    this.send({ t: "ping", c: performance.now() });
  }

  /** The room's clock, in seconds. */
  clock(): number {
    return (performance.now() + this.offset) / 1000;
  }

  private receive(msg: ServerMsg): void {
    switch (msg.t) {
      case "pong":
        this.setClock(msg.s, performance.now() - msg.c);
        return;
      case "snap": {
        const seen = new Set<number>();
        for (const row of msg.p) {
          const pid = row[0];
          const s = decodeState(row.slice(1));
          if (!s) continue;
          seen.add(pid);
          let list = this.snaps.get(pid);
          if (!list) this.snaps.set(pid, (list = []));
          list.push({ c: msg.c, s });
          if (list.length > 20) list.shift();
        }
        for (const pid of [...this.snaps.keys()])
          if (!seen.has(pid) && !this.names.has(pid)) this.snaps.delete(pid);
        this.entSnaps.push({ c: msg.c, e: msg.e });
        if (this.entSnaps.length > 12) this.entSnaps.shift();
        return;
      }
      case "join":
        this.names.set(msg.m.pid, msg.m.name);
        this.handlers?.joined(msg.m);
        return;
      case "leave":
        this.names.delete(msg.pid);
        this.snaps.delete(msg.pid);
        this.handlers?.left(msg.pid);
        return;
      case "host":
        if (this.room) this.room.host = msg.pid;
        return;
      case "ev":
        this.handlers?.event(msg.from, msg.e);
        return;
      case "hit":
        this.handlers?.hit(msg.from, msg.ent, msg.w, msg.d);
        return;
      case "chat":
        this.handlers?.chat(msg.from, msg.m);
        return;
      case "err":
        if (msg.code === "too_fast" || msg.code === "bad_message")
          this.handlers?.closed("The room hung up.");
        return;
    }
  }

  private send(m: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  /** Called every frame: sends this player's state 15 times a second. */
  tick(dt: number, state: () => { s: NetState; e: NetEnt[] }): void {
    this.sendTimer = Math.min(1 / 15, this.sendTimer - dt);
    if (this.sendTimer > 0) return;
    this.sendTimer = 1 / 15;
    const { s, e } = state();
    this.send({ t: "st", s: encodeState(s), e: e.slice(0, 24).map(encodeEnt) });
  }

  sendEvent(e: DorpuEvent): void {
    this.send({ t: "ev", e });
  }

  sendHit(to: number, ent: number, w: number, d: number): void {
    this.send({ t: "hit", to, ent, w, d: Math.round(d * 100) / 100 });
  }

  chat(m: string): void {
    this.send({ t: "chat", m });
  }

  /** Everyone else, as they were a moment ago, smoothly. */
  remotes(): RemoteView[] {
    const t = this.clock() * 1000 - DELAY;
    const out: RemoteView[] = [];
    for (const [pid, list] of this.snaps) {
      if (!list.length) continue;
      let a = list[0];
      let b = list[0];
      for (let i = 0; i < list.length; i++) {
        if (list[i].c <= t) a = list[i];
        if (list[i].c >= t) {
          b = list[i];
          break;
        }
        b = list[i];
      }
      const span = b.c - a.c;
      const k = span > 0 ? Math.max(0, Math.min(1, (t - a.c) / span)) : 1;
      out.push({
        pid,
        name: this.names.get(pid) ?? "",
        s: lerpState(a.s, b.s, k),
      });
    }
    return out;
  }

  /** Everyone else's police and parked cars, smoothly. */
  ents(): RemoteEnt[] {
    const t = this.clock() * 1000 - DELAY;
    const L = this.entSnaps;
    if (!L.length) return [];
    let a = L[0];
    let b = L[0];
    for (const s of L) {
      if (s.c <= t) a = s;
      if (s.c >= t) {
        b = s;
        break;
      }
      b = s;
    }
    const span = b.c - a.c;
    const k = span > 0 ? Math.max(0, Math.min(1, (t - a.c) / span)) : 1;
    const before = new Map(a.e.map((r) => [`${r[0]}:${r[1]}`, r]));
    const out: RemoteEnt[] = [];
    for (const r of b.e) {
      if (r.length !== ENT_LEN + 1) continue;
      const p = before.get(`${r[0]}:${r[1]}`) ?? r;
      out.push({
        owner: r[0],
        id: r[1],
        kind: r[2],
        x: p[3] + (r[3] - p[3]) * k,
        y: p[4] + (r[4] - p[4]) * k,
        z: p[5] + (r[5] - p[5]) * k,
        h: lerpAngle(p[6], r[6], k),
        anim: r[7],
        hp: r[8],
        model: r[9],
        color: r[10],
      });
    }
    return out;
  }

  close(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.handlers = null;
    this.ws?.close();
    this.ws = null;
  }
}

function lerpAngle(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

function lerpState(a: NetState, b: NetState, k: number): NetState {
  // a jump (a respawn, a teleport): no sliding across the map
  if (Math.hypot(b.x - a.x, b.y - a.y) > 60) return b;
  return {
    ...b,
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: a.z + (b.z - a.z) * k,
    h: lerpAngle(a.h, b.h, k),
    aim: lerpAngle(a.aim, b.aim, k),
    steer: a.steer + (b.steer - a.steer) * k,
  };
}

const ERRORS: Record<string, string> = {
  signed_out: "Sign in to play.",
  coming_soon: "Derp Theft Dorpu is coming soon.",
  no_such_room: "There's no room with that code.",
  room_full: "That room is full (16 people).",
  too_many_rooms: "Too many rooms are open right now. Try again soon.",
};
