# Gakufu

A sheet music editor for one person who plays piano, recorder, and guitar. Gakufu (楽譜) is Japanese for sheet music.

It writes new scores from the keyboard or from what is played on a MIDI instrument or into a microphone, imports MusicXML, MuseScore files, MIDI, guitar tabs and chord sheets pasted as text, and PDFs of sheet music and helps fix what an import got wrong, transposes, sets lyrics under the notes, and plays a score back. It is a web app that keeps its scores in the browser, and reads a PDF there too. A script from `tools/pdf-to-score` run on your own computer, or the import service in `services/omr`, reads a PDF another way, with its lyrics.

## Working on it

Node comes from `.node-version` and pnpm from `packageManager` in `package.json`.

- `pnpm install` installs everything.
- `pnpm --filter @gakufu/web dev` runs the app; `pnpm --filter @gakufu/web build` builds it into `apps/web/dist`. The build is plain files with relative addresses, so it runs from any folder of any web server.
- What reads a PDF is too large for git: its models, homr itself, and the Python packages it needs, 171 MB, are downloaded from where their makers publish them the first time the app is built, or the first time a PDF is read in the app run with `dev`. Each is checked against the SHA-256 in `packages/reader/src/files.ts` and kept in `node_modules/.cache/gakufu-reader`.
- `pnpm test` runs the unit tests with Node's test runner.
- `pnpm test:browser` runs the tests that drive the app in Chromium; set `CHROMIUM_PATH` to use your own Chromium.
- `pnpm typecheck` type-checks every package.
- `node tools/readme-keys.ts` writes the key tables below from the app's table of commands, after a key or a command's name changes; a test fails until it is run.
- `pnpm lint` runs oxlint and checks formatting; `pnpm format` formats.
- A change gets one line in [`CHANGELOG.md`](CHANGELOG.md), written for whoever uses the app: under `## Unreleased`, at the top of the list under the `###` heading for the kind of thing it changed, so each list has its newest line first. A new kind of thing gets a new `###` heading. The app shows the file as it is when the build's name is pressed, and a test fails for a line that stands outside a kind.
- [`docs/interface.md`](docs/interface.md) has the rules for how the app looks and what it says.

## Using it

A new library opens with a score for each instrument: Beethoven's “Ode to Joy” for piano, the chorus of “Jingle Bells”, by James Lord Pierpont, for a soprano recorder, and a study in A minor for guitar, which was written for Gakufu. The two tunes, from 1824 and 1857, are in the public domain.

A score opens in View mode: nothing you press or click changes it. `E`, or the Edit button, turns editing on, and `Z`, or the View button, goes back to View.

Editing is done in modes, as in a modal text editor: Normal, where keys move, select, and change what is selected; Notes, where letters write notes; Fingers, where digits finger them; Lyrics and Chords, where words and chord symbols are typed; and Measures, where whole measures are selected. Each is entered with its key or its button, and `Esc` goes back a step, keeps what was written, and stops at Normal: from one note of a chord to the chord, or else out of selecting, or else from a mode to Normal. A mode changes only the keys it needs: every other key does what it does in Normal, but that no key changes or deletes a note in Fingers, Lyrics, or Chords, and one that does nothing in a mode says so. No click changes the mode.

The mode is always shown twice. Its word stands at the start of the status line in a block of its colour, whether or not the key hints are shown, and the cursor on the page has the same colour and a shape of its own: an outline while viewing, a tint over the selected notes in Normal, a bar where the next note goes in Notes, a box for the next finger in Fingers, the text box in Lyrics and Chords, and a box round each selected measure in Measures. The colours are made from the theme and the colour chosen in Options.

While editing, a second bar has undo and redo, a button for each mode, what works in every mode, the note lengths, and the marks a note carries. Two of its buttons open a menu: Measure (adding and deleting measures, a pickup, the key, the time, the clef, the tempo, and the signs of jumps, from the selected measure) and Marks (dynamics, articulations, and the fermata); the `+` before Measure adds a measure after the selected one. “This score”, on the top bar, is there while viewing too, and holds what is about the score as a whole. A tool has the same place in every mode: one that does nothing in the mode that is on is dimmed, and says where it works when it is pressed. On a phone the tools that work in the mode come first and the dimmed ones after them.

A third bar, under the score, does to the selection what the keys do, for a mouse or a finger: it goes from note to note, moves the selected notes a step or an octave, deletes them, selects everything in Measures, copies, cuts, and pastes, which works from one score to the next, adds a note to a chord, and opens Rests, a menu for holding notes through rests, halving them, and making one voice of two. In Notes it has the letters, a rest, and Stack in place of the octaves, in Fingers the fingers of the staff's instrument, and in Measures Longer and Shorter, which hold a chord for a measure more or less, the repeat signs, and the endings. So every command has a button, on a bar or in a menu, unless it only moves or selects, which a pointer does on the page, and none needs the command list or the typed line. Everything is also on the keyboard, and `Ctrl+K` lists every command with its key.

Help, on the top bar and in the library, at the end of a phone's status line, or on `F1`, says what is done first, what each mode is for, and where each kind of thing is done, with its key, its button, and its typed word side by side, and it can be searched. A key or a button that does nothing where it is pressed says where it works, with the button that goes there beside it: Edit while viewing, Notes for a letter typed in Normal.

On a phone or a tablet, a tap selects a note, a second tap its measure, and a finger drawn sideways a run of notes; while editing, a finger lifted from a note it rested on selects from the selected note on to it, as a click with `Shift` does, and the status line says how much; up and down scrolls, and two fingers zoom. The editing bar's button for each mode shows the one that is on, and on a phone they stay in a row of their own while the tools under them slide sideways, with “More” at the end to list those that stand furthest along. The bar under the score has rows of keys a finger wide. In Notes a piano keyboard stands over it in place of the letters: a key writes its very pitch, a black one spelled as the key signature has it, and with Stack on adds it to the selected chord. The keyboard has the notes of the part's instrument, opens at the octave of the note at the cursor, slides sideways to the others, and shows the notes at the cursor or, while the score plays, those that sound. On a guitar staff the fingering panel's neck takes its place while the panel is open. A tap on the staff writes a note there too, which the arrows put right if the finger missed; in Measures the arrows go from measure to measure, and All selects every measure. The magnifying glass lists every command, and the sheet button opens “This score”, with Options at its foot. What a button opens over the page is a popover, which Safari has from version 17, Chrome from 114, and Firefox from 125.

