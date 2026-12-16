# Emeris

## 1. Vision

**Strategic direction and founding philosophy · 14 December 2026**

Emeris is a modular creative ecosystem. It began with games. Composing a piece of music, making an illustration, growing a landscape or exploring a simulation are equally good reasons to open it. The game engine is one part of the suite.

**Designed for an age of AI, without being dependent on AI.**

One person directs and develops Emeris. Creators own their work and decide how to make it. The ambition is for one author to support an unlimited range of creative work while keeping the tools coherent, responsive and a pleasure to use.

**One author. Unlimited creators. Scale the work, not the organisation.**

The [working plan](PLAN.md) sets the order of work.

## 2. Foundational Principles

### 2.1 Independent tools

Each module should do something worthwhile on its own. A musician should be able to open Music Lab, compose, save and export a track without learning how Emeris represents a game. A game designer can later use that same composition to drive a scene. Keep the connection optional and the score editable.

Give the tools a shared visual language and consistent controls. Use documented formats and reliable exports so work can travel between modules and into other software.

### 2.2 Creative independence

Every creative task should be possible by hand. Emeris imposes no AI subscription, credit system or usage limits. Keep the suite independent of model providers, embedded assistants and model calls. Creators may use any external tools they choose.

Design for someone working offline with a powerful personal agent. Both should be able to inspect a composition, change a phrase, hear the result and undo the edit. Give them access to the same underlying notes, instruments and arrangement. Preserve those sources when exporting audio.

Make project folders intelligible, creative state inspectable and diagnostics specific enough to explain a failed change. Document commands and provide headless checks where useful. Keep project workflows optional.

### 2.3 Local ownership

Require neither an account nor a cloud connection. Once installed with its dependencies, the suite should support creation, editing, testing, recovery and export offline. Verify this on a disconnected machine before promising it publicly.

### 2.4 Learning through exploration

Let curiosity lead. Change the bend of a Moonflower stem and see it move immediately. Inspect how the curve works, try another shape, then restore the favourite. Make the first change easy and leave the deeper controls within reach.

That loop should serve a professional refining a drawing and a child discovering how curves work. A dedicated educational product is outside the current plan.

### 2.5 New instruments

Leave room for creators to invent their own instruments and modules, by hand or with an external agent. Start with a real instrument someone wants to build. Let repeated needs reveal which connections to support before designing a general extension system.

---

## 3. Observatory and the desktop app

### 3.1 Observatory

The central hub opens each project directly in the Waymark dev log interface. Keep playback, code growth, the interactive script atlas, source browsing and daily notes together. Put plans, roadmaps and dated research alongside the log.

The calendar counts a day once if it has notes, a commit or a change observed by Dev tools. Striped days have only file dates. Those can reflect copying or later edits. A blank day means evidence is missing. Multi-day notes appear on their start date. Undated notes stay with the working files.

While a log is open, retain file dates and project-relative names in the local Observatory cache. Keep estimates separate from recorded days. The atlas opens current source, even when the chart shows historical sizes. Add local checkpoints between Git releases so experiments can be compared without committing.

Read only the sources chosen for each project. Keep project documents authoritative. A project with no Git history or Emeris runtime should still be useful here.

### 3.2 Dev tools

Keep the existing tools for project creation, launching, document editing, checkpoints, recovery and packaging. Retire the Architecture Lab dialog once Observatory can trace a real change across files and reproduce the existing comparisons. Review other overlap after using both.

### 3.3 Shared resources

Use project-local identifiers and content revisions to verify selected resources. Each tool owns its formats, validation, previews and recovery. Keep files accessible to external editors.

---

## 4. Music Lab

Support composition and sound design in one place. Start sound design with a single effect a game needs. Shape it, audition it in context, save the editable source and export a WAV.

For standalone composition, try opening a blank song without a linked game and exporting a mix another engine can play. Add stems, instrument editing or adaptive playback as projects need them. For native integration, verify that Asterion plays the selected saved Set as its title music.

