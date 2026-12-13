# EMERIS
### An independent game creation suite

## 1. Vision

Emeris is an independent game engine and integrated creative production environment designed for an era of increasingly capable artificial intelligence.

Its ambition is to enable individuals and small teams to create sophisticated, distinctive games without the enormous organisational and technical overhead traditionally associated with game development.

Emeris should eventually encompass much of the production process, from initial experimentation and procedural creation to artwork, music, simulation, gameplay development and distribution.

Emeris is designed for AI-assisted development and remains fully functional without AI.

The developer remains responsible for creative direction. The engine expands their capacity to realise it.

## 2. Foundational Principles

**Shared creative representation**

Wherever practical, humans and AI should operate on the same underlying data. A composition edited manually in the Music Lab should be equally accessible to a model working programmatically.

Neither method of interaction should be treated as secondary.

**Observability by design**

Engine systems should be readily inspectable. Their state, structure, capabilities and outputs should be accessible without requiring extensive reverse engineering.

Inspection, diagnostics, comparison and reproducibility should be foundational capabilities rather than retrospective additions.

**Documentation without prescription**

Emeris should regard documentation as essential infrastructure while remaining agnostic about development methodology.

Engine documentation should be comprehensive and maintained alongside the implementation. Project documentation should be flexible, accessible and easy to organise.

Living documentation systems, agent protocols and development methodologies may be provided as optional templates, but should never be mandatory architectural dependencies.

**Compounding productive capacity**

Every game developed with Emeris should present opportunities to improve the engine itself.

Reusable production capabilities should accumulate across projects, reducing the cost of subsequent experimentation and increasing the sophistication of what can be created.

**Creative independence**

Individual games should retain distinct artistic identities, mechanical philosophies and technical requirements. Emeris should enable variety rather than impose a recognisable engine aesthetic.

**AI-assisted by design, AI-independent by architecture**

Keep models outside the suite. No embedded assistants, provider SDKs, model calls or agent-specific runtime requirements.

**Local-first, offline-capable and creator-owned**

Creators control their project files. Once installed with its dependencies, the suite should support creating, editing, testing and exporting games offline without an account. Verify this on a disconnected machine before promising it publicly.

**Open to any development agent, dependent on none**

Expose readable formats, documented commands and headless checks to human developers and external tools alike. A creator can switch to an offline agent or work entirely by hand without migrating a project.

**Practical development**

Engine capabilities should generally emerge from genuine creative requirements. Ambition at the architectural level should be accompanied by disciplined, incremental implementation.

Avoid speculative abstractions, unnecessary rewrites and feature development without meaningful applications.

---

## 3. Phase I — Engine Consolidation

*Establish a robust foundation for substantially expanding Emeris.*

### 3.1 Architectural review

- Review existing engine systems, game implementations and development tools.
- Identify duplicated functionality and inappropriate dependencies.
- Clarify ownership of shared and project-specific systems.
- Identify architectural limitations that could obstruct future development.
- Establish clear extension points for additional creative tooling.
- Preserve functioning games throughout architectural improvements.

### 3.2 Project architecture

Develop a coherent project structure supporting multiple independent games within Emeris.

Establish conventions for project metadata, assets, configuration, saves, documentation, build settings and development tools.

Projects should be independently portable wherever practical. Creating a new game should not require substantial changes to the engine itself.

### 3.3 Engine and application identity

Dev tools leads with daily file activity and local checkpoints. Keep Git optional for version context. Pair a dark Windows title bar with the white Emeris mark for the taskbar and window icons.

Continue developing the existing Emeris desktop application as the central environment for accessing games and production tools.

Establish a shared visual language encompassing typography, controls, panels, navigation, inspectors, timelines, notifications and other common interface elements.

Maintain the understated, distinctive visual identity already established by the application and Music Lab.

### 3.4 Documentation infrastructure

Introduce a flexible documentation environment supporting engine-level and project-level material.

Initial capabilities should include:

- Markdown and ordinary file-based documentation.
- Project-linked documentation browsing and editing.
- Search and straightforward navigation.
- Programmatic accessibility.
- Optional documentation and workflow templates.
- Clear separation between engine requirements and development recommendations.

