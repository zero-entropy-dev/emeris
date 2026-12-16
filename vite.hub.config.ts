import { fileURLToPath } from "node:url";
import { defineConfig, normalizePath } from "vite";
// @ts-expect-error - plain JS dev helpers, no types needed
import { hubApi } from "./scripts/hub-api.mjs";
// @ts-expect-error - plain JS dev helper, no types needed
import { labStore } from "./scripts/lab-store.mjs";
// @ts-expect-error - plain JS dev helper, no types needed
import { lifeline } from "./scripts/lifeline.mjs";

/**
 * hubApi serves Observatory's selected records behind the local host check.
 * Keep Waymark outside Vite's filesystem allowlist. Only its log and notes are exposed.
 * Music Lab adapters load on demand. A new client needs an entry here and in lab/clients.ts.
 */
const here = (path: string) => normalizePath(fileURLToPath(new URL(path, import.meta.url)));
const games: Record<string, string> = {
  asterion: here("../games/asterion/lab-data/asterion"),
};

export default defineConfig({
  root: "hub",
  plugins: [lifeline({ key: "emeris-hub" }), hubApi(), labStore({ roots: games })],
  server: {
    host: "127.0.0.1",
    cors: false,
    port: 5170,
    strictPort: true,
    open: false,
    // Saved lab files change constantly; don't reload the page for them.
    watch: { ignored: Object.values(games).map((folder) => `${folder}/**`) },
    // The app, the engine's shared code, and each client game's source.
    fs: { allow: [here("."), here("../games/asterion")] },
  },
});
