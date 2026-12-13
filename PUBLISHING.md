# Earlier publishing proposals

November 2026 reference only. [PLAN](PLAN.md) owns current work. The Asterion combat experiments describe an earlier version.

## Publishing aim

A curated home for distinctive, experimental and slightly weird indie games: develop, publish, find players, receive useful feedback and eventually earn money. Auteur developers are the primary creators; collaboration is optional. Use external coding agents, with the local app providing development support.

Emeris is not a conventional storefront or Steam competitor. Its value is curated taste, instant browser play, creator identity, close player relationships and version-aware development. Make the development journey interesting to players; compete on that experience rather than catalogue size, infrastructure or fees. Transactions should support it.

Creators retain ownership and may release on Steam or elsewhere. They should eventually be able to earn directly through Emeris without an external store.

## Earlier Asterion backlog

Iterate directly in the game's source project. A long agent run can develop a whole design idea there. The director opens Emeris, selects Asterion and uses Play for the latest work.

| Priority | Deliver | Acceptance |
|---|---|---|
| Bring encounter starts into Asterion | Incorporate the tested relic-guard and Warden starts into the game's development controls. Ordinary class selection starts a full act. | From Emeris → Asterion → Play, the director can start normally or choose an encounter and retry it with the same fighter and loadout. Verify captures against the current simulation. |
| Explore one design idea end to end | Pick a question from the game's roadmap and iterate in the same project. Preserve a checkpoint when recovery matters. Pin a playable build when there is a specific comparison or distribution need. | The current game opens through its usual Play action. The handoff describes what changed, where to experience it and which checks passed. |
| Automate paired recovery | Capture the scoped game/framework pair, dependency locks and build inputs. Attach their identity to the playable edition. | Restore into a fresh directory and rebuild using the locked dependencies. Distinguish source provenance from the existing digest of delivered files. |
| Rehearse private browser delivery | Serve a fixed edition and a switchable private link, and associate a player report with its edition. | An interrupted update preserves the working link. A report still resolves to its original build after promotion or rollback. |

The first experiment used recorded runs with seed 17 and six class/encounter combinations. The source change remains separate from the main Asterion project. [HOST](HOST.md) owns local edition commands.

## Publishing sequence

Alpha began 14 November 2026. The framework, local app and Windows folder delivery work; hosted publishing, community and commerce are planned. The 18 November app correction replaces the rejected manual focus/tasks/notebook/brief workflow with a read-only overview of the actual project: sourced build/design/priority excerpts, source structure, files, commands, changes and checks. The classic Emeris logo and blue/green colours are retained. [App guide](companion/README.md) owns behaviour and recovery limits.

The usefulness gate is whether the director can quickly understand the current project and navigate to the relevant source, changes or action. Remaining acceptance is director review of content usefulness and laptop legibility. Headless checks verify extraction, navigation and reporting contracts, not visual appeal.

| Pass | Work | Proof |
|---|---|---|
| **A — Asterion first** | Improve the existing slice through its own roadmap. | Worth inviting someone to play. |
| **B — Browser play** | One private Asterion build, clear loading, user-initiated fullscreen, focus/pause, input, audio, performance and save checks. Measure first/repeat load. | An unfamiliar player opens a link, enjoys it, gives useful feedback and returns for another version. No catalogue/accounts needed. |
| **C — Repeatable publishing** | App upload progress, build identity, share links, private/unlisted tests, fixed releases, explicit promotion/withdrawal and version-linked feedback. | Updates and failed uploads do not break existing playable links. |
| **D — Curated collection** | A handful of games with clips/screenshots, premises, controls, tags, development status and focused feedback/reporting. Invite players directly. | People try several games, respond usefully and return after updates. |
| **E — Community** | Creator pages, following, updates, conversations and ratings informed by use. Distinguish prototypes from finished releases; start with qualitative feedback. Moderate before broad submissions. | Sustained engagement improves games while preserving the collection's character. |
| **F — Income and growth** | Only after repeatable publishing and sustained engagement, investigate support and paid releases. Consider desktop discovery, loading tools, deliberate updates and optional paid creator tools when demanded. | Creator value and real operating economics support a sustainable business. |

The immediate run takes a private slice through A–C. The collection, community and income stages depend on observed player use. Passes B–D are non-commercial.

## Provisional creator economy

The goal is a sustainable independent business providing its founder meaningful income, beyond donations or hosting-cost recovery. Help unusual games find audiences and improve through participation, with Emeris earning a reasonable share of the value it creates.

Explore complementary options after the community proof:

- **Voluntary support:** tips or financial support for developers.
- **Pay what you want:** free access with optional contributions.
- **Paid releases:** optional charges for finished games/specific releases, potentially with free demos.

Commission is provisional: **10–20%, with 15% as the working assumption**. Support and purchases may warrant different rates. Validate actual volumes, creator willingness, payment/payout fees, refunds, fraud losses, hosting and operating costs; a percentage alone does not ensure viable income.

No payments, subscriptions, storefront features or commercial infrastructure now. After the engagement gate, evaluate providers, payouts, refunds, taxes, fraud, fees and legal responsibilities before implementation. AI assistance can reduce effort, not regulatory obligations or business accountability. Providers and terms remain undecided.

## Publishing boundaries

- No embedded AI companion, compulsory AI provider, compulsory subscriptions, paid visibility or exclusivity. Optional paid tools require genuine demand. Preserve discovery and creative independence.
- Keep projects as ordinary files, local development and standalone delivery available. Multiplayer/collaborative editing/platform economies are optional.
- Optimise time to meaningful play, not an arbitrary file-size ceiling. Sprites, textures, models and recorded audio are welcome; use caching/compression/progressive loading when needed.
- Isolate third-party game origins/storage and keep them away from authoring privileges. Establish upload limits, reporting and removal controls before public submissions.
- Grow shared framework features from actual game needs; keep Asterion's renderer/gameplay local. No speculative editor or native renderer rewrite.
