// DTD: what Derp Theft Dorpu's clients and the server say over the socket
// at DORPU_WS_PATH (JSON). Each client owns its own character or car (and
// the police chasing it, and the cars it left parked) and sends them about
// 15 times a second; the server keeps the rooms, checks the little that
// needs checking (who may play, whether a hit was possible), and sends each
// client everyone else's, 15 times a second.

import { z } from "zod";

export const DORPU_WS_PATH = "/dorpu/ws";
/** People in a room: aim for 8, room for 16. */
export const ROOM_MAX = 16;
export const SEND_HZ = 15;
/** A room code: five letters, no lookalikes. */
export const ROOM_CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;

/** On foot, driving, riding with someone, down. */
export enum Mode {
  Foot = 0,
  Drive = 1,
  Ride = 2,
  Down = 3,
}

export enum Anim {
  Idle = 0,
  Walk = 1,
  Run = 2,
  Jump = 3,
  Swim = 4,
  Aim = 5,
  Swing = 6,
  Sit = 7,
}

/** Bits in NetState.flags. */
export const FLAG = {
  siren: 1,
  horn: 2,
  lights: 4,
  firing: 8,
  brake: 16,
  /** downed and bleeding: a friend can pick them up */
  bleeding: 32,
} as const;

/** One player as everyone else sees them. */
export interface NetState {
  x: number;
  y: number;
  z: number;
  /** Which way they (or their car) face. */
  h: number;
  vx: number;
  vy: number;
  mode: Mode;
  /** Car model when driving or riding, else -1. */
  car: number;
  color: number;
  anim: Anim;
  hp: number;
  weapon: number;
  stars: number;
  /** Who they ride with (their pid), else 0. */
  ride: number;
  /** Where they aim (radians). */
  aim: number;
  flags: number;
  /** Their look (a seed for clothes and colours). */
  look: number;
  /** Their car's steering (for its front wheels). */
  steer: number;
}

const FIELDS: (keyof NetState)[] = [
  "x",
  "y",
  "z",
  "h",
  "vx",
  "vy",
  "mode",
  "car",
  "color",
  "anim",
  "hp",
  "weapon",
  "stars",
  "ride",
  "aim",
  "flags",
  "look",
  "steer",
];

const r2 = (v: number) => Math.round(v * 100) / 100;

export function encodeState(s: NetState): number[] {
  return FIELDS.map((f) => r2(s[f] as number));
}

const LIMIT = 20_000;
export function decodeState(a: readonly number[]): NetState | null {
  if (a.length !== FIELDS.length) return null;
  for (const v of a)
    if (!Number.isFinite(v) || Math.abs(v) > LIMIT * 1000) return null;
  const s = {} as Record<string, number>;
  FIELDS.forEach((f, i) => (s[f] = a[i]));
  const st = s as unknown as NetState;
  if (Math.abs(st.x) > LIMIT || Math.abs(st.y) > LIMIT || Math.abs(st.z) > 500)
    return null;
  return st;
}

/** Things a client owns besides itself: police after it, a car it parked. */
export enum EntKind {
  CopFoot = 0,
  CopCar = 1,
  Goon = 2,
  Parked = 3,
  /** a car a quest needs (the one who's running the quest owns it) */
  QuestCar = 4,
  /** a mini golf ball (anim: the hole it's on) */
  GolfBall = 5,
}

/** [local id, kind, x, y, z, heading, anim, hp, model, color] */
export type NetEnt = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];
export const ENT_LEN = 10;
export const MAX_ENTS = 24;

export function encodeEnt(e: NetEnt): number[] {
  return e.map(r2);
}

// ------------------------------------------------------------ client -> server

const Num = z.number().finite();
const Ent = z.array(Num).length(ENT_LEN);

