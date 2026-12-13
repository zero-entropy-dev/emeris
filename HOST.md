# Running and sharing games

## Development

`scripts/run.mjs` calls `runDev`. Game and Lab pages keep Vite alive until shortly after the last window closes. The hub listens on 127.0.0.1:5170 and accepts commands from its own origin.

The launcher uses `shell/out/EmerisShell.exe`, with a browser-window fallback. It checks project identity before reusing a server and leaves unrelated processes alone.

A game opts into borderless fullscreen with `fullscreen: true` in `runDev` and `--fullscreen` on export. The window then covers the monitor, taskbar included. F11 or Alt+Enter switches to the framed window and back, and a page's own fullscreen request uses the same window.

An optional `launch-cover.jpg` beside the development icon and packaged index shows loading progress. Play waits for the local server. Standalone URL launches retry during startup.

Window/startup exceptions are retained in `%LOCALAPPDATA%/Emeris/shell/shell.log`, including errors dismissed with Continue/Quit. Print Screen has no game-shell shortcut. Logging supplies diagnostics; it does not establish a screenshot fix.

## Local playtest editions

[Playtest Builds.cmd](Playtest%20Builds.cmd) lists the editions saved on this machine. Enter opens the selected edition in the native game window. The captured build runs from disk, independently of edits and local development servers. Each edition gets its own player profile. This workflow uses Node, the existing development shell and an installed WebView2 runtime.

| Command from Emeris | Result |
|---|---|
| `npm run playtest -- pin "../games/asterion/dist" asterion "Sanctuary candidate"` | Capture a completed production directory. The name identifies it in the launcher. |
| `npm run playtest -- list` | Show available editions, short IDs and the selected edition. |
| `npm run playtest -- use ID` | Verify all files and switch the default. Select a previous ID to switch back. |
| `npm run playtest -- verify ID` | Compare the installed edition with its file manifest. |
| `npm run playtest -- open ID` | Verify the edition and open it. Omitting the ID uses the selection. |
| `npm run playtest:check` | Exercise duplicate publication, switching, interrupted staging and damaged builds headlessly. |

Edition IDs cover the project key and delivered paths, lengths and hashes. Identical content retains its first label. Pinning verifies the staged build and leaves the selected edition unchanged. Capture source separately.

## Paired recovery

From Emeris, use the printed SHA-256 ID for SOURCE.

| Command | Effect |
|---|---|
| `npm run recovery -- capture asterion --freeze` | Snapshot both working trees and lockfiles, including local edits and saved Lab data. Verify and retain installed dependencies for offline builds. |
| `npm run recovery -- restore SOURCE NEW_FOLDER` | Recreate source in an absent directory. Existing destinations are refused. |
| `npm run recovery -- prove SOURCE --offline` | Restore in a fresh location, verify dependencies, build and pin a local edition. Repeat to compare with its recorded digest. |

Capture without `--freeze` uses less space and requires npm installation during proof. Use the recorded Node and npm versions on the same platform. Keep the whole `exports/recovery/` directory together. It holds private source, optional dependency copies and source-to-edition records. Editions live separately in `exports/playtests/`. Proof workspaces remain under `.cache/`. No automatic cleanup or off-device backup occurs.

The [capture script](scripts/recovery.mjs) skips generated folders, hidden files except project metadata and gitignore, forks and selected credentials. Check custom inputs. Save browser drafts first. Profiles stay separate. If capture reports an unfinished save, reopen Music Lab before retrying.

## Windows release

Choose **Project info → Create Windows Release**. Share the complete output folder: it includes .NET and WebView2, so players need no development tools. Existing releases are preserved. This is a portable Windows x64 folder, not a single executable or installer.

For manual exports, see [export-game.mjs](scripts/export-game.mjs); [README](README.md) lists build commands.

## Where to look

| Work | Source |
|---|---|
| Launch and server lifetime | `scripts/dev.mjs`, `shell.mjs`, `lifeline.mjs` |
| Native flags, profiles, content mapping and navigation | `shell/Program.cs` |
| Window-process CPU/RAM samples | `shell/HostPerf.cs`, `src/fps.ts` |
| Packaging and runtime versions | `scripts/export-game.mjs`, `prepare-bundled-runtimes.ps1` |

The game shell has no project-editing bridge. Third-party games must remain isolated from the authoring app. Browser publishing and remaining lifecycle work are in [PLAN](PLAN.md); app use is in [the app guide](companion/README.md).
