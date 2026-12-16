# Music Lab

Open **Music Lab** in [Emeris](README.md) for Asterion.

**Guidance** shows project composition notes.

## Navigation and patterns

**?** lists shortcuts. Space and L control the active player. Shift+Space toggles the other. Home returns to the loop or player start.

Click the track title for performance settings and notes. Right-click layers for pitch, length and reset.

Browse **Instrument** by family and tone. Click or press Enter while paused to audition. Blends use two voices. **Original** resets instrumentation.

In Piano Roll, drag over pitch names while paused to audition. Brighter rows mark the scale, gold marks home and green marks the current bass or sustained backing. Every pitch is playable.

Click the ruler to seek, drag to loop or scroll to move. Drag the overview for larger jumps. Times follow tempo.

Drop patterns beyond **END** to extend playback. Beside the overview, **+4** reserves four bars. **−4** removes only empty extensions.

The pattern ruler seeks and loops locally. **Full pattern** clears the range. Players pause each other and remember their positions.

Drag a note’s centre to move it or either gold edge to resize. **Snap** favours grid lines. Hold Shift for precision or Alt for free timing. **Start** and **Length** accept beats, counting from 1.

## Saving and reloading

**Ctrl+S** (Cmd+S on Mac) saves. **Reload** confirms before discarding drafts. Overwriting newer disk edits requires confirmation.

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

If files change, reopen **Sets** and retry. Drafts remain intact.

**Sets → Save new** snapshots all working tracks under a name. **Update** replaces a snapshot. **Archive** hides it from Saved, Listen and automatic soundtrack selection until **Unarchive**.

**Restore** replaces all working tracks, resetting missing tracks to defaults. **Recovery** holds **Before restore** and, for unsaved work, **Before restore + browser edits**. Backups stay outside Listen and soundtrack selection.

The hub checks revisions, rolls back interrupted restores on the next request and clears only unchanged drafts after success. Avoid concurrent edits. Matching backups are reused.

The headphones button **Listen** plays saved sets only. Edits stay in Studio until you save or update a set.

**Play all** runs the queue once. Switch sets at the same bar without restoring. **← Studio** returns to your draft. **Open working track** pauses at that bar in Studio. Listening volume preserves the mix.

Space toggles playback. Left/right seek ten seconds. Shift+Left/right skip tracks.

For external arrangements with a baseline Set, earlier drafts stay active and get a **+ browser edits** backup if needed.

Saving a track changes the working files. Asterion bakes a Set separately for title music. Exploration uses its own field music. See [engine integration](ENGINE.md).

## Visualiser

In Listen, **Visualise** follows the current bar. **Pulse** colours instrument families, lights each layer on the ring and previews two bars in each corner when space allows. The spectrum surrounds the ring. The gold light circles it every four bars. **Score** shows pitches and timing. Hover over the seek strip for the section and bar. **Track list** returns to the queue.
