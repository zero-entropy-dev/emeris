import { defineConfig } from "vite";
import project from "./.emeris/project.json";
// @ts-expect-error - plain JS dev helper, no types needed
import { lifeline } from "./scripts/lifeline.mjs";

export default defineConfig({
  root: ".",
  plugins: [lifeline({key: project.key})],
  server: {
    // Bind all local interfaces so both localhost and 127.0.0.1 work
    // (Cursor Simple Browser is picky about which one resolves).
    host: true,
    port: project.port,
    strictPort: true,
    open: false,
  },
  preview: {
    host: true,
    port: project.port,
    strictPort: true,
  },
});