Documentation should remain accessible outside the Emeris application.

Avoid inventing a proprietary documentation format unless a compelling requirement emerges.

### 3.5 Shared resource architecture

Use a project-local identifier and content revision to check the resource a creator selected. Music Sets and documents share this check. Each tool owns its format, validation, previews and recovery.

Extend shared support for dependency tracking and hot reloading when more than one tool needs the same behaviour.

Resources should remain understandable and accessible to external tools and AI development environments.

**Phase outcome:** Emeris has a coherent architectural foundation capable of supporting a much larger production ecosystem without requiring continual restructuring.

---

## 4. Phase II — Music Lab & Audio Production

Music Lab already supports composing, arranging and revising Asterion’s soundtrack. Keep using it. Fix reliability issues as they arise and let recurring frustrations during composition guide small improvements.

The remaining priority is getting the intended music into the game. Let the creator choose which saved Set becomes Asterion’s title score, record that choice with the build and verify playback against the selected arrangement.

Revisit instrument design, version comparison, audio export and adaptive playback when a soundtrack needs them. World Lab can proceed independently.

---

## 5. Phase III — World Lab

*World Lab is where creators explore alternatives for the content and systems that make up a game.*

Start with the creator's intentions. Offer a quiet, optional brief for an empty workspace. As game content arrives, show the material and its relevant controls. Keep construction tools available on demand.

### 5.1 First experiment

Try a local draft with a name, idea, scale, camera, play mode and genre. Existing games should eventually open straight into their content.

Explore three operations together. Distribute points, use a continuous field to influence placement and connect points under different rules. A point could become a room, a settlement or a resource. Keep those meanings with the game.

Keep manual choices stable when varying a seed. Allow comparison with a reference at the same position and scale. Connections are an experiment in expressing relationships. Evaluate their usefulness before considering a new core concept.

The authored reward table and Asterion region preview remain optional examples. World Lab can work without a runtime World object. General software generation and visual programming are outside its scope.

### 5.2 Exploring variations

Make it easy to browse alternatives, compare two runs, adjust a setting and regenerate. Let the subject determine how results appear. A map might need overlays and zoom, while an item collection might need sortable cards. Specialist editors such as Music Lab retain their own workflows.

### 5.3 Evaluating results

Run generators headlessly across many seeds. Measure repetition, variation and performance. Let projects supply checks that make sense for their outputs, such as reachability or the frequency of particular item combinations. Make interesting cases easy to reopen and inspect.

### 5.4 Creative direction

Distinguish changing one result from changing the rules for future results. Let creators try small variations against a favourite, see what changed and return to the earlier version.

### 5.5 Preserving decisions

Explore keeping selected properties or parts while regenerating the rest. For example, retain an item's unusual effect while varying its other properties. Show what the generator can preserve and flag incompatible choices. Distinguish a saved result from the recipe for recreating it, especially when generator versions change.

**Phase outcome.** A creator can explore, compare, refine and keep generated material across substantially different subjects using the same underlying tools.

---

## 6. Phase IV — Visual Lab

*Establish an integrated environment for developing and refining the visual identity of games.*

Visual Lab should initially concentrate on artistic composition and rendering rather than attempting to replace general-purpose image editing or 3D modelling software.

### 6.1 Scene composition

Create representative scenes in which assets, materials, environmental elements and visual effects can be inspected together.

Support configurable cameras, backgrounds, lighting conditions and scene presets.

Provide rapid movement between isolated asset inspection and contextual evaluation.

### 6.2 Materials and palettes

Develop tools for inspecting and manipulating materials, colour relationships, texture parameters and surface characteristics.

Support project palettes, reusable material definitions and visual variations.

### 6.3 Lighting and atmosphere

Provide interactive controls for:

- Directional and ambient lighting.
- Shadows and contrast.
- Fog and atmospheric scattering.
- Colour grading and exposure.
- Time of day and environmental conditions.
- Water and reflective surfaces.

Changes should be visible immediately wherever practical.

### 6.4 Asset management and refinement

Develop a capable asset browser with contextual previews, metadata, filtering and variant comparison.

