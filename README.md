# Gakufu

A sheet music editor for one person who plays piano, recorder, and guitar. Gakufu (楽譜) is Japanese for sheet music.

It writes new scores from the keyboard, imports MusicXML, MuseScore files, MIDI, and PDFs of sheet music and helps fix what an import got wrong, transposes, sets lyrics under the notes, and plays a score back. It is a web app that keeps its scores in the browser; only reading a PDF needs anything else: a script from `tools/pdf-to-score` run on your own computer, or the import service in `services/omr`.

## Working on it

Node comes from `.node-version` and pnpm from `packageManager` in `package.json`.

- `pnpm install` installs everything.
- `pnpm --filter @gakufu/web dev` runs the app; `pnpm --filter @gakufu/web build` builds it into `apps/web/dist`. The build is plain files with relative addresses, so it runs from any folder of any web server.
- `pnpm test` runs the unit tests with Node's test runner.
- `pnpm test:browser` runs the tests that drive the app in Chromium; set `CHROMIUM_PATH` to use your own Chromium.
- `pnpm typecheck` type-checks every package.
- `pnpm lint` runs oxlint and checks formatting; `pnpm format` formats.

## Using it

A score opens for viewing: nothing you press or click changes it. `E`, or the Edit button, turns editing on, and `Esc` steps back out. While editing, a second bar has undo and redo, the note lengths, and the marks a note carries; everything is also on the keyboard, and `Ctrl+K` lists every command with its key.

