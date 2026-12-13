/**
 * Dev-only: lets a game's page open the Music Lab. POST /__open-music-lab runs the Emeris app's launcher, which
 * starts the app if it is not already running and opens its window on the Music Lab tab. Never applies to builds.
 */
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const launcher = join(dirname(fileURLToPath(import.meta.url)), "hub.mjs");

export function labLauncher() {
  return {
    name: "emeris-lab-launcher",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__open-music-lab", (req, res) => {
        if (req.method !== "POST") { res.statusCode = 405; res.end(); return; }
        // Detached, so the lab outlives this request; MEADOW_OPEN_EXTERNAL asks for the window even from an IDE run.
        const child = spawn(process.execPath, [launcher, "lab"], {
          // The Emeris folder: the lab's lifeline reports its working folder, and a second launch must recognise the first.
          cwd: join(dirname(launcher), ".."), detached: true, stdio: "ignore", windowsHide: true,
          env: { ...process.env, MEADOW_OPEN_EXTERNAL: "1" },
        });
        child.on("error", () => {});
        child.unref();
        res.statusCode = 202;
        res.end('{"ok":true}');
      });
    },
  };
}