- `N`, or `I`, goes to Notes mode, and back. On a note it picks that note's length, so that a pitch typed over it changes nothing after it. There `1` to `7` pick a length from a 64th to a whole note, `A` to `G` type a note at the octave nearest the one before, `0` types a rest, and the empty time around a note is filled with rests that show the beats, `.` dots, `Ctrl+3` makes triplets, `Shift+A` to `Shift+G` stack a note into a chord, `O` turns stacking on, where the letters you type, each above the last, and the frets you pick go into the selected note or chord, and a click on the staff goes into the one there, until `L` or the right arrow goes on or the mode is left, and `Ctrl+Alt+2` and `Ctrl+Alt+1` write a second voice and go back to the first. A click on a staff places a note there. The top bar's button with a piano on it shows a keyboard under the score to write from with a mouse.
- The arrow keys go from note to note and move the selected notes a step in the key. The letters under the right hand do the same without leaving the home row: `H` and `L` go back and on, `J` and `K` go to the staff below and above at the same beat, and `Shift+J` and `Shift+K` move the notes down and up a step. Shift with a letter always changes the music; a plain letter moves, switches a mode, or is one of `S`, `T`, and `U`, and a mode's own letters do that mode's work. `Ctrl+Up` and `Ctrl+Down`, or `Ctrl+Shift+K` and `Ctrl+Shift+J`, move an octave, so that everything here is done from the letters on a keyboard with no arrow keys; in Options, under “Keys being tried”, a switch has the arrows do what `H`, `J`, `K`, and `L` do, where up and down go from staff to staff and change the pitch with `Shift`; `Shift` with left or right selects more, and a plain move then ends the selection; `V`, or “Select” on the bar under the score, holds selecting on, where `H`, `L`, the arrows, `[`, `]`, and a click take more or fewer until `V` or `Esc`; while several notes are selected the status line says Select and how many, and a change is made to all of them and leaves them selected; `[` and `]` go a measure back and on, and `^` and `$`, or `Home` and `End`, to the first and the last measure; a double click on a note selects its measure; `U` undoes and `Shift+U` redoes, as `Ctrl+Z` and `Ctrl+Shift+Z` do; `+` and `-` sharpen and flatten; `T` ties a note to the next and `S` slurs the selected notes, and each removes the tie or the slur that is there. In Normal, `1` to `7` and `.` change the length of the one selected note, a longer one only over the rests after it, since a length that would take the place of the next note is refused, and with several notes selected `1` to `7` give that length to each, so a note takes in the rest after it; where one would run into the next note or the barline nothing changes, and the measure is named. In Measures `3` to `7` do the same to every note of the selected measures. `{` and `}` select a measure back and on, `Shift+Home` and `Shift+End` to the first and the last measure, and `Ctrl+A` selects every measure on every staff of the part, in Measures.
- Delete, on `Backspace` or `Delete`, turns the selected notes into rests, and pressed on rests takes them out. A rest of the first voice goes into the note before it in its measure, which is held through it; one with no note before it in its measure stays, and the status line says what to do instead. A rest of a second voice is no longer printed, as print leaves out the rests of a voice that comes in during a measure: the time before a note of that voice is kept with nothing in it, and after its last note the voice ends before the barline. A rest typed over that time in Notes is printed again. A rest of a tuplet stays in either voice. A second voice with no note left is gone, and when the first voice is the one with nothing but rests, the notes of the second become the first voice. The status line says what each press did. A key held down deletes once, and pressed again after a rest is gone, it leaves the note there until you select it.
- `Shift+R` holds every selected note through the printed rests after it in its measure, and `Shift+X` cuts every selected note with no dot, tie, or tuplet in half, with a rest after it, which takes a hold back. A long note is written so that the beats of its measure show: tied over the middle of a measure in 4/4, and at each dotted beat in 6/8. What ended on a rest that is taken out, a slur, a hairpin, or a pedal, ends on the note before it; any other mark on such a rest goes with it, and the status line says how many of each.
- `Shift+M` makes one voice of the two in the measures the selection is in, for a score that was imported before an import did so or for any other: a voice of nothing but rests goes, notes that take turns are put in one line with rests between them, and two that start together and last as long become a chord. A measure keeps both voices, and the status line names it with the reason, where notes of the two sound together otherwise, where a note stands inside a tuplet of the other voice, where a mark on a rest would lose its place, and where the second voice goes on, in a tie or a slur, to a measure that keeps two.
- Deleting, holding, halving, and making one voice are each one step for Undo over a selection of any size, in Normal or in Measures, on one staff or both, and the command list has them too.
- With the mouse, a note dragged up or down moves a step at a time, as far as its instrument goes, and the whole drag is one step for Undo, or none when Escape is pressed during it; the drag starts on the note’s head, and one that starts beside it or goes sideways selects a run of notes. A click on the head of one note of a chord picks that note, with a line round it, and a step, an accidental, a drag, a finger, Cut, or Delete then changes it alone, and a step goes over the chord’s other notes; a click beside the heads takes the chord whole, and `;` picks the notes of the selected chord one after another from the lowest and `,` from the highest, in Normal and in Notes, where the chord just typed is the selected one and the next letter still goes after it. The status line names the picked note, `Esc` takes the chord whole again, and “One note”, on the bar under the score, goes down the chord for a mouse or a finger. With a note picked, `Shift` with a letter adds that letter where it is nearest the picked note. In Options, under “Keys being tried”, a switch has `J` and `K` go through a chord’s notes before they go on to the next staff. “Add note”, on the bar under the score, adds a note a third above the picked note or the top one, or on a rest a note in the middle of the staff, and leaves it picked to be moved to its place. A click on a rest in Normal says that Notes writes a note there. `Shift` and a click selects from the selected note to that one; on the other staff of a piano it selects as far along its own staff and offers “Measures: both staves”, which takes those measures on both.
- `M` goes to Measures mode, with the measure the selection is in selected whole on its staff and boxed from barline to barline. `M` again takes it on both staves of a piano part, where the fingering panel shows both hands, and a third `M` on one staff again. There `H` and `L` go from measure to measure, `Shift` with left or right, or `{` and `}`, selects more, `V` holds selecting on by the measure, `A` holds the chord of a measure for one measure more, inside the repeat or ending it is in, and `Shift+A` for one less, keeping any words sung there, both only where the measure is one strummed chord or one chord name over rests, `R` puts repeat signs around the selected measures, `1` makes them a first ending, with the repeat sign after them and a second ending on the measure that follows, and `2` makes the second ending go on to them. `1` beside a first ending makes that one longer, before it or after it, and in a repeat that is there already its end sign moves to the first ending. `1` on a first ending removes it with its second, and leaves the end sign of a repeat that a sign starts; `R` again removes the repeat with its endings, a third one of an opened file too, and `2` again shortens the second ending. An ending print does not have, such as a first with nothing before it to repeat, is refused with why. Deleting measures moves the signs of a repeat to what is left of it, so the rest is played in the order it was: with the first ending gone the repeat goes back from the measure before it, and with the second gone the measure that follows is the second, or, when none can be, the first is played once, with no repeat. A measure added between two under endings is under one too, and pasting changes notes and no signs. Delete, the marks, a slur, and transposing act on every note in the selected measures, and nothing outside them. Copying and cutting take every selected staff and voice, and pasting puts them back on both staves, or one staff on the staff selected. While viewing, `M` selects the notes of the measure.
- `W` goes to Lyrics mode, to type the words under the selected note: a space goes to the next note, a hyphen carries the word on, or where the note has several words already, as in a chord sheet, both are typed and `Tab` goes on, `Down` starts the next verse, a click on another note moves the box there, and `Esc` or `Enter` keeps the word and leaves. A syllable held over notes that a slur or tie joins gets a line to the last of them, and the verses are numbered when there are several. `Q` goes to Chords mode, to type a chord symbol over it, where `Tab` goes to the next note.
- `?` lists the keys of the mode you are in, the mode's own first, `Ctrl+K` every command with its keys and the mode it needs, and `F1` opens Help. A key that does nothing in a mode says so at the bottom, with the mode where it works. Guitar tablature under the staff is shown and hidden from “This score” and by `tab` on the typed line.
- `:` opens a line at the foot of the page to type what is set once or twice in a score: `key G` (by the major key: `key Bb`, `key F#`), `time 3/4`, `clef bass` (or `treble`, `guitar`, `soprano`: the staff changes clef at the selected note, where the new clef is drawn small before it, or in Measures at the barline before the first selected measure, and typing the clef from before a change removes the change), `tempo 72` (`tempo` alone removes the one set there), `finger 1 3 5`, `title` with the score's new name, and `composer` with who wrote it. A mark is typed as it is said: a dynamic (`pp`, `p`, `mp`, `mf`, `f`, `ff`) for the selected note, tempo words after `tempo` (`tempo Allegro`), `rit`, `accel`, and `a tempo`, and a jump or its sign (`segno`, `coda`, `to coda`, `fine`, `dc`, `dc al fine`, `dc al coda`, `ds`, `ds al fine`, `ds al coda`), with its dots or without; typed again, it is removed. The line says what `Enter` will do as it is typed, or why it can't; `Enter` does it, `Esc` cancels, and the mode stays what it was.
- The Transpose button, while editing, moves the score up or down by a semitone, a tone, three to six semitones, or an octave. Keys, times, clefs, the tempo and tempo words, jumps, and a pickup measure are in the Measure menu, dynamics and octave lines in Marks, and hairpins and the pedal on the editing bar; each is a command in `Ctrl+K` too. A tempo is counted in the beat of its measure: a dotted quarter in 6/8, a half note in 2/2. Transposing moves the whole score and its key signatures, or only the selected notes when more than one is selected, or the selected measures in Measures.
- `#` goes to Fingers mode, where a key puts a finger on the selected note and goes on to the next note that sounds, so a passage is fingered with one key a note. On a piano staff `1` to `5` are the fingers: the upper staff is the right hand, whose numbers stand over it, and the lower the left hand, whose numbers stand under it, and `~`, or `X` on a keyboard where `~` waits for a letter, before a digit puts that one number on the other side, for a hand that crosses to the other staff. A chord takes a key for each of its notes from the lowest, and the status line says which is next. After the last note the mode stays on it and says so, and another digit changes nothing until `Backspace` has removed its fingers or another note is gone to. On a guitar staff `0` to `4` are the fretting fingers and `P`, `I`, `M`, and `A` the plucking fingers, each going on, so a note that needs both gets the second after `H`; `M` and `P` being fingers there, Measures and the fingering panel are reached after `Esc`. `-` leaves a note without a finger, `Backspace` removes the selected note's fingers and never the note, and `H` and `L` step without writing. While the mode is on, every finger on the page is in its colour and an empty box shows where the selected note's will go. A recorder part takes none, and a key there says so.
- `Ctrl+K`, then "Finger for this note", asks which finger plays the selected note: 1 to 5 on a piano, and on a guitar the fretting finger, 0 for an open string to 4, a plucking finger's letter, `p`, `i`, `m`, or `a`, or both together as `2i`. A chord takes one for each note from the lowest, with spaces between, and `-` for a note with none; an empty answer clears them. A piano's numbers stand over the notes of the upper staff and under those of the lower, outside the staff and clear of stems, beams, and slurs, and a chord's are stacked with the lowest note's at the bottom. A triplet's number, or its bracket, goes outside its fingers. A guitar's fretting number stands left of its head and of any sharp or flat, those of notes a second apart moved up and down just enough to be read, and its plucking letters over the notes, or on the side an opened file prints them. With two voices on a staff, each voice's stand on its own side. A recorder part takes none: its fingerings are the chart under the notes.
- `Shift+Y` puts a fermata over the selected notes and rests, in Notes mode over the note just written, or under those of a lower voice, outside everything else there. A note tied over a barline has it on its last piece. Played, and in an exported MIDI file, it holds its note twice as long, which is what MuseScore does: the time passes at half speed until the next note or rest starts in any voice or staff, so the parts stay together.
- `<` and `>` put a crescendo or a diminuendo hairpin over the selected notes, in Normal and Measures, and remove it when pressed again on the same notes; the editing bar has them beside Slur. A hairpin is drawn on the line its dynamics are on: under a staff, between the staves of a piano, and over sung notes. It starts after a dynamic on its first note and ends before the next note, or before the barline when that note starts a measure. Played, the loudness moves evenly to the dynamic on the note after it when that is louder for a crescendo or softer for a diminuendo, and otherwise by one step of pp, p, mp, mf, f, ff, which is what MuseScore does. A dynamic inside a hairpin parts it in two, the first leading to it and the second going on from it, and a hairpin whose last note has a dynamic ends at that. With both staves of a piano selected in Measures it is one hairpin, between the two. One note under a hairpin removes it whole with the same key. An imported "cresc." or "dim." with a dashed line is a hairpin as long as the line.
- `Shift+P` on a piano staff puts the sustain pedal down from the first selected note to the end of the last, and removes it when pressed again; the editing bar has it beside the hairpins. It is a line under the lower staff with a hook at each end, and a pedal that starts on the note after another ends is one line with a notch there, where the foot lifts and goes down again. A piano has one pedal, so one on either staff takes the place of one on the other at the same time. One note under a pedal removes it whole. Played, every note of the piano that sounds while the pedal is down rings until it lifts or its key is struck again. A file's "Ped." and star are the same pedal and are drawn as the line, and a "Ped." with no star before it is a retake.
- `8va` on the typed line, as `:8va`, puts an 8va over the selected notes of a staff and `8vb` an 8vb under them, in Normal and Measures, and the same again takes the line off: all of it from one note under it, or only the selected notes from several. `15ma` and `15mb` do the same for two octaves, and Marks on the editing bar and `Ctrl+K` have all four. No key puts one: `8` and `9` are digits beside the lengths, and do nothing. The notes under a line are written an octave, or two, from where they sound, lower under a line over the staff and higher over a line under it, and are played, exported, and held in the score where they sound. A line is a plain 8 or 15 and dashes, with a hook toward the staff where it ends; on each new line of music it starts again with its number. Each line stands just past the notes under it and their marks, wherever the other notes of the system reach. It is the staff's and moves both of its voices, it adds to a clef that already has an 8, and it runs from its first note to the end of its last: an edit that leaves no note under it takes it off, and the status line says so. It takes in both notes of a tie, which would otherwise be written at two heights with a tie from one to the other: put over one of them it runs over both, and taken off one it comes off both. A copied passage takes the lines over it along, cut to what was copied, and is under them again where it is pasted; notes copied from under no line are written under whatever line is where they land. A MusicXML file's line is read to the notes under it, and in a file that says Sibelius wrote it, which stops a line before its last note, the line takes that note in. Rests under a line come out from under it as notes do, and a line that ends with the last measure still ends there when a measure is added. "Fewer ledger lines here", there too, puts every run of notes that is written more than three ledger lines from its staff under the line that brings it back, on the staff of the selected note, in the selected notes, or in Measures on every selected staff: it leaves a stray note or two as they are, does not stop and start a line with each measure, keeps the lines that are there, and says what it put where. A line runs on for as long as it helps more notes than it makes harder to read, so a long low passage gets its line whatever follows it, and run again the command changes nothing. It ends at the wider leap: before notes that climb back toward the staff, not partway through them. It puts an 8va only over a treble staff and an 8vb only under a bass staff: where notes need the other, it says that "Clef from here" or the other staff suits them. Where a clef changes inside a measure, each note is counted and drawn under its own.
- Tempo words stand over a measure: `tempo Allegro` on the typed line, or "Tempo words here" in `Ctrl+K`. A word that names a speed is drawn in bold with the number, when one is set, and with none is played at the number MuseScore gives the word: Grave 35, Largo 50, Lento 52.5, Larghetto 63, Adagio 71, Andante 92, Andantino 94, Moderato 114, Allegretto 116, Allegro 144, Vivace 172, Presto 187, Prestissimo 200 quarter notes a minute. Other words, such as "Con moto" or "Moderately", are drawn the same and give no speed until the beats a minute are set. "rit." and "rall." slow down and "accel." speeds up little by little, to 0.75 or 1.33 times the tempo; "ritenuto", "poco rit.", "allargando", and the like are played as these, and "stringendo" goes to 1.5 times. These are MuseScore's amounts. Such a change lasts until the next measure with a tempo mark, or until the music comes to a close: at a Fine, a jump, a repeat sign, the coda, or a new key. The tempo before it then holds again, as it does at "a tempo", and "Tempo I" goes back to the first tempo of the score. The words of a change and "a tempo" are in italics, in a row over the others. `tempo` alone removes both the number and the words.
- Jumps are set on a measure from the typed line or `Ctrl+K`: a segno or a coda sign at its start, and "To Coda", "Fine", or one of D.C., D.C. al Fine, D.C. al Coda, D.S., D.S. al Fine, and D.S. al Coda at its end, where the Fine has the final barline. A plain D.C. or D.S. stops at a Fine it plays again too. Played, repeats are taken on the way to the jump and not again after it, as players and MuseScore have it, and the coda's own repeats are. One that cannot be followed, such as a D.S. with no segno or a Fine in a first ending, is played straight through, and the status line says why when an edit makes it so and once when playing starts. A score follows one jump: one with a D.S. al Coda and a later D.C., or a file that holds several pieces each with its own D.C. al Fine, is played straight through too. When measures are deleted, the tempo marks and the signs on them move to a measure beside them, so that what is left is played in the order and at the speed it was.
- `Space` plays from the selected note, and the Speed slider beside the play button slows it down or speeds it up; on a phone the slider opens from the button there that shows the speed. When there is no sound, because the browser waits for the page to be touched or can't start it, the status line says so. A recorder's notes are tongued, with a breath before the next, and notes under a slur are joined. On an iPhone or iPad the score is heard with the silent switch on, as music is from any app, from iOS 17: the page tells the browser its sound is what is being listened to, so other apps' sound stops while it plays.
- Each part is played in a sound of its own, chosen for the part the selection is in under "Sound of this part" in “This score”, or with `Ctrl+K`, then "Sound: grand piano" or another, and kept with the score. A part starts in the sound the app makes itself for its instrument, a piano, a guitar, or a recorder, which needs nothing fetched. The others are recordings of the instrument: a grand piano (2.0 MB), a nylon-string guitar (1.6 MB), a steel-string guitar (0.8 MB), a baroque recorder (2.1 MB), and a flute (1.8 MB). Each has its size beside its name and a "Hear" button that plays a few notes in it before it is chosen. Its recordings are fetched the first time it is heard, chosen, or played, and then kept in the browser, so that from then on it works with no network; where they can't be fetched, the part plays in the app's own sound and the app says so. Every sound follows the dynamics, the articulations, the slurs, the pedal, and the speed, which changes no pitch. A recorded steel string rings for three seconds and a nylon one for up to five, a piano note for eight, and a recorder or flute note for as long as it is written. An exported MIDI file names each part's instrument, whatever its sound.
- `P` opens the fingering panel beside the score. A guitar score says over its first line which capo and tuning it is for, if not the standard one. On such a score the panel shows the neck with each selected note's string and fret, and while editing a click on a string at a fret writes that note; on a touch screen the neck is then drawn larger, a finger's width to a place, and slides sideways. Below it, the chord symbol at the selection, or the selected notes, are shown as guitar shapes, piano keys, and recorder fingerings, each of which can be heard or put into the score. The shape the score has comes first, and then the usual one. Over a capo a chord symbol of a guitar part is the name of the shape held, unless the notes under it are those of the chord it names, and the panel says what it sounds as. It follows the music while it plays, and has its own box to look a chord up. `M` while viewing selects the whole measure, and several notes selected one after another are shown as a passage: as tablature for guitar, and as recorder fingerings in their order. A recorder's fingerings read each note from its own staff as that recorder's player would read the page: a soprano a plain treble staff an octave up, and a guitar's staff two.
- A new recorder score is for a soprano, whose music sounds an octave above where it is written: its clef carries a small 8, the notes play at the recorder's pitch, and the fingering panel fingers them as the page reads. `Ctrl+K`, then "Recorder: alto", changes the part to an alto, which sounds as written: the page stays the same and the sound moves an octave. An imported part under a plain treble clef is kept at the pitch its file gives, and a soprano's fingerings read it an octave up, as a player would; "Recorder: soprano" moves such a part up to where a soprano sounds. "Recorder fingering: German" and "baroque (English)" choose the fingerings the panel shows, and move no note.
- `Ctrl+K`, then "Instrument: piano", recorder, or guitar, changes what a part is written for: the page reads the same, and the notes move to where that instrument sounds them. A piano part gives up its lower staff only when nothing is written on it, a part in the bass clef stays as it is, and the status line says how many notes the new instrument cannot play.
- Options, the sliders button, holds how the app looks on this device, whatever score is open, each choice as a picture of what it gives: the look, light or dark, the colour, the paper (white, cream, or a dimmer grey), the size of the music, and the buttons (roomy, or compact with less between them and smaller letters, as a phone has them until roomy is chosen, though every button stays as large as a finger there), and three switches for measure numbers, the small 8 on a guitar or recorder clef, and the key hints at the bottom. There are four looks: Label, after a record's printed label; Plain; Treatise, after a graphic score of the 1960s, black on one white page, with the colour kept for the cursor, the mode, and a notice; and Riso, after a two-colour print, where the colour picks a pair of inks and the page is always light. Riso has a switch under the looks for a simpler print, in register and with no screen of dots. Treatise and Riso each have a font of their own, 26 and 46 kB, fetched when the look is first chosen and then kept. At the foot of Options are the licences of what the app is made with and which build it is: a press on the build opens what changed, and so does one on the round label, which Label, Treatise, and Riso show in the library, small on a tablet, and every look shows at the foot of Options on a phone, by the kind of thing and the newest first, with the reload when a newer build is ready.
- “This score”, the sheet button in the top bar of an open score, is that score's own menu: it shares the score as a link, saves a copy, exports MusicXML, MIDI, or a PDF, sets the title and the composer, goes to what an import was unsure of, and for the part the selection is in changes the instrument, a recorder's size and fingerings, and the sound, and has three switches for what is shown under the staff. For a score from a link that is not kept it leaves out what would change the score. On a phone, whose top bar has no room for both buttons, Options opens from its foot.
- How to play a whole line can be shown under it, on any score, for the part the selection is in: guitar tablature, a small recorder fingering under each note, and each note's name. Each is a switch in “This score” and a command in `Ctrl+K`, and is kept with the score. They follow the part's first staff only, so a piano score shows its right hand's line. A part that is no guitar's is put on a guitar in standard tuning, at the pitch it sounds, and a note past the neck's ends gets no number. A part that is no recorder's is fingered for a soprano in baroque fingering, whose player reads the staff an octave up; a chord shows its top note's fingering and all its names, a tied note is not fingered again, and a note off the instrument gets a dash. Where notes stand close, the fingerings are drawn smaller, and then the measure wider.
- `Ctrl+K`, then "Export MusicXML", writes the score for another program. It carries everything but the recorder's fingering system, which MusicXML has no place for, and what is shown under the staff, which only a Gakufu file keeps: a guitar part's tablature is written, and no other part's. Opened again it is the same score, but for a voice that only rests through a measure beside another: that is taken off, as from any file.
- `Ctrl+K`, then "Share a link", makes a web address that holds the whole score, and hands it to the device's share sheet or, where there is none, copies it. Where the browser allows neither, as on a page without HTTPS, the link is shown to be copied by hand. "Share a link" in “This score” and in the menu of a score's row in the library do the same. The score is in the part of the address after the `#`, which a browser sends to no server, so nothing is uploaded. Whoever opens the link sees the score at once, for viewing; it is stored, and can be edited, only once they press "Keep in my library", with whatever rows they have shown under its staff, and if their library already has it they can keep a copy or open their own. The link leaves out which measures a take or an import was unsure of, and the original pages. It opens too after a chat has put a full stop, a tracker, or line breaks on it, and one that lost a part of itself says so. It says how long it is: a short piece takes under 1,000 characters and a long one over 20,000, and a score that would take more than 32,000, or whose file is over 2 MB, is offered as a file instead. Discord takes 2,000 characters in a message, and Outlook 8,192 in a link.
- `Ctrl+K`, then "Export MIDI", writes the score as it is played, with its repeats written out, for a program that plays or practises along. Dynamics and hairpins are in it as how hard each note is struck, the pedal as controller 64, and a "rit." or an "accel." as a tempo for each of its steps. Articulations are not: every note is held for its written length. A fermata is in it, as the slower tempo it is played at. A MIDI file's own pedal is read back as pedal marks under a piano's lower staff.
- A MIDI file opened from the library has no written notes, only keys struck and let go, so Gakufu works out how to write them: each quarter is divided into sixteenths or a triplet, whichever its notes are nearest to (or into thirty-seconds, in a file that is exactly in time), a piano on one track is split between the hands at middle C, and a staff has at most two voices. The import's report says how many notes were moved and how far, what was guessed, such as a key the file leaves out, and what was left out, such as drums and lyrics. How loud each note was played is not kept.
- "Play in" on the editing bar, or `Ctrl+K` then "Play in", writes what you play. Choose where it comes from, then press Start, which is when the browser asks to use the instrument or the microphone; Stop or `Esc` ends it, also while it is still starting, and so do closing the panel and leaving the score. So does unplugging what it hears, with what was played until then kept; with every MIDI instrument listened to, that is the one played last, or the last one connected. Playing in changes the score, so it needs Edit first.
  - **In time**, from a MIDI instrument or the microphone: a click counts in one or two measures, or up to a pickup (a pickup of one beat in 4/4 is counted "one, two, three" and played on four), then you play from the measure the cursor or the selected note is in, or the first of the selected measures, at the score's tempo or a slower one you type. The notes appear as you play, in the selected staff and voice, and a line shows where the click is. Each note is moved to the nearest eighth, sixteenth, or eighth-note triplet, whichever you chose as the shortest note, and written the way an opened MIDI file is, with ties over the barlines and rests in the gaps. A measure you play notes in is replaced whole, in that voice; one you rest through is left as it was, and measures are added when you play past the end. A note struck during the count is left out, unless it is only a moment early for the first beat. Nothing else changes the score while a take runs. The whole take is one step for Undo. The click keeps one tempo and does not follow you, and it can be silent after the count.
  - **Recorded**, from the microphone, for what one line can't hold: chords, and two hands, on a piano or a guitar. Choose "Microphone, chords (slower)". The count and the click are the same, with the same delay taken off; Stop or `Esc` ends the recording, which is then written down as one take from the measure it started in, and as one step for Undo. A piano's take goes to the selected staff or to both, split at middle C, by the same choice a MIDI instrument has; a guitar's to its staff, with at most six notes at once; a recorder's is written as one line. Notes outside the instrument's range are left out. Writing it down took three seconds for twenty seconds of playing and seven for a minute where it was measured, in Chrome on a desktop computer, and the panel shows how far it is; the page can be read and scrolled meanwhile, and the score changes only when the take goes in. Cancel drops the take at any moment and leaves the score as it was, and so does leaving the score. Closing the panel ends a recording too, and once it has ended, neither that nor `Esc` keeps it from being written. Opening Options or Transpose ends nothing. A recording ends by itself after five minutes.
  - What hears a recorded take is Basic Pitch, a model made by Spotify, run in the page, and it makes mistakes that are yours to correct. Measured on recordings of a slow piano piece, of guitar chords, and of a guitar melody, about one note in ten was missing and about one written note in thirteen was never played; of a fast piano piece it lost more than a third of the notes. Slow, steady playing to the click reads best. A measure with a note the model was unsure of is tinted, as in a score read from a PDF, until one of its notes is changed, it is played again, or it is passed as right with `Enter`, and `F8` goes to the next; a missing note, and most notes that were never played, have no mark. The microphone hearing the click costs notes and adds others: with a dry click at half the piano's loudness, on 140 notes of the slow piano piece, those missed went from 15 to 25, and those never played from 3 to 22. So wear headphones, or turn the click off after the count.
  - The model, the runtime it needs, and the code that runs them, 2.2 MB as files and between 0.7 and 1 MB as a server sends them compressed, are not part of what the app loads when it opens: they are fetched the first time Start is pressed with this source, and then kept in the browser, so that from then on it works with no network. The recording stays in the page, is never sent anywhere, and is dropped as soon as its notes are written or the take is cancelled.
  - **In steps**, from a MIDI instrument: no click. Each key writes a note at the cursor with the length the editing bar shows, just as its letter key would, at the octave you played and spelled in the measure's key; keys held together make a chord, as long as each is struck within two seconds of the last. Lengths, rests, and the arrows work as they do while typing.
  - A MIDI instrument is heard exactly: every key, with when it went down and came up, so chords are written. A piano part's take goes to the selected staff, or to both, split at middle C, when you choose that or have measures selected on both; what you chose last is kept for the next score. The sustain pedal and how hard a key was struck are ignored. Instruments are listed by name once the browser has been allowed to see them, and one plugged in later is found at the next Start; when the one you chose is gone, or another program holds it, Start says so. Web MIDI is in Chrome and Edge, and in Firefox on a computer, which asks to install its own permission add-on for the site first; Firefox on Android has none, nor has Safari, and so no browser on an iPhone or iPad, and Play in says so when Start is pressed.
  - For one line of notes, the microphone hears one note at a time, so a melody and never a chord, within the range of the part's instrument: a recorder's two octaves, a guitar from its lowest string to its top fret, a piano from C2 to C7. A squeak or any other sound outside the range is left out. The same note played again is heard as a new one when it is tongued or plucked afresh; tongued so softly that the sound hardly stops, it is heard as one long note. A guitar note is heard about a twentieth of a second after it is plucked, so eighths are a safer shortest note than sixteenths. The click is a tick of noise with no pitch, so that the microphone, which hears it too from speakers, takes none for a note; headphones keep it out of the microphone altogether. The first take plays four clicks to measure how late the microphone hears the speakers, and keeps the answer on the device for that microphone and those speakers, where the browser tells them apart. The panel says when it was last measured and can have it measured again, which headphones need when put on and when taken off if the browser can't tell; when the microphone can't hear the clicks, as with headphones on, the notes are timed by what the browser says. Two notes too close together for the shortest note are written as the longer of them. What the microphone hears of one line is turned into notes on the page as it is played and dropped: nothing is recorded, kept, or sent anywhere. It works in any browser that lets a page open the microphone, Safari included.