Support the inspection of asset dimensions, rendering properties, animation states and project usage.

Integrate external asset creation tools where useful rather than unnecessarily reproducing their capabilities.

### 6.5 Visual comparison

Make it easy to compare alternative artistic treatments under equivalent conditions.

Preserve camera positions, scene configurations and relevant rendering parameters during comparisons.

Allow models to examine both the visual result and the underlying changes that produced it.

### 6.6 Visual effects and animation

Develop environments for experimenting with particles, environmental animation, movement, transitions and gameplay feedback.

Prioritise the expressive quality of effects, including their timing, weight, readability and relationship to sound.

**Phase outcome:** Emeris provides an integrated environment for establishing, refining and consistently reproducing sophisticated game aesthetics.

---

## 7. Phase V — Inspection, Diagnostics & Simulation

*Make Emeris exceptionally transparent to developers and AI systems.*

### 7.1 Runtime inspection

Establish consistent mechanisms for inspecting running games.

Expose relevant information about entities, world state, resources, active systems, rendering conditions and performance.

Provide game-specific extensions where generic inspection is insufficient.

### 7.2 Diagnostic reports

Develop accessible, structured reports that capture relevant information about the current state of a game.

Reports should be capable of including screenshots, active configuration, recent events, performance information and relevant runtime state.

Developers should be able to capture useful diagnostic information with minimal interruption to playtesting.

### 7.3 Reproducibility

Expand support for deterministic simulations, reproducible seeds, state snapshots and controlled test scenarios where technically appropriate.

Make it straightforward to reproduce reported problems and compare behaviour before and after changes.

### 7.4 Headless execution

Provide shared facilities for running appropriate game systems without a graphical interface.

Support accelerated simulations, automated testing and batch execution.

Avoid requiring individual games to reinvent testing infrastructure unnecessarily.

### 7.5 Simulation Lab

Develop a dedicated environment for configuring and evaluating simulations.

Potential capabilities include:

- Automated campaign and scenario testing.
- Difficulty and progression analysis.
- AI behaviour evaluation.
- Economy and resource simulation.
- Procedural generation validation.
- Comparative testing across configurations.
- Performance and stability analysis.

Simulation outputs should support both human interpretation and programmatic analysis.

### 7.6 Regression detection

Establish practical mechanisms for detecting unintended changes in gameplay, generation, performance and visual output.

Prioritise meaningful regressions over excessive testing of implementation details.

**Phase outcome:** Emeris substantially reduces the amount of guesswork involved in developing, debugging and balancing games.

---

### 7.7 Architecture Lab

Build on the Dev log and source atlas. A director should be able to follow a visible change in a game back to the code, decisions and tests that explain it.

Start with a clustered constellation of modules, coloured by subsystem. Reveal dependencies on selection so the whole project stays legible. Follow a connection in either direction, inspect a file's history and jump to a function definition. Keep a searchable list alongside the map.

Compare dated local snapshots with stable positions, even between Git releases. Highlight new dependencies, cycles, rapid growth and changes in coupling. Check boundaries only where a project has declared them. Treat line counts as clues for investigation. A large file may be a coherent, well-tested unit.

Connect code to relevant documents, stale links, test coverage and simulation results when evidence exists. Show the source revision and distinguish missing information from failed checks. Keep the underlying information available to external tools.

The first proof is a real refactor. Trace the affected callers, inspect the before and after structures, then open the corresponding test result without leaving the project.

---

## 8. Phase VI — Expanded Game Production

*Extend the engine into additional areas of game development as demonstrated requirements emerge.*

### 8.1 Interface Lab

Develop shared facilities for composing and refining game interfaces.

Explore reusable components, layout systems, typography, responsive behaviour, interaction states and contextual previews.

Support distinctive project-specific interface identities.

### 8.2 Gameplay systems

Identify recurring mechanical requirements across Emeris games and develop reusable systems where appropriate.

Potential areas include input, movement, navigation, combat, inventories, interaction, state management, progression and resource economies.

Do not impose shared gameplay abstractions where they would constrain individual game designs.

### 8.3 Behaviour and ecology

Explore reusable systems for agent behaviour, environmental interaction, creature populations, ecological relationships and emergent simulation.

