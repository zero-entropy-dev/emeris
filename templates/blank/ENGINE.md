# Your Emeris starter

Replace the example landmarks, wanderers and appearance with your game. Use any editor or coding agent; [README](README.md) lists commands.

**World** stores serializable state. **Entities** have an **Identity**, position and local data. Identities hold behaviours. **Style/Marks** present the result; **Intent** supplies game-specific input to `step`.

Keep simulation separate from browser/renderer APIs for headless testing. Fixed steps and stored world RNG make it repeatable. Presentation reads state and uses separate randomness; camera/viewport stay in the host. The examples put ongoing world work in identity behaviours, leaving shared stepping small.

| Work | Source |
|---|---|
| Entity/RNG/JSON helpers | `src/sim/spine.ts` |
| Your state and behaviour | `src/sim/world.ts`, `identity.ts`, `registry.ts`, `step.ts` |
| Your presentation/host | `src/style.ts`, `draw.ts`, `main.ts` |
| Launch and checks | `scripts/` |

Appearance hot reload retains state; behaviour edits restart it. JSON snapshots are exact same-build data; persistent saves need game-owned validation/migration. This starter copies its framework baseline, so upgrades are deliberate. Preserve working source and check updates. New systems can stay local; sprites, textures, models and procedural art are welcome.