- "Paste a tab" in the library, or a paste anywhere on its page, makes a guitar score of a tab in plain text: four to eight lines of dashes, one for each string, with frets on them. Tunings, a capo, a key, a time signature, and chord names over the frets are taken from the text. A tab does not say how long its notes last, so that is guessed from how far apart they are, unless it has a letter for each note over the strings (`W`, `H`, `Q`, `E`, `S`, and `T` for a whole note to a thirty-second, with `.` for a dot). Triplets are never guessed. Techniques, such as hammer-ons and bends, words, and repeat signs are left out, and the import's report counts them.
- A chord sheet pasted the same way, words with chord names on a line over them or in brackets among them, as ChordPro writes them, becomes a guitar part that says where the fingers go: each chord is one strum held until the next, as notes and as tablature, with its name over it and the words sung to it under it. A chord is held in the shape the text gives for it, on a line such as `G 320003`, `Am: x02210`, or `Chords: G 320003 C x32010`, from the lowest string up, or else in its usual shape for the tuning. A shape that is not the chord it is given for is told of and not used, and a chord with no known shape is a name over rests. "Names over rests" in the panel makes a lead sheet without its melody instead: the chord names, each word with a place of its own, and rests where the melody would be, for you to write it in. A chord goes on the word it stands over, or the one after its bracket. One with three spaces or more between it and the next word is played before that word. A word is cut into syllables only where it is written with hyphens or has a bracket inside it. A chord sheet has no note lengths and seldom a bar line, so both are a guess, and the import's report says so first: 4/4 unless the text gives a time, a measure for each chord with the words up to the next chord, and a measure for the words before a line's first chord, but for up to three, which are sung at the end of the measure before and move no chord in it. A line of chords alone gives each chord a measure. Each chord written is one measure, however few words are on it, and a line of three chords, which is mostly a phrase of four measures, has its last chord held for a second, unless the next line has one chord that is none of the three, which is then the fourth, or the line itself says how long its chords last, with bar lines, beats, or a chord named twice. The import's report shows first how many measures that adds to those written, they are tinted until you change one or pass it with `Enter`, and `F8` goes from one to the next. "One, as written" in the panel adds none. A chord written twice in a row, as `A  A`, `| A | A |`, `| A | % |`, or `A / / / | / / / /`, is played for two measures. Where a line has bar lines, they are its measures: each has the chords and the words between two of them, one with only beats (`/` or `.`) goes on with the chord before it, and a `%` has the chords of the measure before. The title, a capo, a key, a time signature, and a tuning are taken from the lines before the music, from any line that names what it tells, such as "Capo: 2", or from ChordPro directives, and without a key the one that fits the chords best is taken. Chord names are kept as they are written, and one the app does not know is kept as well. Over a capo, or on a guitar tuned down as a whole, they are the names of the shapes held, so the notes and the key signature are written as they sound. Section names, repeat counts such as "x2", a list of the chords used under "Chords:", and comments are left out, and the report says where they were.
- A text with both, such as a chord sheet with a tab of its intro, becomes one score in the order of the text, with its tablature shown. A line of chords right over a tab is the tab's, and so are the words around it that have no chords, which are left out, but for a verse or a chorus with a blank line between it and the tab, which is sung. A tab without bar lines has its last measure filled up with rests before the words go on.
- The panel's Title, Composer, Tuning, Capo, and Key are read from the text where they are left empty, and what is typed in them comes before what the text says.
- "Send to Gakufu" brings a tab from its own page on Ultimate Guitar, since no site's page may read another's. It is a userscript, for Tampermonkey or Violentmonkey, that puts a button "Open in Gakufu" at the top of a tab's page, or a bookmark that does the same when it is pressed, also from an iPhone's Share button through the Shortcuts app. It opens Gakufu with "Paste a tab" filled in: the text, the title, the artist as the composer, the tuning, the capo, the key, and the shapes the page has for the chords, which are used as shapes written in a sheet are. "Bring a tab from its page" in the panel has the script, the bookmark, and the steps for each browser. It runs only on the page it is used on and reads what the site put in that page for showing the tab. That goes to Gakufu in the part of the address after the `#`, which a browser sends to no server. Tabs the site keeps for those who pay or sign in are left alone, and so is one whose page does not say that it is free. It needs Chrome or Edge 103, Firefox 113, or Safari 16.4.
- A score from musescore.com is downloaded there and opened with "Open a file".
- "Import PDF" in the library reads the music of a PDF, or of photos of its pages, in the page: choose the file, type which pages, such as `2 4-6`, or nothing for all, and press Read. It says which page it is on and how many staves it has read, Cancel ends it, and the score opens with a report of what the import dropped or changed. Nothing chosen is sent anywhere.
  - What reads the music is homr, run in the browser on one thread by Pyodide and ONNX Runtime; PDF.js draws a PDF's pages for it at 300 dots to the inch. It reads notes, rests, clefs, keys, and times, and makes mistakes that are yours to correct. It reads no lyrics, chord names, or titles.
  - Those come from the PDF itself, when a notation program made it and it holds them as words with their places: the title and the composer over the first system, tempo words over the measure they stand over, a chord name over the note it stands over, and lyrics under the notes of the top staff, a verse a line. A word goes onto a note only where that is sure: a chord name when one note is plainly the nearest under it, and a line of lyrics in a measure when it has a syllable for each sung note. The rest is counted in the import report. On a lead sheet it was tried with, 10 of 13 chord names were placed, all rightly, and 3 reported. A scan or a photo holds no words, which the report says, and the score is then named after its file; the script reads lyrics from a scan.
  - The pages it read are kept beside the score, as for a score from the script, with each measure's place found from the staves and bar lines homr saw. A measure is tinted when the model gave one of its notes or rests a probability of 0.8 or less, or when its notes don't add up, and so is a short first measure, which is read as a pickup and may be one that was misread. On 510 measures of the pages homr was tried with, 58 of them misread, 36 of the 47 at 0.8 or below were wrong, and 22 of the 463 above it.
  - What it runs on, 202 MB, is not part of what the app loads when it opens: it is fetched the first time Read is pressed, and each file is kept in the browser as it comes, so that from then on a PDF is read with no network. A page took about a minute where it was measured, and takes about 2 GB of memory.
  - A browser that says its device has less than 4 GB of memory is told to use the script instead, before anything is fetched. So is a browser that can't switch stacks in WebAssembly, which homr's Python needs to wait for its models: Chrome has it from 137, Firefox from 153, and Safari from 27.
  - Under it is another way, a script that reads the PDF on your own computer with Audiveris, lyrics included, and under that the import service.
