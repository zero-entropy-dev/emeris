# Working with Emeris

Games choose the TypeScript helpers they need. Emeris shares entity helpers, seeded randomness, JSON snapshots, procedural audio and launch/performance tools. The game owns mechanics, input, art and rendering. Asterion uses its own world generation and Three.js presentation.

## Independence

Follow the [local-first principles](ROADMAP.md#2-foundational-principles). Keep agents external and project files creator-owned.

## The basic shape

| Name | Use |
|---|---|
| World | Serializable game state. |
| Entity | Identity, position and optional local data. |
| Identity | Registry description and behaviour. |
| Style | Presentation of the whole world. |
| Mark | How a Style draws one Entity. |

The host passes game-specific input (Intent) to `step`. Headless simulation uses fixed steps and stored randomness for replay. Presentation reads state with separate randomness. The host owns camera and viewport.

Meadow attaches ongoing world behaviour to identities such as `day`. Other projects can supply their own simulation without adopting the Meadow lifecycle.

## Project structure

Each game is an ordinary folder. The hub scans immediate children of the workspace games directory plus Meadow. Create a Blank or Meadow project there in Dev tools for automatic discovery. Projects elsewhere can run directly or open in Dev tools.

| Concern | Convention |
|---|---|
| Identity | [Meadow example](.emeris/project.json). Schema 1, unique lowercase key, display title and port. Avoid 5170, reserved by the hub. Keep the key stable for the player profile. |
| Launch | `scripts/run.mjs` starts in the project root. New starters read the same metadata as Vite and the hub. Existing literal launchers work without a manifest. |
| Configuration | Engine provenance uses engineMode and engineVersion when recorded. Gameplay settings stay in project source. |
| Assets | Import assets from source or serve static files from `public/`. Keep editable resources local. |
| Saves | Own the save schema and migrations in the game. Separate player data from authoring files and source checkpoints. |
| Build | Package scripts and the lockfile define commands and versions. Vite writes `dist/`. Reserve `exports/` for local delivery. |
| Documents | README and ordinary Markdown are optional. See [Dev tools](companion/README.md) for recognised headings. |

Invalid metadata and duplicate keys appear below the game cards. The hub skips ambiguous entries. A port can serve one running game at a time. See [paired recovery](HOST.md#paired-recovery) for linked builds.

## Tool integration

The hub and companion use [shared visual styles](companion/ui/system.css) and [keyboard navigation](companion/ui/controls.js) for view selectors. Keep tool-specific themes and editing shortcuts local. The [Dev log](companion/README.md) uses project-scoped source data and optional local Git history.

Register optional music adapters in [clients](lab/clients.ts) and their writable directories in [hub configuration](vite.hub.config.ts). Games own performances, instruments and catalogue IDs. Asterion bakes its own score. [Music Lab](MUSIC.md) owns playback, editing and storage. Pattern drawing, gestures and ruler navigation share [roll layout](src/lab/music/roll-layout.ts).

## Save and update behaviour

`serialize` / `deserialize` restore exact same-build JSON; they do not validate or migrate old saves. Durable player data needs a game-owned loader. Source checkpoints protect files instead.

Linked projects see shared edits on reload/build. Copied starters update deliberately; published games keep their bundled code. Preserve both source trees and check affected clients before shared updates. Package labels do not currently pin revisions or guarantee snapshot compatibility.

Documents use relative paths and byte hashes. Music Sets use catalogue IDs and hashes of parsed JSON. Both [compare revisions](src/lab/resource.js) before applying edits. Documents stage one replacement. Set batches journal changes for recovery.

## Source routes

| Work | Location |
|---|---|
| Shared entity/RNG/JSON | `src/sim/spine.ts` |
| Shared sound/performance | `src/audio/kernel/`, `src/fps.ts` |
| Music Lab (layer timeline, edits, saved feedback) | `src/lab/music/`, `scripts/lab-store.mjs` |
| World Lab | [Seeded operations](src/lab/world/composition.ts), [canvas](src/lab/world/studio.ts), optional [region adapter](lab/asterion-region.ts) |
| Emeris app on port 5170 | `hub/`, `scripts/hub.mjs`, `scripts/hub-api.mjs` |
| Meadow simulation | `src/sim/` |
| Meadow host/art | `src/main.ts`, `style.ts`, `draw.ts`, `light.ts`, `audio/`, `development.ts` |
| Launch/window | `scripts/`, `shell/` |
| App/starters | `companion/`, `scaffolding/`, `templates/` in the framework repository |

Fix shared helpers at their source. Let new game systems settle locally before extracting reusable parts. Sprites, textures, models, recorded audio and procedural art are all welcome. See the project's [README](README.md) for commands.
