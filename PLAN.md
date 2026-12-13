# Emeris — working plan

## Next work

Waymark is the main game. Emeris is the main side project. Continue individual games on their own schedules. A game feature can ship independently of shared tools.

**[World Lab 5.1](ROADMAP.md#51-first-experiment) is ready for laptop review.** Keep the [five core concepts](ENGINE.md#the-basic-shape) unchanged. Generator belongs to tooling. Consider Relation for the core if practical use demonstrates a need. Constraint remains undecided.

1. How should creators switch between refining one result and changing the rules for future runs?
2. Which relationships are useful across different subjects, and what would a shared Relation make easier?
3. When regenerating, what can the creator keep and how do we handle conflicting choices?

**Review.** Try skipping the brief. Then describe a game, choose Room and scatter points. Return to the brief and change to World. Existing points should survive. Clear and scatter again to test the new scale.

**Acceptance.** Run `npm run world:check` independently. Use `npm run world:linked` to compare the optional region example with Asterion for seeds 1, 42 and 98765.

**Music Lab** uses instrument presets on pitched layers. Leave full instrument editing for later. The planned integration task is to choose and verify the saved Set used for Asterion’s title music.

**Installation check.** Both starters passed document creation, editing and reopening from a separate Windows folder with bundled runtimes and developer tools off PATH. A fresh machine still needs an interactive launch and playable build test.

On the laptop, check Piano Roll navigation, key previews and linked repeats against a familiar song. Review Architecture Lab, the compact project list, daily Dev log, dark title bar and document editor.

**Product direction.** Launch with a useful free version of Emeris. Keep the full stable suite free for commercial and personal use. Favour a single optional supporter tier at around $5–10 a month to fund continued development.

## Then

**Architecture Lab.** Evaluate the simulation map and checkpoint comparisons before extending [coverage](ROADMAP.md#77-architecture-lab) beyond src/sim. Check whether the view helps trace real changes.

Keep project workflows optional.

The [review](REVIEW.md) records the initial findings. Project identity, Set recovery and paired builds now have working implementations.

## Deferred

[Earlier publishing proposals](PUBLISHING.md) preserve the private browser trial, distribution ideas and provisional economics. Revisit them when there is a game ready for outside players.
