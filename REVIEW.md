# Architecture review · 13 December 2026

Historical baseline before 3.2. See [the working plan](PLAN.md) for remaining work and [the engine guide](ENGINE.md) for current behaviour.

Scope covers Emeris, the Meadow reference, Asterion's linked audio and launch interfaces, and starter packaging. Waymark stays independent. This is a source and headless review. [PLAN](PLAN.md) owns the order of work.

## Main conclusion

Keep the current runtime. The most consequential coupling is in the tools that discover, edit and copy projects. A game can already borrow audio without adopting Meadow's simulation. Make each optional tool equally independent.

## Project and resource ownership

| Value | Supplied by | Read or written by |
|---|---|---|
| Root, key, title, port | Game launcher and directory | Hub reads source without executing it. Play starts the project's launcher in that directory. Vite lifeline reports key and working directory. |
| Game description and artwork | Package description and public files | Hub cards use available data and fallbacks. |
| Music ID, adapter, links | [Registry](lab/clients.ts) and game adapter | Hub imports the adapter on demand. The compiler and bundler still need its source. |
| Writable directory | [Hub config](vite.hub.config.ts) | [Store middleware](scripts/lab-store.mjs) resolves IDs server-side. Browser code needs only the ID. |
| Edits and Sets | [Lab store](src/lab/music/store.ts) | Browser drafts use local storage. Saving writes JSON. Asterion bakes a Set for the title score. Field music follows a separate path. |
| Documents | Project author | Dev tools reads files and recognises selected headings. Neither discovery nor Play needs a roadmap. |
| Checkpoints and editions | Companion and playtest tools | Checkpoints capture scoped source. An edition identifies delivered bytes. Neither identifies every linked build input. |

## Findings by consequence

**1. Recoverability of music edits.** A mocked external change followed by Cancel prompted once and issued zero writes. The browser reads before saving, but another writer can still intervene before PUT. The server writes directly and maps read errors to an empty result. Set restore clears drafts and replaces tracks in sequence. A failed write can leave an incomplete catalogue. Keep the existing JSON format. Stage and validate a replacement, retain a recoverable previous version and only retire drafts after success. A failed operation should reopen the previous version.

The Asterion bake picks the last sorted Set filename. Overwriting an older Set or creating a browser recovery Set can make that different from the intended performance. Prefer an explicit Set ID and record the selected input alongside the output. Keep existing frozen scores playable.

**2. Launch identity.** Meadow and Asterion both request 5173. Checking only whether a port answers gave misleading Running badges. The hub now shares the launcher's key and root check. They still cannot both own that port. The 1.2 second launch timeout acknowledges a process, not a ready window.

An in-memory test of the discovery parser found that a numeric conversion of 5173 hid the game and the expression 5100 + 73 produced port 5100. Keep the literal launcher fallback while introducing explicit metadata. Test a missing field, duplicate key, occupied port and unrecognised launcher. Do not execute project code to populate cards.

**3. Builds and restoration.** The [companion scope](companion/ProjectStore.cs) excludes links, generated outputs and selected secrets. A game checkpoint cannot roll back edits in Emeris. A commit alone also misses the current untracked hub files. Record both source trees including local changes, dependency locks, build command and tool versions. Rebuild separately and compare delivered hashes before relying on a recovery claim. Preserve the prior edition for rollback.

Starter assembly copies the working tree with exclusions. Engine planning files, lab registrations and local exports could travel into a starter. Keep engine-only checks and client references outside that boundary. Validate both generated projects in isolation before distributing new templates.

**4. Runtime.** [Spine](src/sim/spine.ts) supplies generic helpers. The remainder of Meadow's simulation and its renderer are examples. Asterion uses PCM primitives, performance reporting and music types with its own exploration simulation and Three.js renderer. Preserve that separation. The seeded helper accumulates an unbounded number. Starting at zero, addition leaves the safe integer range at draw 4,917,759. Before changing it, compare old saves and a bounded 32-bit stream at the boundary. Avoid silently changing replay sequences.

**5. Tools and UI.** The hub owns navigation. The native shell owns window lifetime. The companion owns scoped file operations. Music Lab's large [editor](src/lab/music/view.ts) mixes rendering, pointer gestures, transport and persistence. Keep sound scheduling and transforms independent of DOM events. Extract one tested time-to-pixel and snapping helper when the next ruler needs it. Check zoom, scroll, fine dragging and keyboard operation against the old behaviour. Share visual tokens where useful, leaving the native bridge and project permissions separate. A future World Lab should consume game-provided seed, generate and inspect operations.

## Documentation review

The home page mixed detailed pattern controls with engine setup. The active plan carried an older publishing programme and the engine guide described a retired Asterion combat loop. These now have distinct owners in the [reading map](README.md#where-to-start). The overview can use a named plan section when a roadmap offers only an introduction. Private notes are optional and starter projects do not inherit the audit.

## Verification boundary

Root and Lab type checks passed, as did simulation, runtime, edition and documentation checks. The companion build and overview tests passed. Against the actual workspace the overview chose Current state from README and Next work from PLAN. A dry run checked both starter input lists and scripts. No archives were regenerated.

These checks do not establish desktop appearance, audio quality, live launch, interrupted disk recovery or a successful rebuild from two restored trees.
