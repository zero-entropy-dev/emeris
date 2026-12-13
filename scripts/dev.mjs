/**
 * Dev launch shared by the meadow and sibling games: start Vite, then open
 * EmerisShell (or the browser fallback). Dev only — a release build bundles the
 * game and never touches this file.
 */
import { createConnection } from "node:net";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { openShell } from "./shell.mjs";

function inIde() {
  return !!(
    process.env.VSCODE_PID ||
    process.env.TERM_PROGRAM === "vscode" ||
    process.env.CURSOR_TRACE_ID ||
    process.env.CURSOR_AGENT
  );
}

/**
 * `<KEY>_OPEN_EXTERNAL=1` forces the product window (Cursor Run buttons set it);
 * `<KEY>_NO_OPEN=1` suppresses it. MEADOW_* still work for every product.
 */
function wantWindow(key) {
  const K = key.toUpperCase();
  const env = process.env;
  if (env[`${K}_OPEN_EXTERNAL`] === "1" || env.MEADOW_OPEN_EXTERNAL === "1") return true;
  if (env[`${K}_NO_OPEN`] === "1" || env.MEADOW_NO_OPEN === "1") return false;
  return !inIde();
}

function reachable(port, timeoutMs = 120) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: "127.0.0.1", port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on("error", () => resolve(false));
    socket.setTimeout(timeoutMs, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

/** True only when the listener on this port is this project's dev server. */
export async function ownsServer(url, key, root) {
  try {
    const res = await fetch(`${url}__lifeline/id`, { signal: AbortSignal.timeout(400) });
    const info = res.ok ? await res.json() : null;
    return info?.[key] === true && info?.root === root;
  } catch {
    return false;
  }
}

/**
 * @param {{ root: string, port: number, key: string, title: string, profile?: string, icon?: string, frame?: string, fullscreen?: boolean }} opts
 * `key` must match the key passed to `lifeline()` in the project's vite.config.
 */
export async function runDev(opts) {
  const { root, port, key, title, profile = key, icon, frame, fullscreen } = opts;
  const url = `http://127.0.0.1:${port}/`;
  const windowed = wantWindow(key);
  const open = () => {
    if (windowed) openShell({ url: url + (opts.path ?? ""), title, profile, icon, frame, fullscreen, serverReady: true });
  };

  if (await reachable(port)) {
    if (!await ownsServer(url, key, root)) throw new Error(`Port ${port} belongs to another application. Close it yourself or choose a different project port. Emeris has left it running.`);
    open();
    process.exit(0);
  }

  const serve = async () => {
    // The companion prepares native helpers for the project's installed tools.
    // Loading Emeris's own Vite here bypasses those versions on linked games.
    const vitePackage = createRequire(join(root, "package.json")).resolve("vite/package.json");
    const { createServer } = await import(pathToFileURL(join(dirname(vitePackage), "dist/node/index.js")).href);
    // The hub passes its own Vite config and the folder it serves.
    const server = await createServer({ root: opts.serverRoot ?? root, ...(opts.config ? { configFile: opts.config } : {}) });
    try { await server.listen(); }
    catch (error) { await server.close(); throw error; }
    return server;
  };

  const server = await serve();

  open();
  server.printUrls();
  if (windowed) {
    console.log(`\nclose the ${title} window to shut everything down.`);
  } else {
    console.log(
      `\nIDE mode — server ready at ${url}` +
        `\nUse Run ${title} for EmerisShell, or open the Local URL.` +
        `\nStop the debug session to shut down.`,
    );
  }
}
