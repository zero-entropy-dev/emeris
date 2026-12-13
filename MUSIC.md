# Music Lab

Open **Music Lab** in the [Emeris hub](README.md). The current client is Asterion.

**Guidance** beside **Sets** shows read-only composition notes supplied through `LabAdapter.guidance`. Edit them in the project source.

## Navigation and patterns

Click anywhere on a slider, even just off the knob’s centre, to adjust it immediately.

**?** lists shortcuts. Space and L control the active player. Shift+Space toggles the other. Home returns to the loop or player start.

Click the track title for performance settings and notes. Right-click layers for pitch, length and reset.

Browse **Instrument** by family and tone. Click or press Enter while paused to audition. Blends use two voices. **Original** resets instrumentation.

In Piano Roll, drag over pitch names while paused to audition. Brighter rows mark the scale, gold marks home and green marks the current bass or sustained backing. Every pitch is playable.

Click the song ruler to seek, drag to loop or scroll to move. Drag the overview for larger jumps. Disable **Follow** to scroll freely.

The pattern ruler seeks and loops locally. **Full pattern** clears the range. Players pause each other and remember their positions.

Drag a note’s centre to move it or either gold edge to resize. **Snap** favours grid lines. Hold Shift for precision or Alt for free timing. **Start** and **Length** accept beats, counting from 1.

## Saving and reloading

**Ctrl+S** (Cmd+S on Mac) saves the current track. **Reload** reads external edits and confirms before discarding drafts. Newer disk edits prompt before overwrite. If a file fails to load, check the file and retry.

## Editing and arranging

Edit note **Level**, **Fade in** and **Fade out** below the grid. Double-click to reset. Fades scale with note length.

Arrange headers count visible rows when expanded. The kit counts as one. Use the arrow to fold, **M** to mute and the speaker to solo.

**Ctrl+D** repeats the selected pattern note or Arrange block immediately after it if there’s space. The new block shares its source pattern. Undo and redo with Ctrl+Z and Ctrl+Y.

**Transitions** separates rolls, pickups and arrivals from the kit. Older Sets retain their kit accents.

**Bars** changes pattern length from 0.5 to 32 bars. Shortening hides later notes until extended. Placements follow where space allows. Drag a block edge in Arrange to trim one copy.

Select a block above Piano Roll. Empty space seeks. **+ Here** adds a block. **Linked ×N** counts placements sharing edits. **Make unique** separates the highlighted copy. Arrows move it one bar, four with Shift. **Loop in song** includes the backing.

## Drum kit

Click **Drum kit** in Arrange or **+ Drum kit** on a track without drums. Click steps to toggle hits. Drag vertically for strength or sideways for timing.

Each lane has preview, name, sound, tuning in semitones, level, mute and solo. **+ Lane** adds a sound. Removing a lane clears its hits across all patterns.

**Kits** stores presets for this project in this browser. Applying one matches roles then names, adds missing lanes and preserves rhythms. Save the track to keep the resulting sounds, tuning and levels.

## Sets and listening

If a Set changes or disappears on disk, reopen Sets before retrying. Your drafts stay intact.

**Sets → Saved** holds named snapshots of all working tracks. Choose **Update** to replace one. **Archive** removes it from Saved, Listen and automatic soundtrack selection. **Unarchive** brings it back.

**Restore** replaces working tracks across the catalogue. Missing tracks return to their defaults. Open **Recovery** for **Before restore** or **Before restore + browser edits** to include unsaved work. These backups stay out of Listen and soundtrack selection.

The hub checks revisions, rolls back interrupted restores on the next request and clears only unchanged drafts after success. Avoid concurrent edits. Matching backups are reused.

**Listen** opens the soundtrack player from the Emeris home screen or Music Lab. **Play all** runs the queue once. The Set picker previews saved arrangements at the same bar without restoring them. **Working tracks** includes browser drafts. **Edit track** returns to that point in the working song. Listening volume leaves the mix alone.

Space pauses or resumes. Left and right seek ten seconds, or skip tracks with Shift. In Music Lab, **Play set** starts the working queue on Listen.

For external arrangements with a baseline Set, earlier drafts stay active and get a **+ browser edits** backup if needed.

Saving a track changes the working files. Asterion bakes a Set separately for title music. Exploration uses its own field music. See [engine integration](ENGINE.md).
