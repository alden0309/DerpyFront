import { GameEnv } from "@openfront/shared/configuration/Env";
import cluster from "cluster";
import crypto from "crypto";
import express from "express";
import rateLimit from "express-rate-limit";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import {
  applyCheckinState,
  CHECKIN_INTERVAL_MS,
  checkinBody,
  isRefusal,
  registeredSite,
  sendCheckin,
} from "./ClusterCheckin";
import { attachConquest } from "./conquest/ConquestRooms";
import { attachDorpu, DorpuRooms } from "./dorpu/DorpuRooms"; // DTD
import { dorpuAuth } from "./derpy/DorpuAccess"; // DTD
import { adminPage } from "./derpy/admin/AdminPage"; // ADMIN (r26)
import { setAdminSources } from "./derpy/admin/AdminSources"; // ADMIN (r26)
import { derpyApiRouter } from "./derpy/DerpyApi";
import { setLiveSources } from "./derpy/LiveGames";
import { ensurePassSecret, setFrontLocks } from "./derpy/LobbyLock"; // FRIENDS (r25)
import { presence } from "./derpy/Presence"; // FRIENDS (r25)
import { attachReplayRooms } from "./derpy/ReplayRooms"; // DFX (r26)
import { getDescriptor } from "./DesktopRelease";
import {
  coordinatorUrl,
  LobbyCoordinatorClient,
} from "./LobbyCoordinatorClient";
import { logger } from "./Logger";
import { MapPlaylist } from "./MapPlaylist";
import { fetchMapWeights, MAP_WEIGHTS_POLL_MS } from "./MapWeights";
import { MasterLobbyService } from "./MasterLobbyService";
import { setNoStoreHeaders } from "./NoStoreHeaders";
import { startPolling } from "./PollingLoop";
import { renderAppShell } from "./RenderHtml";
import { ServerEnv } from "./ServerEnv";
import { applyStaticAssetCacheControl } from "./StaticAssetCache";

const playlist = new MapPlaylist();
let lobbyService: MasterLobbyService;

const app = express();
const server = http.createServer(app);

const log = logger.child({ comp: "m" });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Derpy Front's accounts, stats, replays and store. Mounted before the
// global JSON parser so its routes set their own body limits.
app.use("/derpy/api", derpyApiRouter());

app.use(express.json());

// Derp Land's pages: the hub at the root (and its Store, Inventory,
// Leaderboard, account and player pages), Derpy Conquest at /conquest, and
// Mr. Based at /based.
// DerpyFront is the app shell every other path falls back to (below), so
// /derpyfront and its game links (/game/<id>) keep working.
const PAGES: Record<string, string> = {
  "/": "derpland.html",
  "/store": "derpland.html",
  "/inventory": "derpland.html",
  "/leaderboard": "derpland.html",
  "/account": "derpland.html",
  // NEWS (r25): What's New. The same page for everyone; its entries only
  // come from /derpy/api/news.
  "/whats-new": "derpland.html",
  // ADMIN (r26): a one-time password reset link (the owner makes them).
  "/reset-password": "derpland.html",
  "/conquest": "conquest.html",
  "/conquest/": "conquest.html",
  // BASED (r19): Mr. Based. The page is the same for everyone; its story
  // only comes from /derpy/api/based, to the accounts allowed to play.
  "/based": "based.html",
  "/based/": "based.html",
  // DTD: Derp Theft Dorpu. The same page for everyone; its map and story
  // only come from /derpy/api/dorpu, to the accounts allowed to play.
  "/dorpu": "dorpu.html",
  "/dorpu/": "dorpu.html",
};
app.use(async (req, res, next) => {
  const page =
    PAGES[req.path] ??
    (/^\/player\/[A-Za-z0-9_]{1,20}$/.test(req.path) ||
    /^\/chronicle\/[A-Za-z0-9-]{1,60}$/.test(req.path) || // LEGACY (r21)
    /^\/dynasty\/[A-Za-z0-9_]{1,20}\/[A-Za-z0-9-]{1,60}$/.test(req.path) // TREE (r25)
      ? "derpland.html"
      : undefined);
  if (page === undefined) {
    next();
    return;
  }
  try {
    await renderAppShell(res, path.join(__dirname, "../../static", page));
  } catch (error) {
    log.error(`Error rendering ${page}:`, error);
    res.status(500).send("Internal Server Error");
  }
});

// Desktop (Steam) shell release descriptor. See openfront-desktop's
// docs/superpowers/specs/2026-08-20-runtime-asset-updating-design.md.
//
// version.json is polled once a minute by every running desktop client, so it
// is deliberately tiny and separately cacheable; release.json is fetched only
// when that pointer changes. Both must be reachable without a bot challenge --
// see OPE-192.
const staticDir = path.join(__dirname, "../../static");
const descriptorOpts = () => ({
  clientVersion: ServerEnv.gitCommit(),
  cdnBase: ServerEnv.cdnBase(),
  // Production must have a CDN: without one this descriptor would point every
  // Steam client at this app server for ~570MB of assets. Dev and preprod have
  // no CDN, and same-origin is what the web client already does there.
  requireCdnBase: ServerEnv.env() === GameEnv.Prod,
});

