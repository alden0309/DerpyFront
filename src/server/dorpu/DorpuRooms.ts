// DTD: Derp Theft Dorpu's rooms, in the master's memory. A room is a seed
// (for the city's traffic and people), a clock, and up to 16 people. Each
// client owns its character (or car) and the police after it, and sends
// them about 15 times a second; the server keeps the latest of each and
// sends every client everyone else's, 15 times a second. It checks the
// little worth checking among friends: that whoever connects may play, and
// that a hit someone reports was possible at all (near enough, not too
// often, not harder than the weapon hits).
//
// A room outlives a reload: it closes once it's been empty for a while.

import { randomInt } from "crypto";
import type http from "http";
import type { Duplex } from "stream";
import { WebSocket, WebSocketServer } from "ws";
import {
  ClientMsgSchema,
  decodeState,
  DORPU_WS_PATH,
  ENT_LEN,
  ROOM_MAX,
  SEND_HZ,
  type DorpuError,
  type RoomInfo,
  type ServerMsg,
} from "../../dorpu/engine/Protocol";
import { plausibleHit, WEAPONS } from "../../dorpu/engine/Weapons";
import { logger } from "../Logger";

const log = logger.child({ component: "DorpuRooms" });

export const DORPU_LIMITS = {
  maxRooms: 40,
  /** An empty room closes after this (long enough for a reload). */
  emptyGraceMs: 60_000,
  /** A connection that hasn't said hello in this long is closed. */
  helloTimeoutMs: 10_000,
  /** Messages a second, after a burst. */
  msgPerSecond: 45,
  msgBurst: 90,
  /** How far behind positions may be when a hit is checked (m). */
  hitSlack: 14,
};

export interface DorpuConn {
  send(msg: ServerMsg): void;
  close(code: number, reason: string): void;
}

export type DorpuAuth = (
  token: string,
) => Promise<{ id: number; name: string } | "coming_soon" | null>;

interface Member {
  pid: number;
  account: number;
  name: string;
  conn: DorpuConn;
  state: number[] | null;
  ents: number[][];
  /** Recent hits by weapon (ms times), for the rate check. */
  hits: Map<number, number[]>;
}

interface Room {
  code: string;
  seed: number;
  created: number;
  host: number;
  solo: boolean;
  members: Map<number, Member>;
  emptySince: number | null;
}

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export interface DorpuSession {
  message(raw: string): Promise<void>;
  close(): void;
}

export class DorpuRooms {
  private readonly rooms = new Map<string, Room>();
  private nextPid = 1;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly now: () => number;
  private readonly rand: (n: number) => number;

  constructor(
    private readonly auth: DorpuAuth,
    opts: { now?: () => number; rand?: (n: number) => number } = {},
  ) {
    this.now = opts.now ?? Date.now;
    this.rand = opts.rand ?? ((n) => randomInt(n));
  }