- A measure whose notes don't add up to its time signature gets a bar over it in the colour of a problem, and with the cursor in it the status line says how much of it is filled. A pickup may be short, and so may the measure that makes a whole one with it. `F8` and `Shift+F8` go from one such measure to the next. In a score read from a PDF, the original page is shown beside it, the measures the engine was unsure of are tinted, and `Enter` passes the selected measure as right and goes to the next.

Scores are kept in the browser they were made in, as Gakufu's own JSON, and saved as they change. A browser may clear them by itself: Safari deletes what a site keeps after seven days of use without a visit to it, but not what an app opened from the Home Screen keeps. Gakufu asks the browser to keep them once there is a score of your own, and the library says so while the browser has not agreed. When the browser refuses to store a change, a bar across the page says so and offers a copy, and leaving the score saves one. `Ctrl+S` saves a copy of the open score as a Gakufu file, which "Open a file" in the library opens again, there or in another browser; the same button opens MusicXML or MIDI from another program and MuseScore's own `.mscz` and `.mscx` files, saved by MuseScore 3 or 4. An import opens with a report of what it left out or changed, and of the measures whose voices it tidied: voices with nothing printed at the same time are one, the rests of a voice with no notes beside another voice go unless one has a mark such as a fermata, and the voice with its stems up, or with no stems the higher one, is the first. Time a second voice leaves empty, or fills with rests the file hides, is not printed. A first measure shorter than its time signature is read as a pickup, though the file does not say it is one, unless its voices stop at different places, which is a mistake and stays marked as one. A keyboard part with a single staff in the file, by its name, its sound, or its MIDI program, becomes a piano part with an empty staff for the other hand; any other part with a single staff that is no guitar's becomes a recorder part. In the library, the three dots on a score's row change its instrument, share it as a link, save a copy, export MusicXML, MIDI, or a PDF through the browser's print window, or delete it; all but deleting are in “This score” too while the score is open. An instrument change can be taken back from the row until the score is edited, and a deleted score can be put back from where it was until the library is left.

