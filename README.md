# Emeris

Emeris combines a TypeScript game framework, Windows development tools, Music Lab and experimental World Lab.

## Current state

Meadow runs independently. Music, Listen, region previews and linked checks require Asterion in `../games/asterion`. [Version](package.json).

Open [Open Emeris.cmd](Open%20Emeris.cmd) or run `npm run hub`. **Games** opens current source with Play. **Music Lab** edits tracks and **Listen** plays the soundtrack. **Dev tools** opens the separately built companion for project files, checks and recovery.

**World Lab** keeps one optional brief per browser. Click the canvas to mark places. **Layout tools** reveals generation, connections and examples. Scale sets the initial point count. Canvas experiments last until reload.

## Where to start

For ordinary work read [the current plan](PLAN.md) and the relevant guide. The roadmap, review and earlier proposals are background references.

| Need | Owner |
|---|---|
| Current work and acceptance criteria | [Working plan](PLAN.md) |
| Long-term direction | [Roadmap](ROADMAP.md) |
| Runtime boundaries and source routes | [Engine](ENGINE.md) |
| Findings and evidence from the first review | [Architecture review](REVIEW.md) |
| Arrange, save and listen | [Music Lab](MUSIC.md) |
| Launch, pinned editions and delivery | [Host](HOST.md) |
| Dev log, source atlas, Markdown editor and recovery | [Dev tools](companion/README.md) |
| Starter archives | [Assembly](scaffolding/README.md) |

## Commands

Run here. Initial setup: `npm install`.

| Command | Result |
|---|---|
| `npm run dev` | Open the meadow. |
| `npx tsc --noEmit` / `npm run smoke` | Check src / run headless regression checks. |
| `npm run lab:check` | Type-check the hub, Labs and linked adapters. |
| `npm run world:check` / `npm run world:linked` | Test canvas / verify Asterion example. |
| `npm run docs:check` / `npm run docs:test` | Audit Emeris documentation / test the checker. |
| `npm run build` | Production web files in `dist`. |
| `npm run shell:build` | Development game window; requires .NET SDK. |
| `npm run runtimes:prepare` / `npm run shell:bundle` | Runtime caches / standalone player host. |
| `npm run companion:build` | Templates and Windows app. |
| `npm run companion:check` | Publish app, then run native/UI checks; creates outputs. |
| `npm run pack:templates` | Starter archives; [assembly notes](scaffolding/README.md). |

## Meadow controls

Space changes style; P/R snapshots/restores; N changes seed. Development: K pauses, period steps, Shift+N restarts the seed; Inspect copies read-only evidence.

Appearance hot reload retains state. Behaviour edits restart it; resize changes only the view. Snapshots disappear on full reload.

## Documentation

Edit the owning page and link to it elsewhere. Keep decisions in the plan until delivered, stable behaviour in the guides and completed milestones in local history. The [shipped guide](companion/guide.md) travels with Dev tools. Starter documents describe their generated projects.

Run `npm run docs:check` after documentation changes. [The checker](scripts/docs-check.mjs) owns word targets and ceilings. Targets warn, ceilings fail. Add an owner when a document covers genuinely separate work. Private working notes are optional. Games can use any file layout and workflow.