  start(): void {
    this.timer ??= setInterval(() => this.tick(), 1000 / SEND_HZ);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  roomCount(): number {
    return this.rooms.size;
  }

  room(code: string): Readonly<Room> | undefined {
    return this.rooms.get(code);
  }

  /** For who's online: people in a room, by account. */
  playing(): Set<number> {
    const out = new Set<number>();
    for (const r of this.rooms.values())
      for (const m of r.members.values()) out.add(m.account);
    return out;
  }

  private makeCode(): string {
    for (;;) {
      let c = "";
      for (let i = 0; i < 5; i++) c += CODE_CHARS[this.rand(CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  private info(room: Room): RoomInfo {
    return {
      code: room.code,
      seed: room.seed,
      clock: this.now() - room.created,
      host: room.host,
      solo: room.solo,
      members: [...room.members.values()].map((m) => ({
        pid: m.pid,
        name: m.name,
      })),
    };
  }

  private listed(): { code: string; host: string; n: number }[] {
    return [...this.rooms.values()]
      .filter((r) => !r.solo && r.members.size > 0 && r.members.size < ROOM_MAX)
      .map((r) => ({
        code: r.code,
        host: r.members.get(r.host)?.name ?? "",
        n: r.members.size,
      }));
  }

  connect(conn: DorpuConn): DorpuSession {
    let me: Member | null = null;
    let room: Room | null = null;
    let tokens = DORPU_LIMITS.msgBurst;
    let last = this.now();
    let closed = false;
    let hello = false;
    const timeout = setTimeout(() => {
      if (!me && !closed) conn.close(4000, "hello");
    }, DORPU_LIMITS.helloTimeoutMs);
    timeout.unref?.();

    const fail = (code: DorpuError, close = true) => {
      conn.send({ t: "err", code });
      if (close) conn.close(4001, code);
    };

    const leave = () => {
      if (!me || !room) return;
      const r = room;
      r.members.delete(me.pid);
      this.broadcast(r, { t: "leave", pid: me.pid });
      if (r.host === me.pid) {
        const next = r.members.keys().next();
        if (!next.done) {
          r.host = next.value;
          this.broadcast(r, { t: "host", pid: r.host });
        }
      }
      if (r.members.size === 0) r.emptySince = this.now();
      me = null;
      room = null;
    };

    return {
      message: async (raw: string) => {
        if (closed) return;
        const t = this.now();
        tokens = Math.min(
          DORPU_LIMITS.msgBurst,
          tokens + ((t - last) / 1000) * DORPU_LIMITS.msgPerSecond,
        );
        last = t;
        if (--tokens < 0) {
          fail("too_fast");
          return;
        }
        let json: unknown;
        try {
          json = JSON.parse(raw);
        } catch {
          fail("bad_message");
          return;
        }
        const parsed = ClientMsgSchema.safeParse(json);
        if (!parsed.success) {
          fail("bad_message", me !== null);
          return;
        }
        const msg = parsed.data;
        if (msg.t === "hello") {
          if (hello) return;
          hello = true;
          const who = await this.auth(msg.token);
          if (closed) return;
          if (who === null) return fail("signed_out");
          if (who === "coming_soon") return fail("coming_soon");
          let r: Room | undefined;
          if (msg.join === "new" || msg.solo) {
            if (this.rooms.size >= DORPU_LIMITS.maxRooms) this.sweep(true);
            if (this.rooms.size >= DORPU_LIMITS.maxRooms)
              return fail("too_many_rooms");
            r = this.create(!!msg.solo);
          } else if (msg.join === "any") {
            r = [...this.rooms.values()].find(
              (x) => !x.solo && x.members.size > 0 && x.members.size < ROOM_MAX,
            );
            if (!r) {
              if (this.rooms.size >= DORPU_LIMITS.maxRooms)
                return fail("too_many_rooms");
              r = this.create(false);
            }
          } else {
            r = this.rooms.get(msg.join);
            if (!r || r.solo) return fail("no_such_room");
          }
          if (r.members.size >= ROOM_MAX) return fail("room_full");
          me = {
            pid: this.nextPid++,
            account: who.id,
            name: who.name,
            conn,
            state: null,
            ents: [],
            hits: new Map(),
          };
          room = r;
          if (r.members.size === 0) r.host = me.pid;
          this.broadcast(r, { t: "join", m: { pid: me.pid, name: me.name } });
          r.members.set(me.pid, me);
          r.emptySince = null;
          conn.send({ t: "welcome", pid: me.pid, room: this.info(r) });
          log.info("dorpu join", {
            room: r.code,
            pid: me.pid,
            n: r.members.size,
          });
          return;
        }
        if (msg.t === "rooms") {
          conn.send({ t: "rooms", list: this.listed() });
          return;
        }
        if (!me || !room) return fail("bad_message");
        switch (msg.t) {
          case "st": {
            if (!decodeState(msg.s)) return;
            me.state = msg.s;
            me.ents = (msg.e ?? []).filter((e) => e.length === ENT_LEN);
            return;
          }
          case "ping":
            conn.send({ t: "pong", c: msg.c, s: t - room.created });
            return;
          case "chat":
            this.broadcast(room, { t: "chat", from: me.pid, m: msg.m }, me.pid);
            return;
          case "ev": {
            const e = msg.e;
            if (e.k === "ride" || e.k === "takeParked" || e.k === "revive") {
              const to = room.members.get(
                e.k === "takeParked" ? e.owner : e.to,
              );
              to?.conn.send({ t: "ev", from: me.pid, e });
              return;
            }
            this.broadcast(room, { t: "ev", from: me.pid, e }, me.pid);
            return;
          }
          case "hit": {
            const target = room.members.get(msg.to);
            if (!target || target === me) return;
            if (!this.hitOk(me, target, msg.ent, msg.w, msg.d, t)) return;
            target.conn.send({
              t: "hit",
              from: me.pid,
              ent: msg.ent,
              w: msg.w,
              d: msg.d,
            });
            return;
          }
        }
      },
      close: () => {
        if (closed) return;
        closed = true;
        clearTimeout(timeout);
        leave();
      },
    };
  }

  /** A hit someone says they landed: possible, at all? */
  private hitOk(
    me: Member,
    target: Member,
    ent: number,
    w: number,
    d: number,
    t: number,
  ): boolean {
    const spec = WEAPONS[w];
    const a = me.state ? decodeState(me.state) : null;
    if (!spec || !a) return false;
    let tx: number;
    let ty: number;
    let tz: number;
    if (ent < 0) {
      const b = target.state ? decodeState(target.state) : null;
      if (!b) return false;
      [tx, ty, tz] = [b.x, b.y, b.z];
    } else {
      const e = target.ents.find((x) => x[0] === ent);
      if (!e) return false;
      [tx, ty, tz] = [e[2], e[3], e[4]];
    }
    const dist = Math.hypot(a.x - tx, a.y - ty, a.z - tz);
    if (!plausibleHit(spec, d, dist, DORPU_LIMITS.hitSlack)) return false;
    // not more often than it fires (pellets count once a shot)
    const list = (me.hits.get(w) ?? []).filter((x) => t - x < 1000);
    const perSecond = Math.ceil(1 / spec.cooldown) + 1;
    if (list.length >= perSecond * 3) return false;
    list.push(t);
    me.hits.set(w, list);
    return true;
  }

  private create(solo: boolean): Room {
    const room: Room = {
      code: this.makeCode(),
      seed: this.rand(0x7fffffff),
      created: this.now(),
      host: 0,
      solo,
      members: new Map(),
      emptySince: this.now(),
    };
    this.rooms.set(room.code, room);
    log.info("dorpu room", { room: room.code, solo });
    return room;
  }

  private broadcast(room: Room, msg: ServerMsg, except?: number): void {
    for (const m of room.members.values())
      if (m.pid !== except) m.conn.send(msg);
  }

  /** Empty rooms past their grace go (all empty ones if `hard`). */
  private sweep(hard = false): void {
    const t = this.now();
    for (const [code, r] of this.rooms) {
      if (
        r.members.size === 0 &&
        r.emptySince !== null &&
        (hard || t - r.emptySince > DORPU_LIMITS.emptyGraceMs)
      ) {
        this.rooms.delete(code);
      }
    }
  }

  /** Everyone's latest, to everyone else. */
  tick(): void {
    this.sweep();
    const t = this.now();
    for (const r of this.rooms.values()) {
      if (r.members.size === 0) continue;
      const all = [...r.members.values()];
      const c = t - r.created;
      for (const m of all) {
        const p: number[][] = [];
        const e: number[][] = [];
        for (const o of all) {
          if (o === m) continue;
          if (o.state) p.push([o.pid, ...o.state]);
          for (const x of o.ents) e.push([o.pid, ...x]);
        }
        m.conn.send({ t: "snap", c, p, e });
      }
    }
  }
}

/**
 * Serves the rooms' socket on `server` at DORPU_WS_PATH. Other paths are
 * left to their own handlers (Conquest's closes anything unknown, except
 * this one and the watch rooms').
 */
export function attachDorpu(
  server: http.Server,
  rooms: DorpuRooms,
): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 16 * 1024,
    perMessageDeflate: { threshold: 1024 },
  });
  wss.on("connection", (ws: WebSocket) => {
    const conn: DorpuConn = {
      send: (msg) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
      },
      close: (code, reason) => ws.close(code, reason),
    };
    const session = rooms.connect(conn);
    let alive = true;
    ws.on("pong", () => (alive = true));
    const pinger = setInterval(() => {
      if (!alive) {
        ws.terminate();
        return;
      }
      alive = false;
      ws.ping();
    }, 25_000);
    pinger.unref?.();
    ws.on("message", (data, isBinary) => {
      if (isBinary) return;
      void session.message(data.toString()).catch((err) => {
        log.warn("dorpu message failed", { err: String(err) });
      });
    });
    ws.on("close", () => {
      clearInterval(pinger);
      session.close();
    });
    ws.on("error", () => ws.terminate());
  });
  server.on(
    "upgrade",
    (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
      const path = (req.url ?? "").split("?")[0];
      if (path !== DORPU_WS_PATH) return;
      wss.handleUpgrade(req, socket, head, (ws) =>
        wss.emit("connection", ws, req),
      );
    },
  );
  rooms.start();
  return wss;
}
