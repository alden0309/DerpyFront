// DTD: Derp Theft Dorpu's API, mounted by DerpyApi at /derpy/api/dorpu.
// The page and the game's engine are public JavaScript; the city's map and
// the story (its missions, its lines) live in src/dorpu/ on the server and
// only ever go out through here, to the accounts that may play
// (DorpuAccess). Everyone else gets Coming Soon.

import express, { NextFunction, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";
import { Account, accountForToken } from "./DerpyAuth";
import { db } from "./DerpyDb";
import { canPlayDorpu } from "./DorpuAccess";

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
// Bongo River Golf's course: gated like the map.
const golfFile = cachedFile(path.join(DORPU_DIR, "world", "bongo.json"));

const GolfScore = z.object({
  // eighteen holes, one stroke each at best, seven at worst (picked up)
  strokes: z.number().int().min(18).max(126),
  holes: z.literal(18),
  mode: z.enum(["solo", "coop", "versus"]),
});

// The best-score board: a table made the first time it's used (additive,
// safe on a live database), the best round per account.
let golfTable: Promise<void> | null = null;
function golfReady(): Promise<void> {
  golfTable ??= (async () => {
    const client = await (await db()).connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock($1)", [7_317_211]);
      await client.query(
        `CREATE TABLE IF NOT EXISTS derpy_dorpu_golf (
           account_id BIGINT PRIMARY KEY REFERENCES derpy_accounts(id) ON DELETE CASCADE,
           strokes INTEGER NOT NULL,
           mode TEXT NOT NULL,
           rounds INTEGER NOT NULL DEFAULT 1,
           updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`,
      );
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      golfTable = null;
      throw e;
    } finally {
      client.release();
    }
  })();
  return golfTable;
}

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
    const g = JSON.parse(
      fs.readFileSync(path.join(STORY_DIR, "givers.json"), "utf8"),
    ) as { givers?: unknown[] };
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
    "/golf",
    player(async (_req, res) => {
      const buf = golfFile();
      if (!buf) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.setHeader("Cache-Control", "private, no-cache");
      res.type("application/json");
      res.send(buf);
    }),
  );

  // The best rounds, lowest first (the ten best, and yours).
  router.get(
    "/golf/board",
    player(async (req, res) => {
      await golfReady();
      const pool = await db();
      const top = await pool.query(
        `SELECT a.username, g.strokes, g.mode, g.updated_at FROM derpy_dorpu_golf g
         JOIN derpy_accounts a ON a.id = g.account_id ORDER BY g.strokes, g.updated_at LIMIT 10`,
      );
      const mine = await pool.query(
        "SELECT strokes FROM derpy_dorpu_golf WHERE account_id = $1",
        [req.dorpu!.id],
      );
      res.json({
        board: top.rows.map((r) => ({
          name: String(r.username),
          strokes: Number(r.strokes),
          mode: String(r.mode),
          at: new Date(r.updated_at).toISOString(),
        })),
        best: mine.rows[0] ? Number(mine.rows[0].strokes) : null,
      });
    }),
  );

  router.post(
    "/golf/score",
    express.json({ limit: "2kb" }),
    player(async (req, res) => {
      const parsed = GolfScore.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: "invalid_score" });
        return;
      }
      await golfReady();
      const r = await (
        await db()
      ).query(
        `INSERT INTO derpy_dorpu_golf (account_id, strokes, mode) VALUES ($1, $2, $3)
         ON CONFLICT (account_id) DO UPDATE SET
           rounds = derpy_dorpu_golf.rounds + 1,
           mode = CASE WHEN EXCLUDED.strokes < derpy_dorpu_golf.strokes THEN EXCLUDED.mode ELSE derpy_dorpu_golf.mode END,
           updated_at = CASE WHEN EXCLUDED.strokes < derpy_dorpu_golf.strokes THEN now() ELSE derpy_dorpu_golf.updated_at END,
           strokes = LEAST(derpy_dorpu_golf.strokes, EXCLUDED.strokes)
         RETURNING strokes`,
        [req.dorpu!.id, parsed.data.strokes, parsed.data.mode],
      );
      res.json({ best: Number(r.rows[0].strokes) });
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