- `N`, or `I`, turns note entry on and off. In note entry, `1` to `7` pick a length from a 64th to a whole note, `A` to `G` type a note at the octave nearest the one before, `0` types a rest, and the empty time around a note is filled with rests that show the beats, `.` dots, `Ctrl+3` makes triplets, `Shift+A` to `Shift+G` stack a note into a chord, `O` turns chord entry on, where the letters you type, the places you click, and the frets you pick stack into one chord, each above the last, until `L` or the right arrow goes on, and `Ctrl+Alt+2` and `Ctrl+Alt+1` write a second voice and go back to the first. A click on a staff places a note there.
- The arrow keys go from note to note and move the selected notes a step in the key. The letters under the right hand do the same without leaving the home row: `H` and `L` go back and on, `J` and `K` go to the staff below and above at the same beat, and `Shift+J` and `Shift+K` move the notes down and up a step, so no plain letter changes the music. `Ctrl+Up` and `Ctrl+Down` move an octave; `Shift` with left or right, or with `H` or `L`, selects more; `[` and `]` go a measure back and on; `M`, or a double click on a note, selects the measure; `U` undoes; `+` and `-` sharpen and flatten; `T` ties and `S` slurs.
- `W` types lyrics, the words, under the selected note: a space goes to the next note, a hyphen carries the word on, and `Down` starts the next verse. A syllable held over notes that a slur or tie joins gets a line to the last of them, and the verses are numbered when there are several. `Q` types a chord symbol.
- `?` lists every command with its keys, in any mode, and says which need editing or note entry. `Shift+T` shows and hides a guitar's tablature.
- The Transpose button, while editing, moves the piece up or down a semitone, a tone, or an octave. Transposing by other distances, keys, times, clefs, tempo, repeats, endings, a pickup measure, and dynamics are commands in `Ctrl+K`. A tempo is counted in the beat of its measure: a dotted quarter in 6/8, a half note in 2/2. Transposing moves the whole score and its key signatures, or only the selected notes when more than one is selected.
- `Space` plays from the selected note, and the Speed slider beside the play button slows it down or speeds it up. A recorder's notes are tongued, with a breath before the next, and notes under a slur are joined.
- `P` opens the fingering panel beside the score. A guitar score says over its first line which capo and tuning it is for, if not the standard one. On such a score the panel shows the neck with each selected note's string and fret, and while editing a click on a string at a fret writes that note. Below it, the chord symbol at the selection, or the selected notes, are shown as guitar shapes, piano keys, and recorder fingerings, each of which can be heard or put into the score. It follows the music while it plays, and has its own box to look a chord up. `M` selects the whole measure, and several notes selected one after another are shown as a passage: as tablature for guitar, and as recorder fingerings in their order. A recorder's fingerings read each note from its own staff as that recorder's player would read the page: a soprano a plain treble staff an octave up, and a guitar's staff two.
- A new recorder score is for a soprano, whose music sounds an octave above where it is written: its clef carries a small 8, the notes play at the recorder's pitch, and the fingering panel fingers them as the page reads. `Ctrl+K`, then "Recorder: this part is for an alto", changes the part to an alto, which sounds as written: the page stays the same and the sound moves an octave. An imported part under a plain treble clef is kept at the pitch its file gives, and a soprano's fingerings read it an octave up, as a player would; "Recorder: this part is for a soprano" moves such a part up to where a soprano sounds. "Recorder fingering: German" and "baroque (English)" choose the fingerings the panel shows, and move no note.
- `Ctrl+K`, then "Instrument: this part is for piano", recorder, or guitar, changes what a part is written for: the page reads the same, and the notes move to where that instrument sounds them. A piano part gives up its lower staff only when nothing is written on it, a part in the bass clef stays as it is, and the status line says how many notes the new instrument cannot play.
- Options, the sliders button, holds how the app looks on this device: the style (a record label's look, or a plain one), theme, colour, paper, the size of the music, the size of the buttons, measure numbers, the small 8 on a guitar or recorder clef, and the key hints at the bottom. On a guitar score it also shows or hides the tablature under the staff.
- `Ctrl+K`, then "Export MusicXML", writes the score for another program. It carries everything but the recorder's fingering system, which MusicXML has no place for.
- `Ctrl+K`, then "Export MIDI", writes the score as it is played, with its repeats written out, for a program that plays or practises along. Dynamics and articulations are not in it: every note is equally loud and held for its written length.
- A MIDI file opened from the library has no written notes, only keys struck and let go, so Gakufu works out how to write them: each quarter is divided into sixteenths or a triplet, whichever its notes are nearest to (or into thirty-seconds, in a file that is exactly in time), a piano on one track is split between the hands at middle C, and a staff has at most two voices. The import's report says how many notes were moved and how far, what was guessed, such as a key the file leaves out, and what was left out, such as drums and lyrics. How loud each note was played is not kept.
- A measure whose notes don't add up to its time signature gets a red bar over it. A pickup may be short, and so may the measure that makes a whole one with it. `F8` and `Shift+F8` go from one such measure to the next. In a score read from a PDF, the original page is shown beside it, the measures the engine was unsure of are tinted, and `Enter` passes the selected measure as right and goes to the next.

Scores are kept in the browser they were made in, as Gakufu's own JSON, and saved as they change. `Ctrl+S` saves a copy of the open score as a Gakufu file, which "Open a file" in the library opens again, there or in another browser; the same button opens MusicXML or MIDI from another program and MuseScore's own `.mscz` and `.mscx` files, saved by MuseScore 3 or 4. An import opens with a report of what it left out or changed. In the library, the three dots on a score's row change its instrument, save a copy, export MusicXML, MIDI, or a PDF through the browser's print window, or delete it; an instrument change can be taken back from the row until the score is edited.

Every push to `main` publishes the app with GitHub Pages, where it runs like anywhere else. Reading a PDF there takes the script that "Import PDF" links to: it writes an `.mxl` file and an `.omr` file beside the PDF, and "Open a file" takes both at once. A browser that has the app keeps its own copy, so a new version shows after one reload: the app says when one is ready.

## Layout

- `packages/core` is the score: its model, tick arithmetic, every edit as a function from a score to a new score, MusicXML and MIDI import and export, MuseScore import, the notes a score sounds, and sample scores. It is pure TypeScript with no DOM and imports nothing from the other packages, so everything in it runs under Node's test runner.
- `packages/render` draws a score with VexFlow, one SVG to a system, and says where each note is on the page. It redraws only the systems whose measures changed.
- `packages/playback` plays a performance from `packages/core` through the Web Audio API.
- `packages/theory` names and reads chords, and works out guitar voicings, piano shapes, and recorder fingerings.
- `packages/omr-client` is what the app calls the import service with, and the types both sides share.
- `packages/omr-file` reads Audiveris's project files: the page images, and where each measure is on them.
- `apps/web` is the React app: the library, the editor, and its commands. `src/editor.ts`, `src/entry.ts`, and `src/changes.ts` hold every change a key makes as a function from one editor state to the next; `src/commands.ts` is the one list of commands the keyboard and the command palette both run.
- `services/omr` is the import service: it runs Audiveris on an uploaded PDF or image. Its README says how to run it.
- `tools/pdf-to-score` holds the scripts that turn a PDF into a score on one's own computer. Its README says what they download and what has been tried.
- `fixtures/musicxml` holds the scores the MusicXML tests import, and `fixtures/pdf` a page to try the import service on, each with its source and licence.
- `fixtures/musescore` holds MuseScore files and MuseScore's own MusicXML export of each, which must import as the same score. Its README says where each is from; `tools/verify/musescore.sh` makes them again.
- `fixtures/expected` holds what MuseScore, music21, and Verovio make of the same scores, which the tests compare Gakufu's reading, playing, transposing, drawing, and chord names with. Its README says where Gakufu differs on purpose and what does not agree yet; `tools/verify` makes it again.

Packages export their TypeScript source directly; nothing is built before it is used.