/** Shared happenings, relayed to the room as they are. */
export const EventSchema = z.discriminatedUnion("k", [
  // an NPC walker down (shot, hit), or a traffic car wrecked or left
  // stopped, until clock time `until` (s)
  // `up`: knocked out (gets up after), else down for good
  z.object({
    k: z.literal("npcDown"),
    who: z.enum(["car", "ped"]),
    id: z.number().int().min(0).max(5000),
    until: Num,
    up: z.boolean(),
    hx: Num.optional(),
    hy: Num.optional(),
  }),
  // an NPC car driven off in
  z.object({ k: z.literal("npcTake"), id: z.number().int().min(0).max(5000) }),
  // shots, for the sound and the tracers
  z.object({
    k: z.literal("shot"),
    w: z.number().int().min(0).max(20),
    x: Num,
    y: Num,
    z: Num,
    tx: Num,
    ty: Num,
    tz: Num,
  }),
  // asking to ride in someone's car (to the driver)
  z.object({ k: z.literal("ride"), to: z.number().int().positive() }),
  // picking a downed friend up (to them)
  z.object({ k: z.literal("revive"), to: z.number().int().positive() }),
  // taking a car someone parked (to its owner, who lets it go)
  z.object({
    k: z.literal("takeParked"),
    owner: z.number().int().positive(),
    id: z.number().int().min(0),
  }),
  // quests, from whoever's running one, to their friends: the objective,
  // a line of dialogue, a vote on a choice, the end
  z.object({
    k: z.literal("qobj"),
    id: z.string().max(40),
    text: z.string().max(200),
    x: Num.optional(),
    y: Num.optional(),
    r: Num.optional(),
    t: Num.optional(),
  }),
  z.object({
    k: z.literal("qsay"),
    who: z.string().max(60),
    say: z.string().max(400),
    choices: z.array(z.string().max(120)).max(4),
  }),
  z.object({ k: z.literal("qvote"), i: z.number().int().min(0).max(3) }),
  z.object({
    k: z.literal("qdone"),
    title: z.string().max(80),
    ok: z.boolean(),
    text: z.string().max(240),
  }),
  // Bongo River Golf: a round started (an invite to anyone near), joining
  // one, a hole's score, leaving
  z.object({
    k: z.literal("golf"),
    op: z.enum(["start", "join", "score", "quit"]),
    mode: z.enum(["solo", "coop", "versus"]).optional(),
    to: z.number().int().positive().optional(),
    hole: z.number().int().min(0).max(17).optional(),
    strokes: z.number().int().min(1).max(7).optional(),
  }),
  // a horn, a wave
  z.object({ k: z.literal("emote"), e: z.enum(["horn", "wave", "laugh"]) }),
]);
export type DorpuEvent = z.infer<typeof EventSchema>;

export const ClientMsgSchema = z.discriminatedUnion("t", [
  z.object({
    t: z.literal("hello"),
    token: z.string().max(200),
    /** make a new room, join one by code, or the first open one */
    join: z.union([
      z.literal("new"),
      z.literal("any"),
      z.string().regex(ROOM_CODE_RE),
    ]),
    solo: z.boolean().optional(),
  }),
  z.object({
    t: z.literal("st"),
    s: z.array(Num).max(40),
    e: z.array(Ent).max(MAX_ENTS).optional(),
  }),
  z.object({ t: z.literal("ev"), e: EventSchema }),
  z.object({
    t: z.literal("hit"),
    /** whom: a player's pid, or an entity of theirs */
    to: z.number().int().positive(),
    ent: z.number().int().min(-1).max(100000),
    w: z.number().int().min(0).max(20),
    d: Num,
  }),
  z.object({ t: z.literal("ping"), c: Num }),
  z.object({ t: z.literal("chat"), m: z.string().trim().min(1).max(200) }),
  z.object({ t: z.literal("rooms") }),
]);
export type ClientMsg = z.infer<typeof ClientMsgSchema>;

// ------------------------------------------------------------ server -> client

export interface RoomMember {
  pid: number;
  name: string;
}

export interface RoomInfo {
  code: string;
  seed: number;
  /** The room's clock (ms) when this was sent. */
  clock: number;
  host: number;
  members: RoomMember[];
  solo: boolean;
}

export type ServerMsg =
  | { t: "welcome"; pid: number; room: RoomInfo }
  | { t: "rooms"; list: { code: string; host: string; n: number }[] }
  | { t: "join"; m: RoomMember }
  | { t: "leave"; pid: number }
  | { t: "host"; pid: number }
  /** everyone else, now: [pid, ...state], and their entities [pid, ...ent] */
  | { t: "snap"; c: number; p: number[][]; e: number[][] }
  | { t: "ev"; from: number; e: DorpuEvent }
  | { t: "hit"; from: number; ent: number; w: number; d: number }
  | { t: "pong"; c: number; s: number }
  | { t: "chat"; from: number; m: string }
  | { t: "err"; code: DorpuError };

export type DorpuError =
  | "signed_out"
  | "coming_soon"
  | "no_such_room"
  | "room_full"
  | "bad_message"
  | "too_fast"
  | "too_many_rooms"
  | "elsewhere";