app.get("/desktop/version.json", async (_req, res) => {
  try {
    const d = await getDescriptor(staticDir, descriptorOpts());
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30");
    res.json({ clientVersion: d.clientVersion, coreVersion: d.coreVersion });
  } catch (error) {
    log.error("Error building desktop version pointer:", error);
    res.status(500).json({ error: "unavailable" });
  }
});

app.get("/desktop/release.json", async (_req, res) => {
  try {
    const d = await getDescriptor(staticDir, descriptorOpts());
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=30");
    res.json(d);
  } catch (error) {
    log.error("Error building desktop release descriptor:", error);
    res.status(500).json({ error: "unavailable" });
  }
});

app.use(
  express.static(path.join(__dirname, "../../static"), {
    maxAge: "1y", // Set max-age to 1 year for all static assets
    setHeaders: (res) => {
      applyStaticAssetCacheControl(
        res.setHeader.bind(res),
        res.req.originalUrl,
      );
    },
  }),
);

app.set("trust proxy", 3);
app.use(
  rateLimit({
    windowMs: 1000, // 1 second
    max: 20, // 20 requests per IP per second
  }),
);

// Apple Pay domain verification (Stripe's universal association file,
// vendored in resources/public/). Apple fetches this exact path over HTTPS when the
// domain is registered in the Stripe dashboard, and it must get the raw file:
// express.static above ignores dotfile paths (so it falls through to here)
// and the SPA fallback below would answer with the app shell, which makes
// registration fail with no error anywhere we can see. Registered after the
// rate limiter so the file read is covered by it. Verify with
// `curl https://<domain>/.well-known/apple-developer-merchantid-domain-association`.
app.get(
  "/.well-known/apple-developer-merchantid-domain-association",
  (_req, res) => {
    res.type("text/plain");
    res.sendFile(
      path.join(
        __dirname,
        "../../resources/public/.well-known/apple-developer-merchantid-domain-association",
      ),
      // sendFile refuses dotfile path segments (".well-known") by default.
      // maxAge matters beyond browsers: nginx's proxy cache honours the
      // upstream Cache-Control, and sendFile's default max-age=0 would veto
      // the nginx.conf location block that shields this route.
      { dotfiles: "allow", maxAge: "1d" },
      (err) => {
        if (err && !res.headersSent) res.status(404).end();
      },
    );
  },
);

app.use("/api", (_req, res, next) => {
  setNoStoreHeaders(res);
  next();
});

// ADMIN (r26): the owner's admin page, /admin. Served only to the browser
// carrying the owner's admin cookie (AdminAccess.ts); for anyone else this
// passes straight on to the same answer as any address the site doesn't
// have (the fallback below), after the same rate limit.
app.use(adminPage());

