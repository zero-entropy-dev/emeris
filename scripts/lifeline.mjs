/**
 * Dev-only lifeline. An open page holds a local event stream. The connection
 * survives throttled page timers and drops when the window or renderer exits.
 *
 * Shared by the meadow and sibling games (their vite.config imports it by
 * relative path). Never imported by src/. Never applies to builds.
 */
import { cwd } from "node:process";

/** Older open pages may still send pings and close beacons after a Vite restart. */
const BYE_GRACE_MS = 900;
/** Silent client (crash, sleep, killed browser): needs a longer benefit of doubt. */
const SILENT_GRACE_MS = 2500;
const CLIENT_TIMEOUT_MS = 2500;
const STARTUP_GRACE_MS = 30000;
const PAGE_HANDOFF_MS = 5000;
const SWEEP_MS = 150;

const CLIENT = `(() => {
  let stream;
  const watch = () => {
    if (!stream) stream = new EventSource('/__lifeline/watch');
  };
  watch();
  addEventListener('pagehide', () => { stream?.close(); stream = undefined; });
  addEventListener('pageshow', watch);
})();`;

/**
 * @param {{ key?: string }} [opts] product key — the id endpoint answers
 * `{ [key]: true, root }` so `runDev` can tell its own server from a neighbour's.
 */
export function lifeline({ key = "meadow", now = Date.now, onShutdown } = {}) {
  /** client id -> last seen epoch ms */
  const clients = new Map();
  const startedAt = now();
  let sawClient = false;
  let emptySince = 0;
  let saidBye = false;
  let watchers = 0;
  let loadingDocuments = 0;
  let handoffUntil = 0;
  let server;
  let timer;

  function shutdown(reason) {
    clearInterval(timer);
    if (onShutdown) { onShutdown(reason); return; }
    console.log(`\nlifeline: ${reason} — closing dev server.`);
    const done = () => process.exit(0);
    try {
      const closing = server?.close?.();
      if (closing?.then) {
        closing.then(done, done);
        setTimeout(done, 1500);
      } else done();
    } catch {
      done();
    }
  }

  function sweep() {
    const time = now();
    for (const [id, seen] of clients) {
      if (time - seen > CLIENT_TIMEOUT_MS) clients.delete(id);
    }

    if (clients.size || watchers || loadingDocuments) {
      emptySince = 0;
      saidBye = false;
      return;
    }

    if (!sawClient) {
      if (time - startedAt > STARTUP_GRACE_MS && time >= handoffUntil) shutdown("no page ever connected");
      return;
    }

    if (!emptySince) {
      emptySince = time;
      return;
    }

    const grace = saidBye ? BYE_GRACE_MS : SILENT_GRACE_MS;
    if (time - emptySince > grace && time >= handoffUntil) shutdown("window closed");
  }

  return {
    name: `${key}-lifeline`,
    apply: "serve",

    configureServer(s) {
      server = s;
      // Vite may still be transforming the destination when the old document
      // goes away. A slow or cancelled navigation owns only its HTTP response.
      s.middlewares.use((req, res, next) => {
        const dest = req.headers["sec-fetch-dest"];
        const path = (req.url ?? "/").split("?")[0];
        const document = dest === "document" || (!dest && req.headers.accept?.includes("text/html") && /(?:\/|\.html)$/.test(path));
        if (req.method === "GET" && document) {
          loadingDocuments++;
          res.once("close", () => {
            loadingDocuments--;
            handoffUntil = now() + PAGE_HANDOFF_MS;
          });
        }
        next();
      });
      s.middlewares.use("/__lifeline", (req, res) => {
        const [path, query = ""] = (req.url ?? "/").split("?");
        const id = new URLSearchParams(query).get("id") ?? "anon";

        if (path === "/id") {
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ [key]: true, root: cwd() }));
          return;
        }

        if (path === "/watch" && req.method === "GET") {
          watchers++;
          sawClient = true;
          emptySince = 0;
          res.once("close", () => {
            watchers--;
            if (!watchers) handoffUntil = now() + PAGE_HANDOFF_MS;
          });
          res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
          res.write(": connected\n\n");
          return;
        }

        if (path === "/bye") {
          clients.delete(id);
          if (clients.size === 0) saidBye = true;
        } else if (path === "/ping") {
          clients.set(id, now());
          sawClient = true;
        } else {
          res.statusCode = 404;
          res.end();
          return;
        }

        res.statusCode = 204;
        res.setHeader("cache-control", "no-store");
        res.end();
      });

      timer = setInterval(sweep, SWEEP_MS);
      s.httpServer?.once("close", () => clearInterval(timer));
    },

    transformIndexHtml() {
      return [{ tag: "script", children: CLIENT, injectTo: "head-prepend" }];
    },
  };
}
