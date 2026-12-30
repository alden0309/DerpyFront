// DTD: what a player keeps between sessions: their money and the quests
// they've finished. The server keeps it, by account; the browser keeps a
// copy as a cache. Each change bumps a revision: the higher one wins, and a
// finished quest is never lost whichever copy wins.

import { z } from "zod";

export const START_MONEY = 500;
export const MAX_MONEY = 99_999_999;

export interface SaveData {
  money: number;
  /** The quests finished, by mission id. */
  done: string[];
  /** Bumped on every change. */
  rev: number;
}

export const SaveSchema = z.object({
  money: z.number().int().min(0).max(MAX_MONEY),
  done: z.array(z.string().regex(/^[a-z0-9_]{1,40}$/)).max(300),
  rev: z.number().int().min(0).max(1e12),
});

export function freshSave(): SaveData {
  return { money: START_MONEY, done: [], rev: 0 };
}

function union(a: string[], b: string[]): string[] {
  return [...new Set([...a, ...b])].sort();
}

function sameSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

/**
 * Loading: the browser's copy and the server's. The newer one's money; the
 * quests done in either; and whether the server needs to hear the result.
 */
export function mergeSaves(
  local: SaveData | null,
  server: SaveData | null,
): { save: SaveData; push: boolean } {
  if (!server && !local) return { save: freshSave(), push: true };
  if (!server)
    return {
      save: { ...local!, done: union(local!.done, []), rev: local!.rev + 1 },
      push: true,
    };
  if (!local)
    return { save: { ...server, done: union(server.done, []) }, push: false };
  const newer = local.rev > server.rev ? local : server;
  const done = union(local.done, server.done);
  const push = newer === local || !sameSet(done, server.done);
  return {
    save: {
      money: newer.money,
      done,
      rev: push ? Math.max(local.rev, server.rev) + 1 : server.rev,
    },
    push,
  };
}

/**
 * The server, given a save: it takes it if it's newer than what it has
 * (keeping every quest either one finished); an older one is refused, and
 * the client gets the server's back.
 */
export function acceptSave(
  stored: SaveData | null,
  incoming: SaveData,
): { save: SaveData; ok: boolean } {
  if (!stored)
    return { save: { ...incoming, done: union(incoming.done, []) }, ok: true };
  if (incoming.rev <= stored.rev) return { save: stored, ok: false };
  return {
    save: {
      money: incoming.money,
      done: union(stored.done, incoming.done),
      rev: incoming.rev,
    },
    ok: true,
  };
}
