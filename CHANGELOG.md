# Changelog

## Unreleased

- Writing a score from the keyboard: notes, rests, chords, and tuplets typed over what is there, lengths, pitches, ties, slurs, articulations, dynamics, chord symbols, measures, keys, times, clefs, repeats, and endings, with undo for every change.
- Lyrics typed under the notes, in verses.
- Transposing the whole score with its key signatures, or the selected notes.
- Importing MusicXML (`.musicxml` and `.mxl`) with a report of what was dropped or changed, and exporting it.
- Importing a PDF or a picture of sheet music through the import service, with the original page beside the score, the measures the engine was unsure of tinted, and keys to walk from one problem to the next.
- Turning a PDF into a score on your own computer, with a script for Windows, Mac, Linux, or WSL that "Import PDF" links to.
- Opening an `.mxl` file together with its `.omr` file shows the original pages beside the score, with the unsure measures tinted.
- A mark over every measure whose notes don't add up to its time signature.
- Measure numbers leave a pickup out, as print does, and a last measure shortened by the pickup is not marked as short.
- A tempo is shown and set in the beat of its time signature, such as a dotted quarter in 6/8, or in the note an imported file gives it in.
- The rests the editor writes show the beats of the measure: a quarter rest in 6/8 only ever starts a beat, and 3/4 has no half rest.
- A note tied over a barline does not show its accidental again, and the next note of its kind does. A note back in the key after a measure that altered it is recalled by an accidental in parentheses.
- Ties into another voice, and ties that pass over other notes, are drawn.
- Eighth notes after a quarter in 2/2 are beamed.
- Playback: hear a score with its repeats, ties, and tempo, from any note and at any speed, offline.
- A chord panel: how to play a chord or a note on guitar, piano, and recorder, with chord look-up and transposing.
- The app can be installed and opens with no network.
- Scores open for viewing, where nothing changes them, with an Edit switch, undo and redo buttons, and a bar of note lengths and marks while editing.
- Options for how the app looks: theme, colour, paper, the size of the music and of the buttons, measure numbers, the 8 on an octave clef, and key hints.
- On a guitar score, the neck beside the score with each note's string and fret, and tablature under the staff that can be hidden.
- Saving a copy of a score as a Gakufu file, and opening one, to back scores up and move them between browsers.
- The app is published with GitHub Pages on every push to `main`.
- A recorder score reads as its player reads it: a soprano's music sounds an octave above the page, an alto's where it is written, and commands change a part from one to the other and choose baroque or German fingerings.
- Notes tied into another voice or staff sound once, and a second ending that starts a new repeat plays on both passes.
- An import keeps later notes in time after a whole rest in a short measure, a duplet, or empty time.
- Chords are named from how their notes are spelled, and maj7#5 is known.
- A part's instrument can be changed between piano, recorder, and guitar, from the editor's commands or the library.
- Each score in the library has a menu: change its instrument, save a copy, export MusicXML, or delete it.
- `M` selects a whole measure, and a selected passage is shown as guitar tablature and as recorder fingerings in order.
- The playback speed control says what it is.
- Keys for writing without the mouse: `H`, `J`, `K`, and `L` move like the arrow keys, `O` piles typed letters into a chord, `[` and `]` go by measure, `Shift+J` and `Shift+K` change staff, and `?` lists every key. Lyrics are now on `W` and chord symbols on `Q`.
- A library of scores kept in the browser, saved as they change, with search.
- Every command in one searchable list, light and dark themes, and printing.