// Start the master process
export async function startMaster() {
  if (!cluster.isPrimary) {
    throw new Error(
      "startMaster() should only be called in the primary process",
    );
  }

  log.info(`Primary ${process.pid} is running`);
  // FRIENDS (r25): one secret for the passes invites carry into lobbies with
  // a password, shared with the workers forked below.
  ensurePassSecret();
  log.info(`Setting up ${ServerEnv.numWorkers()} workers...`);

  // A server that registers schedules nothing until the API calls it open: a
  // mistyped letter must not mint lobbies under a letter routed elsewhere.
  const registers = checkinBody(0) !== null;
  lobbyService = new MasterLobbyService(playlist, log, registers);
  // Derp Land (SITE r19): DerpyFront's games being played, for the front page.
  setLiveSources({ derpyfront: () => lobbyService.runningGames() });
  // FRIENDS (r25): and which of its lobbies have a password.
  setFrontLocks(() => lobbyService.lockedLobbies());

  const INSTANCE_ID =
    ServerEnv.env() === GameEnv.Dev
      ? "DEV_ID"
      : crypto.randomBytes(4).toString("hex");
  process.env.INSTANCE_ID = INSTANCE_ID;

  log.info(`Instance ID: ${INSTANCE_ID}`);

  // Join the site's shared public-lobby roster (LobbyCoordinatorClient.ts)
  // when LOBBY_COORDINATOR=api and this server has a public host to
  // register under, the same test as the check-in below. Started before the
  // workers fork so the first roster normally lands before scheduling
  // begins; until it does, and whenever it stops, the master schedules its
  // own lobbies exactly as it does without a coordinator.
  const hello = checkinBody(0);
  const coordinator = coordinatorUrl(registeredSite());
  if (coordinator !== null && hello !== null) {
    log.info(`Joining lobby coordinator at ${coordinator}`);
    const client = new LobbyCoordinatorClient({
      url: coordinator,
      apiKey: ServerEnv.apiKey(),
      hello: {
        letter: hello.letter,
        host: hello.host,
        version: hello.version,
        numWorkers: hello.numWorkers,
        instanceId: INSTANCE_ID,
      },
      handlers: lobbyService.coordinatorHandlers(),
      log,
    });
    lobbyService.attachCoordinator(client);
    client.start();
  }

  // Fork workers
  for (let i = 0; i < ServerEnv.numWorkers(); i++) {
    const worker = cluster.fork({
      WORKER_ID: i,
      INSTANCE_ID,
    });

    lobbyService.registerWorker(i, worker);
    log.info(`Started worker ${i} (PID: ${worker.process.pid})`);
  }

  // Handle worker crashes
  cluster.on("exit", (worker, code, signal) => {
    const workerId = (worker as any).process?.env?.WORKER_ID;
    if (workerId === undefined) {
      log.error(`worker crashed could not find id`);
      return;
    }

    const workerIdNum = parseInt(workerId);
    lobbyService.removeWorker(workerIdNum);

    log.warn(
      `Worker ${workerId} (PID: ${worker.process.pid}) died with code: ${code} and signal: ${signal}`,
    );
    log.info(`Restarting worker ${workerId}...`);

    // Restart the worker with the same ID
    const newWorker = cluster.fork({
      WORKER_ID: workerId,
      INSTANCE_ID,
    });

    lobbyService.registerWorker(workerIdNum, newWorker);
    log.info(
      `Restarted worker ${workerId} (New PID: ${newWorker.process.pid})`,
    );
  });

  // Derpy Conquest games run here in the master.
  const conquestRooms = attachConquest(server);
  setLiveSources({ conquest: () => conquestRooms.live() }); // SITE (r19)
  // FRIENDS (r25): who's at a Conquest table, for who's online.
  presence.setDerived(() => conquestRooms.presence());
  // ADMIN (r26): the admin page's view of every game, and its buttons.
  setAdminSources({
    front: {
      list: () => lobbyService.adminList(),
      end: (id, reason) => lobbyService.adminEnd(id, reason),
      kick: (playIds) => lobbyService.adminKick(playIds),
    },
    conquest: conquestRooms,
  });
  // DFX (r26): watching a replay together (rooms in memory, on /derpy/watch/ws).
  attachReplayRooms(server);
  // DTD: Derp Theft Dorpu's rooms (in memory, on /dorpu/ws).
  attachDorpu(server, new DorpuRooms(dorpuAuth));

  const PORT = 3000;
  server.listen(PORT, () => {
    log.info(`Master HTTP server listening on port ${PORT}`);
  });

  // Register with the API and keep checking in (docs/MultiServer.md,
  // "Server list v2"): the API's list is what clients read to find a
  // server, so a server that isn't checking in isn't offered to anyone.
  // Local development (`npm run dev`, no SUBDOMAIN) has no public host and
  // registers nowhere; every deployed host registers under its own site.
  if (registers) {
    log.info(
      `Checking in with ${ServerEnv.jwtIssuer()}/cluster/checkin every ${CHECKIN_INTERVAL_MS / 1000}s`,
    );
    let lastRefusal: string | null = null;
    startPolling(async () => {
      const body = checkinBody(lobbyService.liveGames());
      if (body === null) return;
      const result = await sendCheckin(body);
      if (isRefusal(result)) {
        if (result.refused !== lastRefusal) {
          log.error(
            `API refused check-in as letter ${body.letter} from ${body.host}: ${result.refused}. Scheduling no public lobbies until it is accepted.`,
          );
        }
        lastRefusal = result.refused;
      } else if (result !== null) {
        lastRefusal = null;
      }
      applyCheckinState(result, (active) => lobbyService.setActive(active));
    }, CHECKIN_INTERVAL_MS);

    // Public-lobby rotation weight overrides set in the API. Until the first
    // fetch lands, and while it keeps failing, the last known weights (or the
    // build's info.json) stay in effect.
    startPolling(async () => {
      playlist.setWeightOverrides(await fetchMapWeights());
    }, MAP_WEIGHTS_POLL_MS);
  }
}

app.get("/api/health", (_req, res) => {
  const ready = lobbyService?.isHealthy() ?? false;
  // instanceId is diagnostics: it tells the machines behind an apex apart.
  const instanceId = ServerEnv.instanceId();
  if (ready) {
    res.json({ status: "ok", instanceId });
  } else {
    res.status(503).json({ status: "unavailable", instanceId });
  }
});

// SPA fallback route
app.get("/{*splat}", async function (_req, res) {
  try {
    const htmlPath = path.join(__dirname, "../../static/index.html");
    await renderAppShell(res, htmlPath);
  } catch (error) {
    log.error("Error rendering SPA fallback:", error);
    res.status(500).send("Internal Server Error");
  }
});