Every push to `main` publishes the app with GitHub Pages, where it runs like anywhere else. The script that "Import PDF" links to writes an `.mxl` file and an `.omr` file beside the PDF, and "Open a file" takes both at once. A browser that has the app keeps its own copy, so a new version shows after one reload: the app says when one is ready.

### Keys

Every key, by the modes it works in; `?` lists those of the mode you are in. Where a mode gives a key a meaning of its own, that is what the key does there. On a Mac, `⌘` is `Ctrl`.

#### In every mode

| Key | What it does |
| --- | --- |
| `?` | Every key of this mode |
| `Z` | View mode |
| `←` or `H` | Previous note |
| `→` or `L` | Next note |
| `Shift+←` | Select to previous note |
| `Shift+→` | Select to next note |
| `Ctrl+←` or `[` | Previous measure |
| `Ctrl+→` or `]` | Next measure |
| `{` | Select to previous measure |
| `}` | Select to next measure |
| `Shift+Home` | Select to first measure |
| `Shift+End` | Select to last measure |
| `^` or `Home` | First measure |
| `$` or `End` | Last measure |
| `Ctrl+Alt+1` | Voice 1 |
| `Ctrl+Alt+2` | Voice 2 |
| `Alt+↓` or `J` | Staff below |
| `Alt+↑` or `K` | Staff above |
| `Ctrl+C` | Copy |
| `Space` | Play or pause |
| `P` | Fingering |
| `Ctrl+K` | Command list |
| `Ctrl+,` | Options |
| `F1` | Help |
| `Ctrl+P` | Print, or export PDF |
| `F8` | Next problem |
| `Shift+F8` | Previous problem |
| `Ctrl+S` | Save a copy |

