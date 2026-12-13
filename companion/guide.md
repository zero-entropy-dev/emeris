# Emeris guide

The arrows reorder Projects. New projects appear last. Emeris reopens your last project.

## Dev log

Each bar counts distinct files touched that day. Hover to preview, select to pin, then open current files. Timestamps estimate activity while closed and can miss earlier edits. Since checkpoint compares with your selected checkpoint. Git details live in Project info.

Atlas tiles show file size. Gold edges mark changes. Select to read source.

**Architecture Lab** compares src/sim TypeScript checkpoints and working files. Select a module, follow imports (blue) or dependants (gold), then choose a function to highlight its definition.

Read the current build, design direction and next priorities directly from the project's README, design and roadmap. Each excerpt links to its source heading. Missing sections are identified; no summary or completion score is invented. The project documents can themselves be outdated.

The source map shows scoped folders, sizes and changes. Click an area or key file to inspect it. Review changed files against a checkpoint, inspect the available project commands, or run Play/Check.

Check results record the source revision scanned at their start; later edits and scan errors affect freshness. Results do not prove visuals, enjoyment or that source stayed unchanged during the task.

| Action | Purpose |
|---|---|
| Play / Check | Try current source / run its automated tests. |
| Dev log | Current build, priorities, design direction, source map and checks. |
| Ctrl+K | Find actions, projects, documents and files. Arrows select, Enter opens. |
| Changes | Filter changes, compare with a checkpoint and restore reviewed files. |
| Files | Search code/assets by path, role or size. |
| Documents & guide | Edit project Markdown or read the bundled guides. |
| Project info | Versions and optional Windows release creation. |

## Documents

Type to filter paths. Press Enter to search text. Choose **New document** for a blank file or optional template. Enter a relative path such as notes/ideas.md. Use **Edit** for existing Markdown. Ctrl+S saves. If another editor changed the file, save a copy or reload. Text search and editing support UTF-8 files up to 512 KiB.

## Source and sharing

Checkpoints protect scoped source, not Git history or player progress. Pause editor writes before restoring; a recovery checkpoint preserves the previous files. Linked framework files are outside the project's checkpoint. Keep independent backups. Framework-generated app/player outputs are excluded; ordinary game app source stays included.

To share a Windows release, send its complete folder. The player launches the named executable without development tools. Browser publishing is planned. Project versions show provenance, not automatic updates or compatibility guarantees.
