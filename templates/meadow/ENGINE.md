# Meadow engine

This project has a local copy of the framework. [README](README.md) covers commands and controls.

The browser host in `src/main.ts` supplies input and renders the world. Keep simulation in `src/sim/` independent of browser APIs so the same rules run headlessly. The registry supplies Meadow behaviours. Generic entity, random and snapshot helpers live in `src/sim/spine.ts`.

Change presentation in `src/style.ts`, `src/draw.ts` and `src/light.ts`. Keep sound in `src/audio/`. A JSON snapshot restores the same build. Validate and migrate long-lived player saves in your own loader.
