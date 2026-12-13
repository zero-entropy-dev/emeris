/** Start the Emeris app (games, Music Lab, optional Dev tools) and open its window. `node scripts/hub.mjs [tab]` opens on a tab. */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runDev } from "./dev.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const tab = process.argv[2];

await runDev({
  root,
  serverRoot: join(root, "hub"),
  config: join(root, "vite.hub.config.ts"),
  port: 5170,
  key: "emeris-hub",
  title: "Emeris",
  icon: join(root, "hub", "public", "emeris.ico"),
  // The app's own background, so the title bar and border read as part of it.
  frame: "#0d1113",
  ...(tab ? { path: `?tab=${tab}` } : {}),
});
