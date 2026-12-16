# Emeris

Emeris is a modular creative ecosystem with a TypeScript game engine. See the [founding principles](ROADMAP.md#2-foundational-principles).

## Current state

World creation runs independently. Music, Listen, region previews and linked checks require Asterion in `../games/asterion`. [Version](package.json).

Launch [Open Emeris.cmd](Open%20Emeris.cmd) or `npm run hub`. **Games** plays current source. **Dev tools** opens the Windows companion for project files, checks and recovery.

**Observatory** (`npm run hub -- observatory`) shows live dev logs and current source. [Activity](ROADMAP.md#31-observatory) separates recorded days from file-date estimates.

**[World Lab](WORLD.md)** opens on continuous space. Grow or trace overlapping regions. Landscape remains in the world menu. [Meadow](ENGINE.md#editing-the-meadow) retains **Brief & layout** and the [visualiser](MUSIC.md#visualiser).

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
| `npm run world:check` / `npm run world:linked` | Test World Lab / verify linked examples. |
| `npm run docs:check` / `npm run docs:test` | Audit Emeris documentation / test the checker. |
| `npm run build` | Production web files in `dist`. |
| `npm run shell:build` | Development game window; requires .NET SDK. |
| `npm run runtimes:prepare` / `npm run shell:bundle` | Runtime caches / standalone player host. |
| `npm run companion:build` | Templates and Windows app. |
| `npm run companion:check` | Publish app, then run native/UI checks; creates outputs. |
| `npm run pack:templates` | Starter archives; [assembly notes](scaffolding/README.md). |

## Standalone Meadow controls

Space changes style; P/R snapshots/restores; N changes seed. Development: K pauses, period steps, Shift+N restarts the seed; Inspect copies read-only evidence.

Appearance hot reload retains state. Behaviour edits restart it; resize changes only the view. Snapshots disappear on full reload.

## Documentation

Edit the owning page and link to it elsewhere. Keep decisions in the plan until delivered, stable behaviour in the guides and completed milestones in local history. The [shipped guide](companion/guide.md) travels with Dev tools. Starter documents describe their generated projects.

Run `npm run docs:check` after documentation changes. [The checker](scripts/docs-check.mjs) owns word targets and ceilings. Targets warn, ceilings fail. Add an owner when a document covers genuinely separate work. Private working notes are optional. Games can use any file layout and workflow.