#### While editing, in every mode but View

| Key | What it does |
| --- | --- |
| `:` | Type a line |
| `N` or `I` | Notes mode |
| `#` | Fingers mode |
| `W` | Lyrics mode |
| `Q` | Chords mode |
| `M` | Measures mode |
| `Esc` | Back a step |
| `S` | Slur |
| `Shift+S` | Staccato |
| `Shift+V` | Accent |
| `Shift+N` | Tenuto |
| `Shift+O` | Marcato |
| `Shift+Y` | Fermata |
| `Ctrl+A` | Select every measure |
| `Ctrl+Z` or `U` | Undo |
| `Shift+U` or `Ctrl+Shift+Z` | Redo |
| `Ctrl+B` | Add a measure after |
| `Enter` | This measure is right |

#### In Normal and Measures

| Key | What it does |
| --- | --- |
| `V` | Select |
| `Shift+R` | Hold through rests |
| `Shift+X` | Halve, rest after each |
| `Shift+M` | Make this staff one voice |
| `<` | Crescendo |
| `>` | Diminuendo |

#### View mode

| Key | What it does |
| --- | --- |
| `E` | Edit the score |
| `M` | Select this measure |

#### Notes mode

| Key | What it does |
| --- | --- |
| `A` | Note A |
| `B` | Note B |
| `C` | Note C |
| `D` | Note D |
| `E` | Note E |
| `F` | Note F |
| `G` | Note G |
| `O` | Stack |
| `0` | Rest |