Develop these capabilities through the actual requirements of games such as Meadow, Bloom and Asterion.

### 8.4 Scene and scenario development

Expand facilities for assembling representative gameplay scenarios.

Enable developers to rapidly construct, inspect and test encounters, environments, mechanical interactions and sequences without repeatedly playing through unrelated content.

### 8.5 Production and distribution

Develop reliable project-level workflows for building, packaging, versioning and distributing completed games.

Introduce useful release diagnostics and project health information.

Reduce the amount of manual work required to move from development to a distributable product.

**Phase outcome:** Emeris becomes an increasingly complete game production environment rather than merely a collection of creative tools.

---

## 9. Phase VII — The Mature Emeris Ecosystem

*Consolidate the long-term potential of the engine without sacrificing its independence or accessibility.*

### 9.1 Extensibility

Allow additional production tools and engine systems to be introduced through clearly defined interfaces.

Labs should be independently maintainable and should not require unnecessary modification of unrelated systems.

### 9.2 External accessibility

Maintain straightforward access to Emeris projects through ordinary development environments and external tools.

Where valuable, provide documented command-line interfaces and structured programmatic access.

A developer should not be forced to operate exclusively through the Emeris graphical application.

### 9.3 Optional development methodologies

Offer first-party templates demonstrating effective approaches to AI-assisted game development.

These might encompass living documentation, iterative development, creative direction, automated testing and project organisation.

They should serve as useful starting points, not mandatory rules.

### 9.4 Portability and distribution strategy

Keep the full stable Emeris suite free, including for creators who sell their games. The preferred funding model is a single voluntary supporter tier at around $5–10 a month. Possible perks include early access to experimental builds, a vote on priorities and an optional credit.

Test installation, project portability and the first creative session on clean machines throughout development. Before release, verify that an outside developer can install, create, reopen, update and recover a project using only the supplied documentation.

Revisit the suggested price and perks after trials with outside creators. The earlier game publishing proposal is separate.

### 9.5 Long-term research

Maintain space for experimentation with emerging AI capabilities, novel creative interfaces, procedural systems and alternative forms of game production.

Experiment with new agents outside Emeris using the same project files and commands as a human developer.

Emeris should be capable of benefiting from future advances without requiring fundamental redesign.

---

## 10. Development Methodology

Emeris should be developed incrementally through relatively short, focused development sessions.

Large architectural ambitions should be decomposed into bounded improvements that can be inspected, tested and evaluated independently.

Development priorities should balance three objectives:

1. Improving the quality of existing games.
2. Expanding the reusable capabilities of Emeris.
3. Reducing friction in the creative and technical development process.

New capabilities should generally be demonstrated within at least one real project before being treated as mature engine systems.

The quality of the tools themselves matters. A production environment should be pleasurable to use, aesthetically coherent, responsive and intelligible.

Avoid measuring progress primarily through feature count, code volume or the number of available Labs.

A small number of exceptionally capable systems is preferable to a large collection of immature tools.

## 11. Immediate Development Programme

The initial programme should concentrate on the following:

1. Conduct a comprehensive architectural review of Emeris.
2. Establish engine, project, resource and tooling boundaries.
3. Consolidate shared application components and visual conventions.
4. Introduce flexible documentation infrastructure and optional workflow templates.
5. Keep composing in Music Lab and verify soundtrack selection in Asterion.
6. Establish shared inspection and diagnostic foundations.
7. Develop World Lab through independent experiments and test their usefulness in games.
8. Begin Visual Lab through practical environmental and artistic refinement.
9. Continue developing individual games throughout the programme.

These priorities are not strict sequential dependencies. Work should move naturally between engine development and creative production wherever doing so generates meaningful progress.

## 12. Long-Term Measure of Success

Emeris succeeds if each successive game becomes easier to develop, more ambitious in scope and more sophisticated in execution.

Its value should accumulate through reusable technology, creative tooling, established knowledge and increasingly effective collaboration between human developers and artificial intelligence.

The ultimate ambition is not simply to build games more quickly.

It is to expand the range and quality of creative work that an independent developer is capable of undertaking.
