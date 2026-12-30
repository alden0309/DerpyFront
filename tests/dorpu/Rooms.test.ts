// DTD: Derp Theft Dorpu's rooms and what's said over their socket.

import { describe, expect, it } from "vitest";
import {
  ClientMsgSchema,
  decodeState,
  encodeState,
  Mode,
  ROOM_MAX,
  type NetState,
  type ServerMsg,
} from "../../src/dorpu/engine/Protocol";
import {
  DORPU_LIMITS,
  DorpuRooms,
  type DorpuAuth,
} from "../../src/server/dorpu/DorpuRooms";

const STATE: NetState = {
  x: 10,
  y: 20,
  z: 0,
  h: 1.5,
  vx: 3,
  vy: 0,
  mode: Mode.Foot,
  car: -1,
  color: 0,
  anim: 1,
  hp: 100,
  weapon: 2,
  stars: 0,
  ride: 0,
  aim: 0,
  flags: 0,
  look: 1234,
  steer: 0,
};

class FakeConn {
  sent: ServerMsg[] = [];
  closed: { code: number; reason: string } | null = null;
  send(m: ServerMsg) {
    this.sent.push(m);
  }
  close(code: number, reason: string) {
    this.closed = { code, reason };
  }
  last<T extends ServerMsg["t"]>(
    t: T,
  ): Extract<ServerMsg, { t: T }> | undefined {
    return [...this.sent].reverse().find((m) => m.t === t) as
      | Extract<ServerMsg, { t: T }>
      | undefined;
  }
}

function setup() {
  let now = 1_000_000;
  const accounts: Record<string, { id: number; name: string } | "coming_soon"> =
    {
      owner: { id: 1, name: "Alden" },
      owner2: { id: 1, name: "Alden" },
      visitor: "coming_soon",
    };
  const auth: DorpuAuth = async (t) => accounts[t] ?? null;
  let r = 0;
  const rooms = new DorpuRooms(auth, {
    now: () => now,
    rand: (n) => (r++ * 7) % n,
  });
  const join = async (token: string, join: string, solo = false) => {
    const c = new FakeConn();
    const s = rooms.connect(c);
    await s.message(JSON.stringify({ t: "hello", token, join, solo }));
    return { c, s };
  };
  return { rooms, join, tick: (ms: number) => (now += ms) };
}

describe("Protocol", () => {
  it("a state survives the wire", () => {
    const back = decodeState(encodeState(STATE))!;
    expect(back.x).toBe(10);
    expect(back.h).toBe(1.5);
    expect(back.look).toBe(1234);
  });

  it("nonsense is refused", () => {
    const bad = encodeState(STATE);
    bad[0] = Number.NaN;
    expect(decodeState(bad)).toBeNull();
    const far = encodeState({ ...STATE, x: 1e9 });
    expect(decodeState(far)).toBeNull();
    expect(decodeState([1, 2, 3])).toBeNull();
    expect(
      ClientMsgSchema.safeParse({ t: "hello", token: "x", join: "lower" })
        .success,
    ).toBe(false);
    expect(ClientMsgSchema.safeParse({ t: "chat", m: "" }).success).toBe(false);
    expect(
      ClientMsgSchema.safeParse({
        t: "ev",
        e: { k: "npcDown", who: "ped", id: 3, until: 10, up: true },
      }).success,
    ).toBe(true);
  });

  it("mini golf news: a round, a join, a hole's score, within reason", () => {
    const ev = (e: unknown) =>
      ClientMsgSchema.safeParse({ t: "ev", e }).success;
    expect(ev({ k: "golf", op: "start", mode: "versus" })).toBe(true);
    expect(ev({ k: "golf", op: "join", mode: "coop", to: 4 })).toBe(true);
    expect(ev({ k: "golf", op: "score", hole: 17, strokes: 3 })).toBe(true);
    expect(ev({ k: "golf", op: "quit" })).toBe(true);
    // eighteen holes, seven strokes at most, real modes only
    expect(ev({ k: "golf", op: "score", hole: 18, strokes: 3 })).toBe(false);
    expect(ev({ k: "golf", op: "score", hole: 2, strokes: 0 })).toBe(false);
    expect(ev({ k: "golf", op: "score", hole: 2, strokes: 8 })).toBe(false);
    expect(ev({ k: "golf", op: "start", mode: "skins" })).toBe(false);
    expect(ev({ k: "golf", op: "cheat" })).toBe(false);
  });
});

