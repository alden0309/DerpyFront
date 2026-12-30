// DTD: the traffic signals. Which junctions have them (ground-level ones
// where three or more streets meet, at least one an avenue), and when each
// approach is green: one shared cycle on the room's clock, so the lamps a
// client draws and the traffic every client runs agree. Each road's lights
// run half a cycle from the cross road's, with an all-red moment between.
// Pure logic (the lamps are drawn in client/game/Props.ts).

import type { Edge, World } from "./World";

/** Seconds for a whole cycle: green, amber, red. */
export const SIGNAL_CYCLE = 34;
/** Through the cycle (0..1): green until this, then amber... */
export const GREEN_END = 0.43;
/** ...until this, then red to the end. */
export const AMBER_END = 0.5;

export type Light = "green" | "amber" | "red";

/** Where an approach's light is in its cycle (0..1) at clock time t (s). */
export function cycleAt(t: number, phase: number): number {
  const x = t / SIGNAL_CYCLE + phase;
  return x - Math.floor(x);
}

export function lightAt(t: number, phase: number): Light {
  const c = cycleAt(t, phase);
  return c < GREEN_END ? "green" : c < AMBER_END ? "amber" : "red";
}

/** When a car reaching the stop line at time t may go on: t on green, else the next green. */
export function goTime(t: number, phase: number): number {
  const c = cycleAt(t, phase);
  return c < GREEN_END ? t : t + (1 - c) * SIGNAL_CYCLE;
}

/** How big a junction's middle is: its widest road's half-width. */
export function junctionRadius(world: World, node: number): number {
  const N = world.nodes[node];
  if (N.edges.length < 2) return 0;
  let r = 0;
  for (const id of N.edges) r = Math.max(r, world.edges[id].half);
  return r;
}

const street = (e: Edge) => !e.raised && (e.kind === "art" || e.kind === "st");

/**
 * The signalled junctions: node -> the edges whose arriving traffic its
 * lights control. Built once per world.
 */
export function signalNodes(world: World): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>();
  for (let n = 0; n < world.nodes.length; n++) {
    const N = world.nodes[n];
    if (N.h > 0.5 || N.edges.length < 3) continue;
    const r = junctionRadius(world, n);
    const approaches = N.edges
      .map((id) => world.edges[id])
      .filter((e) => street(e) && e.len > r + 12);
    if (approaches.length < 3) continue;
    if (!approaches.some((e) => e.kind === "art")) continue;
    out.set(n, new Set(approaches.map((e) => e.id)));
  }
  return out;
}

/** Junctions where three or more side streets meet with no avenue: stop signs. */
export function stopNodes(world: World): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>();
  for (let n = 0; n < world.nodes.length; n++) {
    const N = world.nodes[n];
    if (N.h > 0.5 || N.edges.length < 3) continue;
    const r = junctionRadius(world, n);
    const approaches = N.edges
      .map((id) => world.edges[id])
      .filter((e) => street(e) && e.len > r + 12);
    if (approaches.length < 3) continue;
    if (approaches.some((e) => e.kind === "art")) continue;
    out.set(n, new Set(approaches.map((e) => e.id)));
  }
  return out;
}

/**
 * An approach's place in the cycle: roads running roughly east-west go at
 * 0, the others half a cycle later.
 */
export function approachPhase(world: World, e: Edge, node: number): number {
  const p = world.pointOn(e, e.b === node ? Math.max(0, e.len - 1) : 1, 0);
  return Math.abs(Math.cos(p.heading)) > Math.SQRT1_2 ? 0 : 0.5;
}

/** How far before the junction's middle the arriving traffic stops (m along the road). */
export function stopBack(world: World, node: number): number {
  // the crosswalk starts 0.8 m out of the junction and is 3 m deep; the stop
  // line is 1.2 m past it; the car's middle is half a car further back
  return junctionRadius(world, node) + 0.8 + 3 + 1.2 + 2.6;
}