#### Fingers mode, on a piano staff

| Key | What it does |
| --- | --- |
| `1` | Finger 1 |
| `2` | Finger 2 |
| `3` | Finger 3 |
| `4` | Finger 4 |
| `5` | Finger 5 |
| `~` or `X` | Next finger, other side |

#### Fingers mode, on a guitar staff

| Key | What it does |
| --- | --- |
| `0` | Open string |
| `1` | Fretting finger 1 |
| `2` | Fretting finger 2 |
| `3` | Fretting finger 3 |
| `4` | Fretting finger 4 |
| `P` | Plucking finger p |
| `I` | Plucking finger i |
| `M` | Plucking finger m |
| `A` | Plucking finger a |

#### Fingers mode, on a piano or guitar staff

| Key | What it does |
| --- | --- |
| `-` | No finger for this note |
| `⌫` | Remove the note’s fingers |

#### Lyrics mode

| Key | What it does |
| --- | --- |
| `Space` | Keep word, next note |
| `Tab` | Keep words, next note |
| `-` | Carry word on with a hyphen |
| `↓` | Next verse |
| `↑` | Previous verse |

#### Chords mode

| Key | What it does |
| --- | --- |
| `Tab` | Keep symbol, next note |
| `Space` | Empty box: next note |

#### In Lyrics and Chords