---

## 5. World Lab

Build, run and change a world in the same view. Let the creator start from a discovery, their own construction or something brought in. Keep behaviour available to existing creations. Let the surrounding atmosphere recede as the world takes shape.

### 5.1 Worlds and regions

An [authored world](WORLD.md) can stand alone. A game should eventually be able to draw on several independent worlds, or reuse one definition for several runs. The game decides how those spaces connect and what carries between them. Keep the definition, each run's changing state and the view distinct. Wait for a concrete use before building that integration.

A world establishes space and its overall appearance. Introduce things directly into it. Regions are optional, overlapping answers to “where?” A tree can stand in two territories or neither. Moving a territory leaves the tree in place unless the creator explicitly connects them.

Before offering a world capability on a region, identify the creative decision it enables there. A use may need a gradual transition or a precise boundary. Let that use decide. Keep workspace guides independent of authored appearance.

Meadow remains the reference world. The Moonflower example is a possible study of shared artwork and individual entities.

Let creators start blank, duplicate an identity with independently editable artwork or bring in an asset. A director can also brief an external coding agent to create or revise the same project files directly. Keep the whole game authorable by hand.

Preserve the editable source. A procedural drawing can expose parameters, a sprite can expose pixels and frames, and custom drawing code can expose controls chosen by its author. Importing a flat image alone gives no information about individual petals.

### 5.2 Variations

Let creators change one result or change the rule that produced it. Compare two runs from the same starting point. Preserve selected details when regenerating and flag conflicts. Keep the saved result distinct from its recipe so it survives generator changes.

Run checks across seeds when useful. Make interesting cases easy to reopen, from an unreachable room to an unusual item combination.

---

## 6. Visual Lab

If artwork revision warrants a dedicated tool, refine a drawing in isolation and see the result at game scale. Compare versions in the same light, with the same camera and surroundings.

Keep artwork, animation, effects and interface design together. Let creators preview the states and transitions that matter in play. Preserve editable originals, show where an asset is used and work with external art tools.

---

## 7. Simulation and diagnostics

Run experiments where the question arises. World Lab can replay a scene from the same seed or snapshot and compare how two rules affect it. Games can run their own headless tests for balance, performance and regressions. Observatory can show recorded results alongside the relevant changes.

Keep enough context to reproduce a problem, including configuration, recent events and relevant state. Distinguish an unrun check from a failed one.

---

## 8. Engine and production

Keep the engine small. Let games own their mechanics and rendering. Extend shared support for input, simulation and other runtime needs when real projects demonstrate the benefit.

Make it straightforward to build, test and package a game. Verify that the build contains the intended assets and can run away from the development machine.

---

## 9. Distribution

Keep Emeris proprietary and independently authored. Its author sets the official roadmap. Creators can collaborate by sharing projects, instruments and assets through documented formats. They retain ownership of what they make.

Keep the full stable suite free, including for commercial work. The preferred funding model is a voluntary supporter tier around $5–10 a month. Possible perks include early access to experimental builds and an optional credit. Supporters can offer feedback. Funding confers no control over development decisions.

Test installation, project portability and the first creative session on clean machines throughout development. Before release, verify that an outside developer can install, create, reopen, update and recover a project using only the supplied documentation.

Revisit the suggested price and perks after trials with outside creators. The earlier game publishing proposal is separate.

---

## 10. How to decide what comes next

Asterion leads the [current work](PLAN.md). Music Lab grew from composing, comparing and revising a real score. Give World Lab the same opportunity through actual work on places, journeys and discoveries. A useful game-specific solution can stay in the game. Generalise when another use shows what genuinely transfers.

Start with a creative task someone is trying to finish. Try the smallest useful change in an existing tool. Watch someone use it, save the result and pick it up again later. Give a capability its own workspace only when that makes the task easier.

Judge Emeris by the work people can finish, revise and carry into their next project.
