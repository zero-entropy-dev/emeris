# Emeris Dev tools

Open [Emeris](../Open%20Emeris.cmd) and choose **Dev tools**. The companion reopens the last available project and watches ordinary files. Readers update roughly every two seconds. Rebuild and restart the companion to pick up native changes.

## Dev log

The chart covers 28 local days. Scans count each changed path once per day, including observed deletions. First use and edits between sessions rely on last-write dates, so earlier edits and offline deletions may be missing. File links open current source. Local daily-files.json stores hashes and up to 90 days of path observations separately from backups.

The atlas sizes the largest 48 matching files by bytes. Architecture Lab parses src/sim TypeScript locally without execution. Comparing snapshots leaves recovery selection intact. Relative imports outside this folder, aliases and packages remain unresolved.

## Documents

Choose **Documents & guide** to create or edit project Markdown. Templates are optional. The app and engine references are read-only. Press Enter in the library search to search document text. The editor and text search handle UTF-8 files up to 512 KiB.

For JSON output use `dotnet Emeris.dll --search-documents PROJECT QUERY` or `dotnet Emeris.dll --overview-project PROJECT` from the companion build directory.

| Section | Source and use |
|---|---|
| Current build | An excerpt from the README's current/playable-build section, with a current-state document as fallback. |
| Next work | A recognised priority section in the roadmap, plan or game context. A named section in PLAN.md takes precedence over a roadmap introduction. |
| Design direction | The identity/commitments section of the design document or game context. |
| Source map | Current scoped folders, file counts, sizes and changes since the selected checkpoint. Click an area to browse it. |
| Documents and key files | Observed project files, with conventional role hints and direct reader links. |
| Available commands | Literal script declarations from package.json. The overview does not execute arbitrary scripts. |
| Changes and checks | Links to changed files and recent app check results. |

Each document excerpt links to its file and heading. Excerpts are bounded; open the source for the complete section. Missing sections, malformed inputs and scan failures are identified rather than filled with generated claims. The app cannot establish whether the project's own documentation is accurate.

Overview refreshes when the watched content revision changes. Unchanged scans preserve reader position. Hidden overviews do not repeatedly re-read documents; Refresh retries a failed read.

Use **Ctrl+K** to find actions, projects, documents and files. Arrow keys select a result and Enter opens it. File previews offer Copy path. Project arrows save the list order independently of the last project opened.

The host records checks started through the app, with the source revision scanned at their start. It retains 20 results per project under local companion storage and flags later source changes or a failed source scan. This is not an immutable build identity or proof that source stayed unchanged during a check. Automated success does not establish appearance, enjoyment or live performance.

| Action | Use |
|---|---|
| Create / Open | New Blank/Meadow starter or trusted folder containing `package.json`. |
| Play / Check / Stop | Run current source, run headless checks, stop owned processes. |
| Dev log | Current build, priorities, design direction, history, source structure and status. |
| Changes | Filter by path/type, compare with a checkpoint and review/restore a file. The first matching change is selected automatically. |
| Files | Read-only paths, sizes, search and role hints. |
| Documents & guide | Document search, section jumps, text highlighting and source view. |
| Project info | Versions, read-only Git and optional Windows release creation. |

Tasks may prepare missing libraries using bundled Node/npm and require internet. Linked games load their own installed Vite. Native helpers follow the task's actual Vite/tsx dependencies and are cached by architecture and version, preserving existing native setups. Project commands run local code. Stop before switching projects; unrelated processes are left alone. [HOST](../HOST.md) explains delivery.

## Recovery


Save checkpoint captures scoped files; Compare with selects a baseline. Restore first preserves a recovery copy and rejects stale reviews. Pause editor writes before restoring. Select the Before restoring checkpoint to undo.

Storage: `%LOCALAPPDATA%/Emeris/companion`. These copies are separate from Git and player saves; no automatic retention cleanup exists.

Scope excludes linked paths, generated folders and known credentials; see `ProjectStore.cs` for the list. Other sensitive files are not automatically detected. Limits: **16 MiB/file, 128 MiB total, 12,000 files**. Oversized scans fail visibly. Previews cap at 512 KiB; text diffs at 1 MiB combined.

**Framework scope:** root `app/`, `shell/bundled/` and `retired/` outputs are excluded in recognised framework repositories. Ordinary game `app/` source stays included. Checkpoints still cover one source tree; preserve linked game/framework pairs before shared edits.

See [build commands](../README.md). Bundled `Emeris.exe --installation-check` verifies runtimes, starter creation and document persistence headlessly. Republish after guide edits.
