// DTD: Derp Theft Dorpu's API, mounted by DerpyApi at /derpy/api/dorpu.
// The page and the game's engine are public JavaScript; the city's map and
// the story (its missions, its lines) live in src/dorpu/ on the server and
// only ever go out through here, to the accounts that may play
// (DorpuAccess). Everyone else gets Coming Soon.

import express, { NextFunction, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { canPlayDorpu } from "./DorpuAccess";
import { Account, accountForToken } from "./DerpyAuth";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const DORPU_DIR = path.resolve(HERE, "../../dorpu");
const WORLD_FILE = path.join(DORPU_DIR, "world", "orlando.json");
const STORY_DIR = path.join(DORPU_DIR, "story");

type Authed = Request & { dorpu?: Account };
type Handler = (req: Authed, res: Response) => Promise<unknown>;

export interface DorpuRouterDeps {
  handle: (
    fn: Handler,
  ) => (req: Request, res: Response, next: NextFunction) => void;
}

function bearer(req: Request): string {
  const h = req.headers.authorization ?? "";
  return h.startsWith("Bearer ") ? h.slice("Bearer ".length).trim() : "";
}

/** A file read once and again whenever it changes. */
function cachedFile(file: string): () => Buffer | null {
  let hit: { mtimeMs: number; buf: Buffer } | null = null;
  return () => {
    try {
      const mtimeMs = fs.statSync(file).mtimeMs;
      if (!hit || hit.mtimeMs !== mtimeMs) {
        hit = { mtimeMs, buf: fs.readFileSync(file) };
      }
      return hit.buf;
    } catch {
      return null;
    }
  };
}

const worldFile = cachedFile(WORLD_FILE);

/** The missions written so far (story/missions/*.json), by id. */
export function loadMissions(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const dir = path.join(STORY_DIR, "missions");
  let files: string[] = [];
  try {
    files = fs.readdirSync(dir).filter((f) => /^[a-z0-9_]+\.json$/.test(f));
  } catch {
    return out;
  }
  for (const f of files.sort()) {
    try {
      out[f.slice(0, -5)] = JSON.parse(
        fs.readFileSync(path.join(dir, f), "utf8"),
      );
    } catch {
      // a mission mid-edit: left out until it parses
    }
  }
  return out;
}

/** Who hands out quests, and where they stand (story/givers.json). */
export function loadGivers(): unknown[] {
  try {
    const g = JSON.parse(fs.readFileSync(path.join(STORY_DIR, "givers.json"), "utf8")) as { givers?: unknown[] };
    return Array.isArray(g.givers) ? g.givers : [];
  } catch {
    return [];
  }
}

export function dorpuRouter({ handle }: DorpuRouterDeps): express.Router {
  const router = express.Router();

  const player = (fn: Handler) =>
    handle(async (req, res) => {
      const found = await accountForToken(bearer(req));
      if (found === null) {
        res.status(401).json({ error: "signed_out" });
        return;
      }
      if (!(await canPlayDorpu(found.account))) {
        res.status(403).json({ error: "coming_soon" });
        return;
      }
      req.dorpu = found.account;
      await fn(req, res);
    });

  // Anyone may ask: the page picks the game or Coming Soon by it.
  router.get(
    "/access",
    handle(async (req, res) => {
      const token = bearer(req);
      const found = token ? await accountForToken(token) : null;
      res.json({
        signedIn: found !== null,
        play: await canPlayDorpu(found?.account ?? null),
      });
    }),
  );

  router.get(
    "/world",
    player(async (_req, res) => {
      const buf = worldFile();
      if (!buf) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      // Private: the player's own browser may keep it, never a CDN.
      res.setHeader("Cache-Control", "private, no-cache");
      res.type("application/json");
      res.send(buf);
    }),
  );

  router.get(
    "/missions",
    player(async (_req, res) => {
      res.setHeader("Cache-Control", "private, no-cache");
      res.json({ missions: loadMissions(), givers: loadGivers() });
    }),
  );

  return router;
}
