# Working with Emeris

Games choose shared TypeScript helpers and own mechanics, input, art and rendering. Asterion owns its generator and Three.js presentation.

## Independence

Follow the [local-first principles](ROADMAP.md#2-foundational-principles). Keep agents external and project files creator-owned.

## Worlds and simulations

[World Lab](WORLD.md) saves independent spaces with optional regions. Meadow's runtime uses different data.

| Name | Use |
|---|---|
| World | One simulation's state. |
| Entity | Identity, position and optional local data. |
| Identity | Registry description and behaviour. |
| Style | Presentation of the whole world. |
| Mark | How a Style draws one Entity. |

The host owns the view and passes Intent to `step`. Fixed steps and saved randomness support headless replay. Presentation uses separate randomness. Games choose their lifecycle.

## Editing the Meadow

**Games → Meadow** opens the Meadow editor. **Next experiment** rotates [scenes](src/lab/world/meadow-scenes.ts), keeping style, clock and pause state. **Restart** rewinds until reload.

Click to place. Drag to paint grass or flowers. Escape cancels or selects. Drag to move. Erase skips death effects.

Ctrl+Z rewinds and pauses across worlds (32 steps until reload). **Save as** keeps separate [Meadow files](lab/Fork.meadow.json). [Validated files](src/lab/world/meadow-file.ts) load paused with style, clock and randomness.

## Project structure

The hub discovers Meadow and immediate subfolders of the workspace games directory, including Blank and Meadow starters. Other folders run directly or through Dev tools.

| Concern | Convention |
|---|---|
| Identity | [Schema 1](.emeris/project.json), unique lowercase key, title and port. Reserve 5170 for the hub. Stable keys preserve profiles. |
| Launch | `scripts/run.mjs` starts in the project root. New starters read the same metadata as Vite and the hub. Existing literal launchers work without a manifest. |
| Configuration | Engine provenance uses engineMode and engineVersion when recorded. Gameplay settings stay in project source. |
| Assets | Import assets from source or serve static files from `public/`. Keep editable resources local. |
| Saves | Own the save schema and migrations in the game. Separate player data from authoring files and source checkpoints. |
| Build | Package scripts and the lockfile define commands and versions. Vite writes `dist/`. Reserve `exports/` for local delivery. |
| Documents | README and ordinary Markdown are optional. See [Dev tools](companion/README.md) for recognised headings. |

The hub lists invalid metadata and duplicate keys below cards, skipping ambiguous entries. One running game per port. See [paired recovery](HOST.md#paired-recovery).

## Tool integration

The hub and companion use [shared visual styles](companion/ui/system.css) and [keyboard navigation](companion/ui/controls.js) for view selectors. Keep tool-specific themes and editing shortcuts local. The [Dev log](companion/README.md) uses project-scoped source data and optional local Git history.

Register optional music adapters in [clients](lab/clients.ts) and their writable directories in [hub configuration](vite.hub.config.ts). Games own performances, instruments and catalogue IDs. Asterion bakes its own score. [Music Lab](MUSIC.md) owns playback, editing and storage. Pattern drawing, gestures and ruler navigation share [roll layout](src/lab/music/roll-layout.ts).

## Save and update behaviour

`serialize` / `deserialize` restore same-build JSON exactly. Games validate and migrate durable saves. Source checkpoints protect files.

Linked projects see shared edits on reload/build. Copied starters update deliberately; published games keep their bundled code. Preserve both source trees and check affected clients before shared updates. Package labels do not currently pin revisions or guarantee snapshot compatibility.

Documents use relative paths and byte hashes. Music Sets use catalogue IDs and hashes of parsed JSON. Both [compare revisions](src/lab/resource.js) before applying edits. Documents stage one replacement. Set batches journal changes for recovery.

## Source routes

| Work | Location |
|---|---|
| Shared entity/RNG/JSON | `src/sim/spine.ts` |
| Shared sound/performance | `src/audio/kernel/`, `src/fps.ts` |
| Music Lab (layer timeline, edits, saved feedback) | `src/lab/music/`, `scripts/lab-store.mjs` |
| World Lab | [Guide](WORLD.md), [space](src/lab/world/creation/space-view.ts), [landscape](src/lab/world/land/view.ts), [Meadow](src/lab/world/meadow.ts), [operations](src/lab/world/composition.ts), [canvas](src/lab/world/studio.ts), [regions](lab/asterion-region.ts) |
| Emeris app on port 5170 | `hub/`, `scripts/hub.mjs`, `scripts/hub-api.mjs` |
| Meadow simulation | `src/sim/` |
| Meadow host/art | `src/main.ts`, `style.ts`, `draw.ts`, `light.ts`, `audio/`, `development.ts` |
| Launch/window | `scripts/`, `shell/` |
| App/starters | `companion/`, `scaffolding/`, `templates/` |

Fix shared helpers at their source. Let new game systems settle locally before extracting reusable parts. Sprites, textures, models, recorded audio and procedural art are all welcome. See the project's [README](README.md) for commands.
