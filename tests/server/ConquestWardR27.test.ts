// CQFAM (r27): skipping a child heir's years on the server: alone, the skip
// starts at once and runs to coming of age; at a shared table the ward has
// no say in skipping ahead, and the others needn't wait for them.

import http from "http";
import { AddressInfo } from "net";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  test,
  vi,
} from "vitest";
import { WebSocket } from "ws";
import {
  birth,
  kill,
  makeCharacter,
  marry,
} from "../../src/conquest/engine/Characters";
import type { ConquestGame } from "../../src/conquest/engine/Game";
import { lifeOfSeat, meOf } from "../../src/conquest/engine/LifeQueries";
import { FRAME_COLORS } from "../../src/conquest/engine/LifeRules";
import { AMERICAS } from "../../src/conquest/engine/Map";
import { ageOf } from "../../src/conquest/engine/Queries";
import type { ServerMessage } from "../../src/conquest/Protocol";

vi.mock("../../src/server/Logger", () => ({
  logger: {
    child: () => ({ error: vi.fn(), info: vi.fn(), warn: vi.fn() }),
  },
}));

const { attachConquest, ConquestRooms } =
  await import("../../src/server/conquest/ConquestRooms");

type Msg = ServerMessage;

class Client {
  readonly messages: Msg[] = [];
  private waiters: { test: (m: Msg) => boolean; resolve: (m: Msg) => void }[] =
    [];
  readonly ws: WebSocket;
  readonly open: Promise<void>;

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.open = new Promise((r) => this.ws.on("open", () => r()));
    this.ws.on("message", (data) => {
      const m = JSON.parse(String(data)) as Msg;
      this.messages.push(m);
      this.waiters = this.waiters.filter((w) => {
        if (!w.test(m)) return true;
        w.resolve(m);
        return false;
      });
    });
  }

  send(m: unknown) {
    this.ws.send(JSON.stringify(m));
  }

  next<T extends Msg["t"]>(
    t: T,
    test: (m: Extract<Msg, { t: T }>) => boolean = () => true,
  ) {
    return new Promise<Extract<Msg, { t: T }>>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`timed out waiting for ${t}`)),
        4000,
      );
      this.waiters.push({
        test: (m) => m.t === t && test(m as Extract<Msg, { t: T }>),
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m as Extract<Msg, { t: T }>);
        },
      });
    });
  }

  close() {
    this.ws.close();
  }
}

let clock = 1_800_000_000_000;
const plan = {
  origin: "england",
  home: AMERICAS.provinces.findIndex((p) => p.name === "Jamestown"),
  first: "Alden",
  family: "Drackley",
  female: false,
  age: 30,
  religion: "anglican",
  face: 1,
  sigil: {
    field: "gules",
    division: "fess",
    tincture: "or",
    charge: "lion",
    chargeTincture: "or",
  },
  frame: FRAME_COLORS[1],
  motto: "Onward",
  background: "farmer",
  stats: { dip: 6, mar: 6, ste: 6, int: 5, lea: 5 },
  skills: { farming: 2 },
  traits: [],
};

function startServer() {
  const rooms = new ConquestRooms(() => clock);
  const server = http.createServer();
  attachConquest(server, rooms);
  return new Promise<{
    rooms: InstanceType<typeof ConquestRooms>;
    server: http.Server;
    url: string;
  }>((resolve) =>
    server.listen(0, "127.0.0.1", () =>
      resolve({
        rooms,
        server,
        url: `ws://127.0.0.1:${(server.address() as AddressInfo).port}/conquest/ws`,
      }),
    ),
  );
}

/** The server's own beat (a tenth of a second), `n` times. */
function beats(rooms: InstanceType<typeof ConquestRooms>, n: number) {
  for (let i = 0; i < n; i++) {
    clock += 100;
    rooms.step();
  }
}

/** The seat's character dies, leaving a wife and a child of `age`. */
function leaveChild(game: ConquestGame, seat: string, age: number) {
  const life = lifeOfSeat(game.state, seat)!;
  const me = meOf(game.state, life)!;
  const wife = makeCharacter(game.state, game.rng, {
    nation: me.nation,
    culture: "english",
    religion: "anglican",
    female: true,
    age: 32,
  });
  wife.home = me.home;
  marry(game.state, me, wife);
  const kid = birth(game.state, game.rng, me, wife, age);
  kid.home = me.home;
  kill(game, me, "a fever");
  expect(life.c).toBe(kid.id);
  return { life, kid };
}

