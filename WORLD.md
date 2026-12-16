# World Lab

**New World** opens unbounded [space](src/lab/world/creation/space.ts) with a solid background. Older worlds retain texture controls. Alt-drag to pan, scroll to zoom. Home returns to zero. G toggles the grid. Guides and camera stay local.

Regions are optional. **+ Region** starts tracing an outline. Choose **Grow** to generate one instead. Scroll while dragging to vary irregularity. Files preserve up to 16 independent outlines and retain older appearance edits.

Click repeatedly to cycle overlaps. Drag inside to move, corners to resize. Shift preserves proportions. Edit centre (X, Y) and size (W, H) for precision. F centres a selection. Click empty space to inspect the world.

## Landscape

Choose **Landscape** under the world name. **Generate** changes terrain while retaining brush marks, light and scale.

- **Space**. Drag to orbit, shift-drag to move, scroll to zoom or travel with WASD.
- **Terrain**. Drag to raise or lower ground. Brush controls radius. **Flatten** clears relief and brush marks. Undo restores both.
- **Light**. Drag to move the sun or adjust direction, elevation, intensity and colour. Right-drag to look around while lighting or sculpting.

Return via the top left arrow to start fresh or load files. Edits save locally when storage allows. **Save as** writes a portable world file. Undo retains 32 edits.

The [landscape](src/lab/world/land/ground.ts) repeats every 512 samples of 2–8 metres each. Scale stretches brush footprints too. The [renderer](src/lab/world/land/render.ts) needs WebGL 2.

## Earlier worlds

**Load** recognises [drawings](src/lab/world/creation/open-world.ts), Atlas, Resonance and [Meadow](ENGINE.md#editing-the-meadow) files. Each retains its own controls. The Meadow card in Games still opens its editor.

In Atlas, choose **Land** or **Water**, adjust **Size** and paint. **Random terrain** keeps brush marks. **More tools** reveals editing, playback and file controls. **Back to map** ends any running preview.

## Two experiments

**Atlas.** In a populated draft, drag a harbour inland and select **World → Regenerate**. Where do its orchards go? Open **Kinds → Orchards → Show fit**. Mint areas meet the zone, gap and relationship rules for another orchard. **Play** lets sails steer towards harbours.

**Resonance.** Switch sound on and play. Click a node to strike it. Reset, drag a clock right to delay it and up to raise its pitch. Inspect a connection's travel time. Switch from mesh to tree and listen again. A tree spans the network. Neighbours and mesh let each node pick one or three nearby nodes within reach. Use **Link** to join or cut a pair. This pins both ends. Unpinning either forgets its manual connections.

Try loading [Rain Canon](lab/Rain%20Canon.world.json). Four clouds send pulses through droplets towards ripples. Change the raindrops from echoes to bells to stop them relaying a pulse. Each crossing costs at least a quarter beat, rounded to the nearest 72 distance units per quarter beat. A pulse travels up to five links.

## Making things in Atlas and Resonance

- **World** controls the starting field or instrument. **Random** changes its seed. **Regenerate** uses the current seed. Both keep paint, pinned items, manual links and kind definitions. **Keep reference** holds one design for visual comparison until you leave.
- **Kinds** defines shared appearance, placement, relationships and behaviour. Each kind has its own random stream. Duplicate one or create a new one. Set Requested to zero for hand placement. Choose Stamp to draw a 9 × 9 pixel mark. A palette button places copies until Escape.
- **Inspect** explains a single starting position. Dragging, labelling, rotating or scaling pins the item. Pins count towards the requested population even outside the rules. Placement searches up to 120 candidates per slot. A shortfall means the search ran out of attempts. Try another seed or relax a rule.
- **Play** runs a copy. **Reset** discards movement. **Keep positions** adopts moved Atlas items as pins. Editing ends the preview. Undo and redo keep up to 40 design changes in memory. **Export PNG** captures the current frame without editing overlays.

## Atlas and Resonance files

New and imported Atlas and Resonance worlds get separate local drafts. **Load** reopens them. **Save as** writes the editable starting design. Keep a file outside the app for transfer or recovery.

[Rain Canon](lab/Rain%20Canon.world.json) is a complete example written directly as JSON. Change the seed or artwork in a copy and load it. See [definitions](src/lab/world/creation/definition.ts) and [validation](src/lab/world/creation/files.ts) for exact fields and bounds.

- Version 1 stores a title, unsigned 32-bit seed, source and ordered kinds. Use stable kind IDs. Relationships name an earlier kind. A kind can seek or avoid its target in Atlas. In Resonance placement relationships and signal connections are independent.
- Omit `items` to [generate](src/lab/world/creation/generate.ts) on load. Supplying `items` keeps the specified positions, even an empty array. Coordinates span 1000 × 640 from the top left. Only pinned IDs persist through regeneration. Manual wires require pinned IDs. Terrain samples and automatic links are derived.
- Limits are 12 kinds, 120 per kind, 360 total, 320 terrain stamps and 500 manual links. Files carry data only. New behaviour primitives currently require TypeScript. [Simulation](src/lab/world/creation/performance.ts) and [drawing](src/lab/world/creation/render.ts) read the same design.

Run `npm run world:check` for [generation, file and simulation checks](scripts/creation.test.mjs).
