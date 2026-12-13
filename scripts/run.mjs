/** Start Vite, then open EmerisShell or the IDE Simple Browser. */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runDev } from "./dev.mjs";
import { project } from "./projects.mjs";

await runDev(project(join(dirname(fileURLToPath(import.meta.url)), "..")));