describe("Derpy Conquest server: a child heir's years", () => {
  let env: Awaited<ReturnType<typeof startServer>>;
  const clients: Client[] = [];
  const client = async (name: string) => {
    const c = new Client(env.url);
    clients.push(c);
    await c.open;
    c.send({ t: "hello", name });
    await c.next("welcome");
    return c;
  };

  beforeAll(async () => {
    env = await startServer();
  });
  afterEach(() => {
    for (const c of clients.splice(0)) c.close();
  });
  afterAll(async () => {
    await new Promise((r) => env.server.close(r));
  });

  test("alone: skipping to coming of age starts at once and stops at sixteen", async () => {
    const a = await client("Alden");
    a.send({
      t: "create",
      solo: true,
      open: false,
      settings: { difficulty: "normal" },
    });
    await a.next("lobby");
    a.send({ t: "plan", plan });
    await a.next("lobby", (m) => m.seats.some((x) => x.made));
    const gm = a.next("game");
    a.send({ t: "start" });
    const g = await gm;
    const room = env.rooms.rooms.get(g.code)!;
    const game = room.game!;
    game.aiEnabled = false;
    const { life, kid } = leaveChild(game, g.you, 15);
    const on = a.next("skip", (m) => m.on);
    a.send({ t: "cmd", id: 1, c: { k: "ward", act: "start", to: 16 } });
    expect((await a.next("ack")).err).toBeNull();
    await on;
    expect(room.skip.on).toBe(true);
    // Quicker than a skip ahead, and past a year if need be; it stops by itself.
    const off = a.next("skip", (m) => !m.on && !!m.why);
    for (let i = 0; i < 400 && room.skip.on; i++) beats(env.rooms, 10);
    const stopped = await off;
    expect(stopped.why).toMatch(/You are 16/);
    expect(ageOf(game.state, kid)).toBe(16);
    expect(life.ward).toBeNull();
    expect(life.wardReport?.age).toBe(16);
    // Back to the clock as it was (a solo game starts paused).
    expect(room.paused).toBe(true);
  }, 60_000);

  test("taking charge again ends the skip", async () => {
    const a = await client("Alden");
    a.send({
      t: "create",
      solo: true,
      open: false,
      settings: { difficulty: "normal" },
    });
    await a.next("lobby");
    a.send({ t: "plan", plan });
    await a.next("lobby", (m) => m.seats.some((x) => x.made));
    const gm = a.next("game");
    a.send({ t: "start" });
    const g = await gm;
    const room = env.rooms.rooms.get(g.code)!;
    room.game!.aiEnabled = false;
    const { life } = leaveChild(room.game!, g.you, 9);
    const on = a.next("skip", (m) => m.on);
    a.send({ t: "cmd", id: 1, c: { k: "ward", act: "start", to: 16 } });
    await on;
    beats(env.rooms, 30);
    const off = a.next("skip", (m) => !m.on);
    a.send({ t: "cmd", id: 2, c: { k: "ward", act: "stop" } });
    expect((await off).why).toMatch(/taken charge/);
    expect(life.ward).toBeNull();
    expect(life.wardReport?.early).toBe(true);
  }, 60_000);

  test("at a shared table: the ward has no say in skipping, and the others needn't wait", async () => {
    const host = await client("Alden");
    const lobby = host.next("lobby");
    host.send({
      t: "create",
      solo: false,
      open: true,
      settings: { difficulty: "normal" },
    });
    const l = await lobby;
    const friend = await client("Michael");
    const joined = host.next("lobby", (m) => m.seats.length === 2);
    friend.send({ t: "join", code: l.code });
    await joined;
    host.send({ t: "plan", plan });
    friend.send({ t: "plan", plan: { ...plan, first: "Michael" } });
    await host.next("lobby", (m) => m.seats.every((s) => s.made));
    friend.send({ t: "ready", ready: true });
    await host.next("lobby", (m) => m.seats.some((s) => s.ready));
    const games = [host.next("game"), friend.next("game")];
    host.send({ t: "start" });
    const [hg] = await Promise.all(games);
    const room = env.rooms.rooms.get(l.code)!;
    const game = room.game!;
    game.aiEnabled = false;
    const { life } = leaveChild(game, hg.you, 9);
    // In the guardian's care: a say for skipping, but the friend hasn't asked.
    const asked = host.next("skip", (m) => m.asked.includes(hg.you));
    host.send({ t: "cmd", id: 1, c: { k: "ward", act: "start", to: 16 } });
    expect((await host.next("ack")).err).toBeNull();
    await asked;
    expect(room.skip.on).toBe(false);
    expect(life.ward).toBeTruthy();
    // The friend asks: only their say counts, so it starts.
    const on = host.next("skip", (m) => m.on);
    friend.send({ t: "skip", on: true });
    await on;
    expect(room.skip.on).toBe(true);
    // The ward's letters don't stop it: the guardian answers them.
    const day = game.state.day;
    beats(env.rooms, 20);
    expect(game.state.day).toBeGreaterThan(day);
    expect(life.events).toHaveLength(0);
  }, 60_000);
});
