// DTD: a small dev server for working on Derp Theft Dorpu alone: Vite (in
// middleware mode, so dorpu.html and its code reload as they change), Derp
// Land's API (accounts, and Dorpu's gated map) and Dorpu's room socket, all
// on one port, without the game server's workers.
//
//   DATABASE_URL=postgres://... npx tsx scripts/dorpu/dev.ts   (port 3310)
//
// Sign up as the owner's name (BASED_PLAYERS, "Alden" by default) in an
// empty database to get the owner mark, then open /dorpu.

import express from "express";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createServer as createVite } from "vite";
import { derpyApiRouter } from "../../src/server/derpy/DerpyApi";
import { dorpuAuth } from "../../src/server/derpy/DorpuAccess";
import { attachDorpu, DorpuRooms } from "../../src/server/dorpu/DorpuRooms";

const PORT = Number(process.env.DORPU_DEV_PORT ?? 3310);
const ROOT = path.resolve(import.meta.dirname, "../..");

const app = express();
const server = http.createServer(app);
app.use("/derpy/api", derpyApiRouter());
const vite = await createVite({
  root: ROOT,
  configFile: path.join(ROOT, "vite.config.ts"),
  server: { middlewareMode: true, hmr: { server }, watch: { ignored: ["**/static/**", "**/node_modules/**"] } },
  appType: "custom",
});
// (the pages first: the site's Vite plugins rewrite page requests)
for (const [route, file] of [
  ["/dorpu", "dorpu.html"],
  ["/", "derpland.html"],
] as const) {
  app.get(route, async (req, res, next) => {
    try {
      const html = await vite.transformIndexHtml(req.originalUrl, fs.readFileSync(path.join(ROOT, file), "utf8"));
      res.type("html").send(html);
    } catch (e) {
      next(e);
    }
  });
}
app.use(vite.middlewares);
attachDorpu(server, new DorpuRooms(dorpuAuth));
server.listen(PORT, () => console.log(`Dorpu dev server on http://localhost:${PORT}/dorpu`));