| Key | What it does |
| --- | --- |
| `Shift+Tab` | Keep text, note before |
| `⌫` | Empty box: note before |
| `Esc` or `Enter` | Keep text, back to Normal |

#### Measures mode

| Key | What it does |
| --- | --- |
| `M` | Both staves, or one |
| `←` or `H` | Previous measure |
| `→` or `L` | Next measure |
| `Shift+←` | Select to previous measure |
| `Shift+→` | Select to next measure |
| `A` | Hold chord a measure more |
| `Shift+A` | Hold chord a measure less |
| `R` | Repeat signs |
| `1` | First ending |
| `2` | Second ending |

#### In Normal and Notes

| Key | What it does |
| --- | --- |
| `1` | Length: 64th note |
| `2` | Length: 32nd note |
| `.` | Dot |
| `Ctrl+3` | Triplet |
| `Shift+C` | Add C to the chord |
| `Shift+D` | Add D to the chord |
| `Shift+E` | Add E to the chord |
| `Shift+F` | Add F to the chord |
| `Shift+G` | Add G to the chord |
| `Shift+A` | Add A to the chord |
| `Shift+B` | Add B to the chord |
| `Alt+↓` or `J` | Note below, then staff below |
| `Alt+↑` or `K` | Note above, then staff above |
| `;` | One note: next up |
| `,` | One note: next down |

#### In Normal, Notes, and Measures

| Key | What it does |
| --- | --- |
| `3` | Length: 16th note |
| `4` | Length: eighth note |
| `5` | Length: quarter note |
| `6` | Length: half note |
| `7` | Length: whole note |
| `↑` or `Shift+K` | Up a step |
| `↓` or `Shift+J` | Down a step |
| `Ctrl+↑` or `Ctrl+Shift+K` | Up an octave |
| `Ctrl+↓` or `Ctrl+Shift+J` | Down an octave |
| `+` | Sharpen |
| `-` | Flatten |
| `⌫` | Delete |
| `Ctrl+X` | Cut |
| `Ctrl+V` | Paste |
| `Ctrl+⌫` | Delete the selected measures |

#### In Normal, Notes, and Fingers

| Key | What it does |
| --- | --- |
| `T` | Tie |

#### In Normal and Measures, on a piano staff

| Key | What it does |
| --- | --- |
| `Shift+P` | Pedal |

## Layout

- `packages/core` is the score: its model, tick arithmetic, every edit as a function from a score to a new score, MusicXML and MIDI import and export, MuseScore, text tab, and chord sheet import, the notes a score sounds, what was played to a click written as notes, the pitch tracker that hears one line in sound, the rules that make a take of what a transcriber heard, and sample scores. It is pure TypeScript with no DOM and imports nothing from the other packages, so everything in it runs under Node's test runner.
- `packages/render` draws a score with VexFlow, one SVG to a system, and says where each note is on the page. It redraws only the systems whose measures changed.
- `packages/playback` plays a performance from `packages/core` through the Web Audio API, and the click a take is played to, on the same audio clock. Three sounds it makes itself; the others it plays from recordings, which are in no folder of this repository but in its release `sounds-1`, copied unchanged from the repositories they were published in. `samples/sets.ts` lists each recording with its SHA-256 and the commit it was copied from, and a build of the app, or its development server, fetches them from the release, whose address is in `samples/release.ts`, checks them, and keeps them in `packages/playback/node_modules/.cache/samples`. The first build on a computer therefore needs the network. The baroque recorder's recordings are long WAV files, of which the build serves the first 1.8 seconds of each, mixed to one channel.
- `packages/theory` names and reads chords, and works out guitar voicings, piano shapes, and recorder fingerings.
- `packages/transcribe` hears the notes of a recording with Basic Pitch, Spotify's model for chords and several notes at once, on TensorFlow.js in WebAssembly: it brings the sound to the model's sample rate, takes it through the model two seconds at a time, and makes notes of what the model gives, each with how sure the model was. The model's two files are in its `model` folder with their licence. It runs under Node as it does in a browser, and its tests run the model on a recording.
- `packages/reader` reads the music of a PDF or of photos in a web worker: it draws a PDF's pages with PDF.js, runs homr on each in Pyodide, with a stand-in for Python's `onnxruntime` that hands homr's models to ONNX Runtime Web, and gives the MusicXML homr writes with where each measure is on the page and how sure homr was of it. Six files of homr are changed for that: they are in its `homr` folder, under homr's licence and not this repository's, with a README that says what was changed. `src/files.ts` lists every file it runs on, with where the build downloads the large ones from and their SHA-256.
- `packages/omr-client` is what the app calls the import service with, and the types both sides share.
- `packages/send-to-gakufu` is the script that a tab's page is handed to Gakufu with, as a userscript and as a bookmark. `apps/web/sendToGakufu.ts` builds both beside the app, as `send-to-gakufu.user.js` and `send-to-gakufu.bookmarklet.txt`, and `packages/core/src/sheetFragment.ts` is the way the sheet is written in the address.
- `packages/omr-file` reads Audiveris's project files: the page images, and where each measure is on them.
- `apps/web` is the React app: the library, the editor, and its commands. `src/editor.ts`, `src/entry.ts`, and `src/changes.ts` hold every change a key makes as a function from one editor state to the next; `src/commands.ts` is the one list of commands and their keys, joined from a file for each kind, which the keyboard, the command list, the key hints, and the tables above are all read from by `src/lookup.ts` and `src/keys.ts`. `src/looks` holds one stylesheet for each look, and the fonts of two of them with their licences; `src/scoreActions.ts` is the one list of what is done with a whole score, which the library and “This score” both read.
- `services/omr` is the import service: it runs Audiveris on an uploaded PDF or image. Its README says how to run it.
- `tools/pdf-to-score` holds the scripts that turn a PDF into a score on one's own computer. Its README says what they download and what has been tried.
- `fixtures/musicxml` holds the scores the MusicXML tests import, and `fixtures/pdf` a page to try the import service on, each with its source and licence.
- `fixtures/audio` holds a recording of guitar chords with the notes played in it, which the model is tested on, with its source and licence.
- `fixtures/musescore` holds MuseScore files and MuseScore's own MusicXML export of each, which must import as the same score. Its README says where each is from; `tools/verify/musescore.sh` makes them again.
- `fixtures/expected` holds what MuseScore, music21, and Verovio make of the same scores, which the tests compare Gakufu's reading, playing, transposing, drawing, and chord names with. Its README says where Gakufu differs on purpose and what does not agree yet; `tools/verify` makes it again.

Packages export their TypeScript source directly; nothing is built before it is used.