describe("Rooms", () => {
  it("only those who may play get in", async () => {
    const { join } = setup();
    const a = await join("nobody", "new");
    expect(a.c.last("err")?.code).toBe("signed_out");
    expect(a.c.closed).not.toBeNull();
    const b = await join("visitor", "new");
    expect(b.c.last("err")?.code).toBe("coming_soon");
    const c = await join("owner", "new");
    expect(c.c.last("welcome")?.pid).toBeGreaterThan(0);
  });

  it("friends join by code and see each other, not themselves", async () => {
    const { join, rooms } = setup();
    const a = await join("owner", "new");
    const code = a.c.last("welcome")!.room.code;
    const b = await join("owner2", code);
    const welcome = b.c.last("welcome")!;
    expect(welcome.room.code).toBe(code);
    expect(welcome.room.members.length).toBe(2);
    expect(a.c.last("join")?.m.pid).toBe(welcome.pid);
    await a.s.message(JSON.stringify({ t: "st", s: encodeState(STATE) }));
    rooms.tick();
    const snapB = b.c.last("snap")!;
    expect(snapB.p.length).toBe(1);
    expect(snapB.p[0][0]).toBe(a.c.last("welcome")!.pid);
    const snapA = a.c.last("snap")!;
    expect(snapA.p.length).toBe(0);
  });

  it("a room holds sixteen", async () => {
    const { join } = setup();
    const a = await join("owner", "new");
    const code = a.c.last("welcome")!.room.code;
    for (let i = 1; i < ROOM_MAX; i++)
      expect((await join("owner", code)).c.last("welcome")).toBeDefined();
    const late = await join("owner", code);
    expect(late.c.last("err")?.code).toBe("room_full");
  });

  it("a solo game can't be joined", async () => {
    const { join } = setup();
    const a = await join("owner", "new", true);
    const code = a.c.last("welcome")!.room.code;
    expect((await join("owner", code)).c.last("err")?.code).toBe(
      "no_such_room",
    );
    expect((await join("owner", "any")).c.last("welcome")!.room.code).not.toBe(
      code,
    );
  });

  it("checks that a hit was possible", async () => {
    const { join } = setup();
    const a = await join("owner", "new");
    const code = a.c.last("welcome")!.room.code;
    const b = await join("owner2", code);
    const pidB = b.c.last("welcome")!.pid;
    await a.s.message(JSON.stringify({ t: "st", s: encodeState(STATE) }));
    await b.s.message(
      JSON.stringify({ t: "st", s: encodeState({ ...STATE, x: 40 }) }),
    );
    // a pistol at 30 m: fine
    await a.s.message(
      JSON.stringify({ t: "hit", to: pidB, ent: -1, w: 2, d: 22 }),
    );
    expect(b.c.last("hit")?.d).toBe(22);
    b.c.sent = [];
    // harder than a pistol hits: dropped
    await a.s.message(
      JSON.stringify({ t: "hit", to: pidB, ent: -1, w: 2, d: 90 }),
    );
    expect(b.c.last("hit")).toBeUndefined();
    // fists from 30 m away: dropped
    await a.s.message(
      JSON.stringify({ t: "hit", to: pidB, ent: -1, w: 0, d: 10 }),
    );
    expect(b.c.last("hit")).toBeUndefined();
    // far beyond a pistol's range: dropped
    await b.s.message(
      JSON.stringify({ t: "st", s: encodeState({ ...STATE, x: 400 }) }),
    );
    await a.s.message(
      JSON.stringify({ t: "hit", to: pidB, ent: -1, w: 2, d: 22 }),
    );
    expect(b.c.last("hit")).toBeUndefined();
  });

  it("the host passes on, and an empty room closes after a while", async () => {
    const { join, rooms, tick } = setup();
    const a = await join("owner", "new");
    const code = a.c.last("welcome")!.room.code;
    const b = await join("owner2", code);
    a.s.close();
    expect(b.c.last("host")?.pid).toBe(b.c.last("welcome")!.pid);
    b.s.close();
    rooms.tick();
    expect(rooms.room(code)).toBeDefined(); // a reload's grace
    tick(DORPU_LIMITS.emptyGraceMs + 1000);
    rooms.tick();
    expect(rooms.room(code)).toBeUndefined();
  });

  it("someone sending too fast is cut off", async () => {
    const { join } = setup();
    const a = await join("owner", "new");
    for (let i = 0; i < DORPU_LIMITS.msgBurst + 5; i++)
      await a.s.message(JSON.stringify({ t: "ping", c: i }));
    expect(a.c.closed?.reason).toBe("too_fast");
  });

  it("relays shared events, and sends ride requests only to the driver", async () => {
    const { join } = setup();
    const a = await join("owner", "new");
    const code = a.c.last("welcome")!.room.code;
    const b = await join("owner2", code);
    const c = await join("owner", code);
    await a.s.message(JSON.stringify({ t: "ev", e: { k: "npcTake", id: 4 } }));
    expect(b.c.last("ev")?.e).toEqual({ k: "npcTake", id: 4 });
    expect(c.c.last("ev")?.e).toEqual({ k: "npcTake", id: 4 });
    const pidB = b.c.last("welcome")!.pid;
    await a.s.message(JSON.stringify({ t: "ev", e: { k: "ride", to: pidB } }));
    expect(b.c.last("ev")?.e.k).toBe("ride");
    expect(c.c.last("ev")?.e.k).toBe("npcTake");
  });
});
