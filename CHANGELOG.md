# Changelog

What changed for whoever uses Gakufu, one line a change. Each line is under the kind of thing it changed, the newest first.

## Unreleased

### Writing music

- Words at a note and rehearsal marks: `text pizz.` writes words over the selected note and `expression dolce` under it in italics, `rehearsal A` puts a boxed mark over the measure, and MusicXML and MuseScore files keep theirs, with `Ped.`, `8va` to `loco`, and a dynamic’s letters written as words read as the pedal, an octave line, and the dynamic; words typed that spell such a mark are refused with what writes it.
- A guitar’s note pasted on another instrument’s staff leaves its string and fret behind, as it does its fingers.
- A syllable held with `_` in the verses’ text is held under a slur or under none: its line is drawn, the text has the `_` when it is opened again, and MusicXML keeps it both ways. A Gakufu file with one opens only in this version or a later one.
- The words of the verses typed, pasted, or mended as one text, with `Shift+Enter` in the lyric box or “As text” on the bar under the score: a hyphen in a word at each syllable, `_` to hold one for another note, `*` to pass a note, and a blank line for the next verse, drawn on the notes as they are typed and kept as one change.
- “Split words” in the verses’ text puts a hyphen at each syllable of the words that have none, and “Hold along slurs” holds a syllable along each slur.
- `Alt` with `Right` or `Left` in Lyrics moves a verse’s words, from the note on, one note later or earlier.
- In Lyrics a space or `Tab` goes past a rest and a note tied from the one before, what is typed under a note takes the place of its word, and a new verse starts under the first word.
- In Lyrics the bar under the score has keys for the hyphen, the verses, moving a verse’s words, and the verses as text, which a phone's keyboard has none for.
- A key of the lyric box chosen from the command list is done, where it was refused.
- “More”, at the right end of a phone’s editing bar, lists what stands furthest along it: Measure, Marks, Line, Transpose, Play in, and the voices.
- Selecting has a key and a name: `V`, or “Select” on the bar under the score, holds it on, where `H`, `L`, the arrows, and a click take more or fewer notes, or measures in Measures, until `V` or `Esc`. The status line says Select and how many while several are selected, however they were, and a change leaves them selected. `Shift` with `H` or `L` no longer selects, and View is on `Z`.
- `Esc` goes back a step: out of selecting first, and then from a mode to Normal.
- One note of a chord is picked with `;` going up and `,` going down, in Notes as well as Normal, or with “One note” on the bar under the score; the status line names it, and `Esc` takes the whole chord again. A switch in Options has `J` and `K` go through a chord’s notes before the next staff.
- A switch in Options has the arrow keys do what `H`, `J`, `K`, and `L` do, and every list of keys and tooltip then says so. `Ctrl+Shift+K` and `Ctrl+Shift+J` move a note an octave, for a keyboard with no arrow keys.
- Guitar tablature is shown and hidden by `tab` on the typed line and from “This score”; `Shift+T` no longer does it, so that Shift with a letter always changes the music.
- The status line says while a score is playing, and `Esc` stops it; a score opened from a link is named as one there until it is kept.
- A longer length for one note is refused, with the reason, where it would take the place of a note after it, in its measure or past the barline, as it is for several notes; it still goes over rests.
- A key or a press that changes nothing says why: a length the note has already, which no longer leaves a step for Undo, a dot with several notes selected, `Shift` with up or down, a move past either end of the score, a voice that is not there, a step on a rest, Undo with nothing to undo, and `Enter` where no measure waits for a look.
- In Notes the bar under the score has the octave buttons, for a mouse.
- Stack is named on the status line as a part of Notes, `NOTES · STACK`, and ends when Notes is left.
- With one note of a chord picked, `Shift` with a letter adds that letter nearest the picked note, so a note goes under the top of a chord. A note the chord has already says so.
- Octave lines: `8va`, `8vb`, `15ma`, and `15mb`, typed, from `Ctrl+K`, or in Marks on the editing bar, put a line over or under the selected notes, the notes under a line are written an octave or two from where they sound, and Gakufu, MusicXML, and MuseScore files, and copied passages, keep the lines.
- "Fewer ledger lines here" puts the runs of notes that are written more than three ledger lines from their staff under an 8va over a treble staff or an 8vb under a bass staff.
- An edit that would put a note under octave 0 or over octave 9 is not made, and says so: a score with such a note could be saved but not opened again.
- A note dragged up or down by its head with the mouse moves by steps, as one step for Undo; Escape during the drag puts it back.
- Steps, octaves, and accidentals stop at the range of the part’s instrument, and nothing writes a note that a Gakufu file has no room for.
- A click or a tap on one note of a chord picks it, to move, sharpen, flatten, finger, cut, or delete it alone, over the chord’s other notes; `;` picks from the keyboard.
- The bar under the score is there with a mouse too, and has Copy, Cut, Paste, select everything, and “Add note”, which adds a note to a chord or puts one on a rest.
- The status line says how many notes are selected and what applies to all of them, and what Copy took; Copy, Cut, and Paste are in Notes too, and what was copied can be pasted into the next score opened.
- Menus for what was only in the command list or on the typed line: Measure and Marks on the editing bar, and Rests on the bar under the score. Transpose has every distance.
- "Clef from here", in `Ctrl+K` and on the typed line, changes the clef at the selected note, and in Measures at the first selected measure. Setting the clef from before a change removes it. A typed or clicked note, a guitar's finger slot, and the fingering panel go by the clef where the note is.
- A measure added before the first is in the clef the first one starts in.
- Notes mode begun on a note picks that note's length, where a pitch typed over it had the length last chosen and could run over the notes after it.
- With Stack on, a note goes into the selected note or chord, whether it was just written or gone back to, where it replaced that note or went after it. The cursor with the plus stands at the chord it goes into, and Delete takes that chord.
- `A` in Measures mode holds a measure's chord for one measure more, and `Shift+A` for one less.
- `{` and `}` select a measure back and on, `Shift+Home` and `Shift+End` to the first and the last measure, and `Ctrl+A` every measure on every staff of the part.
- `Shift+M` makes one voice of a staff's two in the selected measures, which also takes the voices of nothing but rests off a score already in the library, and names the measures that need both with the reason of each.
- `Shift+R` holds every selected note through the rests after it, `Shift+X` cuts every selected note in half with a rest after it, and a length key gives its length to every selected note, each in one step for Undo. In Measures `3` to `7` give a length to every note of the measures.
- Delete pressed on a rest takes it out: one of the first voice goes into the note before it, which is held through it, and one of a second voice is no longer printed. A second voice with no note left is gone. The status line says what each press did, and a key held down, or pressed once too often, takes no note after the rest.
- The composer is set with `:` and `composer`, or with “Name the composer” in the command list.
- With the cursor in a measure that does not add up, the status line says how much of it is filled, and the line that follows the sound is no longer in the colour of a problem.
- Repeat signs and endings are put on measures with `R`, `1`, and `2` in Measures only, which keep to what print has; the four older commands for a lone sign or ending are gone, and `R` takes a third ending off too.
- Deleting or adding measures in a repeat keeps its signs and endings whole: a sign on a deleted measure moves to the nearest one left, a measure added among the endings is under one, and what is left is played in the order it was.
- A click on another note while typing lyrics or a chord symbol moves the box there.
- `O` stacks notes into a chord only in Notes mode, and stacking ends when the mode is left.
- `?` lists the keys of the mode you are in, and a key that does nothing there says so, with the mode where it works.
- `:` opens a line to type a key, a time, a clef, a tempo, a note's fingers, or the title on, which says what `Enter` will do as it is typed, or why it can't.
- `^` and `$`, or `Home` and `End`, go to the first and the last measure.
- `Shift+U` redoes, as `U` undoes.
- `Esc` goes back to Normal from any mode, keeps what was written, a word in the lyric box included, and stops there: viewing is reached with `V` or the View button.
- A word undone from the button is undone in the lyric box too, which kept it and wrote it again.
- A tempo that is no number of beats a minute, or one no score holds, is refused, where it took the tempo off or was kept.
- Every tool of the editing bar has one place in every mode: one that does nothing in the mode that is on is dimmed, and says where it works when it is pressed. All of them fit a window 1200 pixels wide, and on a narrower one the edge is shaded while there is more past it. On a phone the tools that work in the mode come first.
- Measures mode on `M`: the measure is selected whole and boxed, `M` again takes it on both staves of the part, `H` and `L` go by measure, and `R`, `1`, and `2` put repeat signs, a first ending, and a second ending on the selected measures, always as print has them. Delete, the marks, a slur, transposing, copying, and pasting act on both staves when measures are selected on both, and on a touch screen the signs are keys under the score.
- Editing is done in modes, as in a modal text editor: View, Normal, Notes, Fingers, Lyrics, Chords, and Measures. The mode's word stands at the start of the status line in a block of the mode's colour, the cursor on the page has the same colour and a shape of its own in each mode, hiding the key hints hides neither, and the editing bar has a button for each mode.
- Keys for writing without the mouse: `H` and `L` go from note to note, `J` and `K` from staff to staff, `Shift+J` and `Shift+K` move a note, `[` and `]` go by measure, `I` starts note entry, `U` undoes, `O` stacks typed, clicked, and picked notes into a chord, `Shift+T` shows a guitar's tablature, and `?` lists every key. Lyrics are now on `W` and chord symbols on `Q`.
- A double click on a note selects its measure.
- A Transpose button while editing, for a semitone, a tone, or an octave up or down.
- Scores open for viewing, where nothing changes them, with an Edit switch, undo and redo buttons, and a bar of note lengths and marks while editing.
- A mark over every measure whose notes don't add up to its time signature.
- Transposing the whole score with its key signatures, or the selected notes.
- Lyrics typed under the notes, in verses.
- Writing a score from the keyboard: notes, rests, chords, and tuplets typed over what is there, lengths, pitches, ties, slurs, articulations, dynamics, chord symbols, measures, keys, times, clefs, repeats, and endings, with undo for every change.

### Marks and fingers

- The dynamics `ppp`, `fff`, `fp`, `sf`, `sfz`, `fz`, and `rfz`, each played as it is meant, and `staccatissimo`, `breath`, and `caesura`, typed on the `:` line or chosen in Marks: drawn and kept through MusicXML and MuseScore files, where an import left them out.
- An arpeggio sign before a chord (`arpeggio`, `arpeggio down`), a tremolo's strokes through a stem (`tremolo 3`) or between two notes (`between 3`), and a glissando's line to the next note (`glissando`, `wavy glissando`), typed on the `:` line or chosen in Marks: drawn, played, and kept through MusicXML and MuseScore files, where an import left them out.
- Trills, mordents, inverted mordents, turns, and inverted turns, typed by name on the `:` line or chosen in Marks, with `wavy` for a trill's line and `ornament b` for the accidental over the sign: drawn, played from the tempo, and kept through MusicXML and MuseScore files, where an import left them out.
- Grace notes before a note or a chord, with a stroke through the stem or without: typed as `grace d` or `appoggiatura c# d slur` on the `:` line or in Marks, drawn, played before the beat or on it, and kept through MusicXML and MuseScore files, where an import left them out.
- Marks has a “?” that opens Help at how marks are played.
- Octave lines have a tool on the editing bar, an 8va beside the pedal: it opens 8va, 8vb, 15ma, 15mb, and “Fewer ledger lines here”, which were in Marks. A phone’s “More” lists it too.
- A lyric of several words is set in rows, narrower ones where the page is, so that words over rests and under strums stay on a phone's page, and a space or a hyphen is typed in it, where it moved on to the next note.
- The `:` line takes a dynamic, as `mf`.
- Jumps: segno, coda, To Coda, Fine, D.C., and D.S. with al Fine or al Coda are set on a measure, typed as `dc al fine`, files keep them, and playing follows them.
- Tempo words: "Allegro", "rit.", "a tempo", and the like stand over a measure, typed as `tempo Allegro` or `rit`, files keep them, and they set and change the speed when played. Those that give no speed, such as "Moderately", are kept and drawn.
- Hairpins: `<` and `>` put a crescendo or a diminuendo over the selected notes, files keep them, and the loudness follows them when played and in MIDI.
- Pedal marks: `Shift+P` puts the sustain pedal under a piano's notes as a line with a notch where it is retaken, files keep it, and it holds the notes when played and in MIDI. The pedal of a MIDI file is read from either hand's track.
- Pedal marks: `Shift+P` puts the sustain pedal under a piano's notes as a line with a notch where it is retaken, files keep it, and it holds the notes when played and in MIDI.
- `T` on either of two tied notes takes the tie off, and `S` on a note under a slur takes the slur off, where a slur could be left with one end. A slur drawn over another takes its place.
- A slur or a tie with no note to go to is refused with why, where it drew a curve into the air or did nothing.
- In Fingers on a recorder staff, the key hints and the `?` list no longer show `-` and `Backspace`, which only refuse there.
- `Shift+Y` puts a fermata on the selected notes, or takes it off.
- Fingers mode on `#`: a digit puts a finger on the note and goes on to the next, a chord takes one for each note from the lowest, `~` or `X` puts a piano's number on the other side of the staff, and on a guitar `0` to `4` fret and `P`, `I`, `M`, and `A` pluck. Every finger is tinted while the mode is on, and on a touch screen the fingers are keys under the score.
- Fermatas over a note or rest, or under a lower voice's: set with "Fermata: on or off", kept from an opened MusicXML or MuseScore file, written to MusicXML, and held when the score plays and in an exported MIDI file, where the time under one passes at half speed for every voice and staff alike.
- Finger numbers on a piano's notes, and a guitar's fretting numbers and plucking letters p, i, m, and a: typed with "Finger for this note", kept from an opened MusicXML or MuseScore file, written to MusicXML, and drawn clear of the notes, the slurs, and the rows under the staff.

### How the page is drawn

- A long score opens at once, and transposing one, changing its key, showing or hiding tablature, fingerings, or note names under its staves, changing every measure at once, undoing that, or changing the music's size no longer holds the page: the lines on the screen are laid out and drawn first, and the rest while nothing else is going on. Until then the score ends where it is laid out, and it grows to its full length within seconds.
- The words under a note, and a chord's name, stand at least a space clear of the next note's, where on a phone the words of two chords in one measure of rests were drawn over each other.
- The words of a measure before a change of key or time are set in rows that end before the warning of it at the end of their line.
- A clef that changes inside a measure is drawn small before the note or rest it changes at, with a staff space after it, and the notes after it stand where the new clef puts them, in every voice of the staff.
- The button of the mode that is on is in that mode's own colour alone, the same as the mode's block on the status line.
- What is said on the status line is a sentence in ordinary letters.
- Chord symbols stand clear of the beams and stems under them.
- The number of a triplet beamed under its notes, and a bracket, stand clear of the lyrics, the note names, and the chord symbols, which move out for them.
- The bracket of a tuplet in a second voice stands under the staff, where it was drawn over the first voice's notes.
- A guitar note with a fretting finger is marked as wide as its note when it is selected, where the mark reached the corner of the page.
- A triplet's number over high notes at the top of the page is no longer cut off.
- A measure too wide for the page is drawn closer to fit it, where its end was cut off.
- A guitar score says over its first line which capo and tuning it is for.
- An articulation stands at the head of its note when a beam turns the stem.
- A syllable held over several notes has a line to the last of them, and verses are numbered when there are several.
- A slur over notes with stems both ways runs over them all, and one that starts where another ends is drawn whole.
- Chord symbols have their flat and sharp signs inside too, as in m7♭5.
- Dynamics stand between the staves of a piano, and over sung notes.
- A whole rest hangs from the fourth line wherever it stands, and a measure of rest is one centred whole rest under a chord symbol too.
- A new key in the middle of a line is drawn for the clef of its staff, on a bass staff too.
- A repeat from the very beginning has no sign, and on a piano score the sign's lines run through both staves where it stands.
- A thin double barline stands before a new key, a second ending is open where the music goes on, and a single staff has no line at its left edge.
- A new clef is small and stands before the barline, in the measure before it. A line ends with a warning when the next one starts in another key or time.
- Eighth notes after a quarter in 2/2 are beamed.
- Ties into another voice, and ties that pass over other notes, are drawn.
- A note tied over a barline does not show its accidental again, and the next note of its kind does. A note back in the key after a measure that altered it is recalled by an accidental in parentheses.
- The rests the editor writes show the beats of the measure: a quarter rest in 6/8 only ever starts a beat, and 3/4 has no half rest.
- A tempo is shown and set in the beat of its time signature, such as a dotted quarter in 6/8, or in the note an imported file gives it in.
- Measure numbers leave a pickup out, as print does, and a last measure shortened by the pickup is not marked as short.

### Playing

- Play waits two seconds for a sound that is slow to start, such as in headphones without a wire, where it was opened again after less than one and could be said not to have started; a take from the microphone waits as long.
- Play no longer needs the app to be started again: where the device has left the page's sound dead, as an iPhone may once Gakufu has been in the background or another app has played, the press opens the sound afresh and plays on from where the score was paused.
- A score plays at once in the app's own sound while its recordings load, and changes over to them as it plays, where Play waited for them without a word. Recordings that come slowly are waited for, and each is kept as it comes; when nothing more comes for 40 seconds the score says so, and the next Play asks for the rest.
- When the sound fails or stops, the status line says why, with a “?” to Help, which shows the state of the sound as text to copy.
- The recordings of a sound that no part has any more are let go from memory.
- A sound is fetched afresh the next time it is asked for when one of its recordings stalled on its way, where it stayed stuck even after a reload.
- Each part has a sound, chosen in “This score” or from the command list, heard before it is chosen, and kept with the score: the app's own, or recordings of a grand piano, a nylon-string or steel-string guitar, a baroque recorder, or a flute, fetched when first used and kept for use with no network.
- On an iPhone or iPad a score is heard with the silent switch on, from iOS 17.
- A third ending in which the next repeat starts is played on a third pass, where its repeat was played only twice.
- When a score can't be heard, because the browser keeps the sound off until the page is touched or can't start it, the status line says why.
- A recorder's notes start with the tongue and leave a breath before the next, where they ran together as one held tone. Notes under a slur are joined, as a player would join them.
- The playback speed is a slider that says its percentage.
- Notes tied into another voice or staff sound once, and a second ending that starts a new repeat plays on both passes.
- Playback: hear a score with its repeats, ties, and tempo, from any note and at any speed, offline.

### Playing in

- A take whose sound stops under it ends and says so, with what was played kept, and the next one starts on a sound that works.
- On a busy or slow device the delay of the speakers is measured as it is, and notes played into the microphone are written at their time: sound the device skipped was left out of the count, so the delay came out short, or the clicks were said not to be heard.
- In Firefox, what is played into the microphone after a silence is written at its time, and the delay of the speakers is measured, where the silence was left out of the count.
- Playing in says that the browser's sound didn't start, where Start waited without a word in a Firefox whose sound was off.
- Play in records chords and two hands from the microphone and writes them down as one take, with the measures it was unsure of tinted; what hears them is fetched the first time it is used, and then works with no network.
- Play in takes a tempo in the beat of the measure, as the tempo command does: a dotted quarter in 6/8.
- Opening Options or Transpose no longer ends a take or step entry.
- Play in says when a MIDI instrument can't be opened because another program may hold it, goes on when an instrument that is not being played is unplugged, says that softly tongued repeats may be heard as one long note, and keeps whether a piano take goes to one staff or both.
- Playing one line in from a microphone, in time to a click, with no recording kept or sent.
- Playing in from a MIDI instrument: in time to a click, written as notes on an eighth, sixteenth, or triplet grid from the cursor's measure, or in steps, each key writing a note at the cursor.

### Opening, importing, exporting, and printing

- A chord sheet’s syllable that is longer than a score keeps is told of in what the import changed, as MusicXML’s is, where it was cut without a word.
- A title or a composer’s name longer than 1,000 characters is refused where it is typed, and cut by an import, which says so: a score with one saved a copy and shared a link that could not be opened.
- In Firefox, “Cancel” ends the fetch of the file that was arriving for reading a PDF, which went on to its end, up to 53 MB.
- A score opened with its pages is kept in a Safari private window too, and a file the browser can't store says why, where it said "null".
- Everything that may be wrong in a score is in one list, "To check", opened by a button that says how many are left: each line says what is wrong and where, goes to its measure, offers what can be done about it, and can be passed as right, with Undo.
- Each mark on the page for something to check is a tag with a word for its kind, which says the whole of it when pointed at; a measure that does not add up no longer has a bar in the colour of a problem, on the screen or in print.
- Verses past the 20th and syllables over 1,000 letters are left out of an import, which says so, where the copy saved of such a score could not be opened.
- What an import left out or changed is kept with the score, and is read again under the list of what to check.
- Notes a recorder or a guitar cannot play, and a jump that cannot be followed, are listed to check with the rest.
- `F8` and `Shift+F8` are "Next to check" and "Previous to check", `Enter` passes the one the selection is in as right, and `!` shows or hides the list.
- A measure read from a PDF that the engine was unsure of is no longer unsure once its notes are changed, and passing it as right is a step for Undo.
- A clef that changes inside a measure comes in from MusicXML and MuseScore files where it stands, and goes out in MusicXML. The import's report no longer lists it as dropped.
- A Gakufu file keeps a clef that changes inside a measure. Files are saved in version 2 of the format: one saved before opens as it did, and an older Gakufu says of a newer file that it is from a newer Gakufu.
- "Import PDF" reads the music of a PDF, or of photos of its pages, in the page itself, with nothing sent anywhere, shows the original page beside the score with the measures it was unsure of and a short first one tinted, and takes the title, chord names, and lyrics from a PDF that holds them as words: what reads it, about 200 MB, is fetched the first time Read is pressed and kept for use with no network.
- A PDF that is damaged or locked with a password says so, and Cancel ends the fetching of what reads it.
- "Paste a tab" has boxes for the composer, tuning, capo, and key, for what the text does not say or has wrong.
- Bringing a tab or a chord sheet straight from its page on Ultimate Guitar, with a userscript or a bookmark that opens it in "Paste a tab" with its title, artist, tuning, capo, key, and chord shapes.
- A Gakufu file opens with only what Gakufu knows of it, and one with texts, lists, or numbers of notes past any real score is refused.
- Sharing a score as a link that holds the whole of it, with nothing uploaded: whoever opens it sees the score at once and can keep it in their library.
- A short first measure in a MusicXML, MuseScore, or MIDI file that does not call it a pickup is read as one, and the import report says so. One whose voices stop at different places is still marked as a mistake.
- Importing MusicXML keeps a guitar chord's second note of one pitch on another string, as an open string beside a fretted one has.
- Up to three words before the first chord of a chord sheet's line are sung in the measure before, where they had one to themselves, and a chord that stands well before a word is played before it.
- In a chord sheet each chord written is one measure, and the last of three on a line is held for a second. The import says how many that adds, and tints them until each is changed or passed.
- A long note from a MIDI file, or one cut at a barline, is tied where a reader needs to see the beat: at the middle of a measure in 4/4, and at each dotted beat in 6/8.
- A second voice can come in during a measure and end before the barline with no rests printed there, and MusicXML keeps that on import and export: the time such a voice leaves empty in an imported file is no longer filled with printed rests. A rest a file hides is not printed there either.
- MusicXML files say which way the stems of two voices point, so other programs know the upper one.
- An imported score, such as one read from a PDF, has one voice where the page shows one: a voice of nothing but rests is taken off, voices that take turns are joined, and of two the upper is the first. The import report names the measures.
- The original pages go to the selected measure at once, with no sliding.
- The report of an import lists what was left out and what was changed, and says how often and where only when there is somewhere to look.
- A pasted chord sheet no longer plays the list of chords under "Chords:" or sings the words inside a ChordPro tab, reads a key such as "A (shapes G)", and keeps a verse without chords that stands before a tab.
- A piano part with one staff in a MusicXML or MuseScore file, such as a right hand's exercise, opens as a piano part with its fingerings and an empty staff for the other hand, where it became a recorder part. A part is a piano's when its name or its instrument is a keyboard's, or when it has no name and a piano's MIDI program.
- A score is printed in the same lines from a phone as from a wide screen, as wide as the paper, and the app says when the browser did not print.
- A script downloaded from "Import PDF" in the installed app is the script: the app's offline copy used to answer the download with its own page.
- "Export PDF" in a score's menu in the library, through the browser's print window.
- An import keeps later notes in time after a whole rest in a short measure, a duplet, or empty time.
- Saving a copy of a score as a Gakufu file, and opening one, to back scores up and move them between browsers.
- Opening an `.mxl` file together with its `.omr` file shows the original pages beside the score, with the unsure measures tinted.
- Turning a PDF into a score on your own computer, with a script for Windows, Mac, Linux, or WSL that "Import PDF" links to.
- Importing a PDF or a picture of sheet music through the import service, with the original page beside the score, the measures the engine was unsure of tinted, and keys to walk from one problem to the next.
- Making a guitar score from a chord sheet pasted into the library, words with chord names over them or in brackets among them: each chord strummed in the shape the text gives or its usual one, with tablature and the words under it, or as names over rests for a melody to be written in, any tab among them as notes, and a report that says first that the measures and the rhythm are a guess.
- Making a guitar score with tablature from a text tab pasted into the library, with a report of what was guessed, such as the rhythm, and what was left out.
- Opening a MIDI file as a score, with a report of how its notes were moved to fit the page and what was dropped.
- Exporting a score as a MIDI file, with its repeats written out as they are played.
- Opening MuseScore's own files (`.mscz` and `.mscx`), saved by MuseScore 3 or 4, with the same report.
- Importing MusicXML (`.musicxml` and `.mxl`) with a report of what was dropped or changed, and exporting it.

### Fingerings, the panel, and the instruments

- “Part as a new score” takes one hand or voice of a score into a new one for the piano, the recorder, or the guitar, with a recorder given the highest or the lowest note of each chord, and offers the octave or the key that fits. Changing the instrument of a part that can't be changed whole, as a piano's with notes on both staves, opens it in place of a refusal.
- The piano keys under the score are shown and hidden from the top bar in every mode, and while viewing: they light the selected notes or those that sound, slide to them where the screen is narrower, and write a note only in Notes; elsewhere a key just sounds, with those pressed with it, and not while a take is played in.
- The fingering panel shows a chord's usual shape first, such as C#m at the fourth fret, and before it the one the score has. Over a capo it shows a chord symbol as the shape it names, and says what it sounds as.
- The fingering panel begins with the instrument the score is for, and names its row that transposes.
- A piano part with music on its lower staff alone can be made a recorder's or a guitar's, once it is in a treble clef.
- `M` selects a whole measure, and a selected passage is shown as guitar tablature and as recorder fingerings in order.
- A part's instrument can be changed between piano, recorder, and guitar, from the editor's commands or the library.
- Chords are named from how their notes are spelled, and maj7#5 is known.
- A recorder score reads as its player reads it: a soprano's music sounds an octave above the page, an alto's where it is written, and commands change a part from one to the other and choose baroque or German fingerings.
- Note names under the notes.
- Recorder fingerings under the notes: a small diagram of the holes to cover under each note of a line.
- Guitar tablature under the staff of any score, not only a guitar's: for a piano, its right hand's line.
- On a guitar score, the neck beside the score with each note's string and fret, and tablature under the staff that can be hidden.
- A chord panel: how to play a chord or a note on guitar, piano, and recorder, with chord look-up and transposing.

### The library and the app

- Scores kept on all your devices: “Place”, in Options, takes the address of a place, a small server of your own or someone else’s. There is no account. A passkey or 24 words bring the scores back to another device or a cleared browser, and the place cannot read them. A change made on one device shows on the others within a minute, in a score that is open too. Lists stay on the device they were made on.
- The app’s icon is the round label with 楽譜 on it over staff lines, on a phone’s Home Screen and a desktop, and the label with its lines in a browser’s tab.
- On an iPhone or iPad, “Open a file” lets every file be chosen, a .gakufu among them, and a saved copy keeps its .gakufu ending.
- “Duplicate”, in a score's menu in the library, in “This score”, and in `Ctrl+K`, makes a second score with all that the first has, its original pages too.
- A tab left open while a newer build is published goes on opening files, importing, and showing Help until it is reloaded, where these could fail and blame the network. What can’t be fetched says to reload for the new build, or to check the network, whichever it is.
- Lists, in the library: a named list of scores for a lesson or a session, ordered by dragging or with the arrow keys, which opens on its first score for reading, says where you are, as “3 of 8”, and goes to the score before and after from an arrow in each corner, a finger drawn sideways, or `Shift+PgDn` and `Shift+PgUp`. Each score comes back at the line it was left at.
- Read, on the top bar while viewing, or `R`: the bars go, the music takes the width of the screen, and the screen stays awake where the browser can keep it so. A tap at the right or the left of the page, `PgDn` and `PgUp`, or the arrow keys turn a screen on or back, with the last line that was in sight at the top; a tap in the middle or `Esc` brings the bars back.
- `PgDn` and `PgUp` turn the page a screen on and back in every mode.
- While Help is open, only the button that opened it looks pressed, where every “?” in sight did.
- The typed line’s “?” opens Help over the line, which has what was typed and the keyboard again when Help closes, where the line closed and lost it.
- The Treatise look’s round label keeps the line that names the build clear of its black foot in a narrower window.
- A change is stored at once when the page is reloaded, closed, or left for another app, where one made in the half second before was lost, the words of an open verses’ text too.
- A change “This score” refuses while viewing is told of there with the Edit button beside it, and on a phone the menu no longer covers the only way on.
- “New score” has each sample score the library lacks, under “Sample scores”: a library begun before the recorder’s sample gets its Jingle Bells there.
- The top bar has every control in sight on a window or a tablet of any width: where its words do not all fit, those needed least give way to their icons.
- The status line’s key hints are whole, as many as there is room for, where the last was cut off.
- A build of the app fetches the sounds’ recordings from this project’s own release, and no longer from three other projects’ repositories.
- The Label look is drawn anew: the words on its buttons are small capitals, what is pressed or chosen is solid in the colour, a heavy rule closes the desk off from the bars, each score in the library is a sleeve with its spine showing and its title in the serif, and the round label has the hole for a spindle.
- Riso has a simpler print, a switch under the looks in Options: both inks in register, with no screen of dots, no discs at the foot of the library, and one disc for a round label.
- The top of the library is one row on a window wider than 820 pixels, two on a tablet held upright, and three on a phone, in every look, and nothing in it moves when the name is turned to kanji.
- The app says less: a label is a word or two, the status line a state and its keys, a refusal its reason in a few words, and a panel one fact; the explanations are in Help, which a “?” beside a panel’s heading opens at the right entry. Its search finds them too, and it opens over the panel, which keeps what was typed.
- With a finger, what is said names the button to press and not a key: “Paste” after a copy, “Pause” while playing, “Next problem” after an import.
- No words are smaller than 11 pixels in any look, and the piano’s button on the top bar has its word.
- The pictures of Options turn dark or light with the system when it changes while the app is open, where they stayed as they were until something was chosen.
- Under a contrast theme of Windows, the score's title and composer in Firefox, and a fingering's drawing in every browser, are in the look's ink on the look's ground, where a theme chosen against the system's left them white on white or black on black.
- A look's font is fetched when the look is first worn in Firefox and Safari too, where opening Options, or wearing another look, fetched it for the look's picture.
- The app fetches nothing from another site: the music's fonts come with it, where each start asked a font server for them, and Safari with no network showed a blank page.
- A library of many scores opens sooner, and a score's menu opens without a pause: the library lists its scores from a small record kept for each, where it read every score whole.
- The library is there sooner, most of all on a slow connection: the editor, the notation, and the music fonts are fetched after it, while the page is idle or when a score is first opened. A score opened before they are there shows its title and that it is opening, with the way back to the library.
- “This score” also has the title, the composer, a recorder's size and fingerings, and what an import was unsure of, with its original pages.
- Help, on the top bar and in the library, at the end of a phone's status line, and on `F1`: what is done first, what each mode is for, and where each thing is done, with its key, its button, and its typed word, and a search that knows other words for a thing, as bar for measure and louder for a crescendo.
- A key or button that does nothing where it is pressed has the button that would have worked beside what it says.
- Options has the choice of roomy or compact buttons again. On a phone compact now has smaller letters and less room between things, with every button as large as a finger, and a phone starts with it.
- The round label shows in the library from a tablet up, small where there is little room, and at the foot of Options on a phone, in each look's own form.
- With high contrast on Windows, what is pressed, chosen, or focused is shown in the system's own colours.
- Letters and buttons grow with the text size set in the browser.
- A look that could not be fetched is said, with the app in the Label look until then, and a look's font chosen in the first seconds of a first visit is kept for use with no network.
- A new library also has a tune for the recorder, the chorus of “Jingle Bells”, with its fingerings.
- Two more looks in Options. Treatise, after a graphic score of the 1960s: black on one white page, a heavy line under the top, two empty staves at the foot, and the colour kept for the cursor, the mode, and a notice. Riso, after a two-colour print: the colour picks a pair of inks, and the page is always light. Each fetches its font when it is first chosen.
- Options has “Score when dark” beside light or dark: a dark theme can leave the score on its light paper, white, cream, or grey as chosen, with dark notes and the app dark around it.
- Options is the app's alone, and shows each choice as a picture of what it gives: the four looks, light or dark, the colours in one row, three papers with a new dimmer grey, and the music at each size.
- “This score”, in the top bar of an open score, shares a link, saves a copy, exports MusicXML, MIDI, or a PDF, changes the instrument, and has the switches for what is shown under the staves, which were in Options. A score's menu in the library offers the same things, and Delete.
- A press on the build, in Options or on the round label, opens what changed, by the kind of thing and the newest first, with the reload when a newer build is ready. The list is fetched when it is first opened, and then opens with no network.
- Blue, teal, rose, and amber are a little darker on a light page, where a notice in them was too faint to read on some papers.
- When showing the page fails, it says so with a button to reload, and the score is saved as it was left, where the page went blank.
- Options links to the licences of what the app is made with.
- Keys have one name each everywhere: `Esc`, `←`, `→`, `↑`, `↓`, `⌫`, and on a Mac `⌘` for `Ctrl`. In the key hints they stand out from what they do.
- A new score needs a title, as a pasted tab does, and why a file was not opened is said under the library's header until something else is done.
- Options begins with what is shown under the staff of the open score.
- Why a file was not opened is said in the popover it was asked for in, where it was hidden under it.
- `Tab` goes round inside what has opened over the page, and closes a score's menu.
- Line and Commands look pressed while what they open is open, and the top bar's buttons stand in one place whatever the length of the title.
- Transpose and Play in stay open while the score under them is worked on, and leave it its keys.
- What a button opens stands under it, one at a time, with a heading and Close, and Escape gives the keyboard back to the button. New score, Import PDF, and Paste a tab open that way too, where they stacked up in the page, and what was typed in them is still there when they are opened again.
- The two sample scores are given once: a library emptied since stays empty, and says how to start a score.
- No key reaches the score while the command list or the typed line is open, where Tab let the next one through.
- When the browser refuses to store a score, a bar across the page says so with a button that saves a copy, and leaving the score saves one too, where the changes were lost. Undoing back to what was stored takes the bar away.
- A score deleted in the library can be put back for two days, from where it was or, on a later visit, from under the scores, and Delete no longer asks first. What another tab saves of it meanwhile is kept.
- A press that closes Options, a form, a menu, the command list, or the typed line does only that, wherever it falls, where it wrote a note, ran a tool, or opened a score too, and the grey note under the pointer goes when Notes is left by a key.
- The small crosses in the corners of the library and the page are gone.
- The notice of a newer version can be put off with Later.
- Options work in a browser that refuses to store them, until the page is closed.
- Options says which build is running.
- The library asks the browser to keep its scores, and says when the browser may still delete them.
- Options and Transpose have a Close button, and a button that was just clicked or tapped shows whether it is on.
- Light or Dark chosen in Options colours the whole page when the system is set to the other, where only the music changed.
- Every command in one searchable list, light and dark themes, and printing.
- A library of scores kept in the browser, saved as they change, with search.
- The app says when a newer version is ready and offers the reload that shows it, and an open tab looks for one each time it is looked at.
- The app's name in the library turns to 楽譜 and back at a click.
- A new look, after a record's printed label: a black or pale ground with one colour, square corners, small print in capitals, and a round label that names the build. Options has Style to go back to the plain one.
- Each score in the library has a menu: change its instrument, save a copy, export MusicXML or MIDI, or delete it.
- The app is published with GitHub Pages on every push to `main`.
- Options for how the app looks: theme, colour, paper, the size of the music and of the buttons, measure numbers, the 8 on an octave clef, and key hints.
- The app can be installed and opens with no network.

### On a phone

- With letters set larger in the browser, up to twice the size, nothing on a phone slides sideways: the top bar's buttons share its width, the keys under the score keep to theirs, and the round label at the foot of Options grows with its print.
- On a short phone, 600 pixels high or less, the score has half as much room again while notes are written: the modes are in “More”, first in its list, and the piano keys are a finger high.
- Two quick taps select the measure only when both are on one note: on two heads of a chord they pick one head and then the other.
- While editing, a finger lifted from a note it rested on selects on to it and says how much it took; on the other staff, as with `Shift` and a click, it says that a selection stays on one staff and offers both.
- On a touch screen a piano keyboard under the score writes notes in Notes mode, where there were letters and octave arrows: each key writes its own pitch, and shows the notes at the cursor or sounding. A button on the top bar shows it for a mouse.
- In Lyrics and Chords, the arrows under the score skip rests, as the space bar does.
- A phone's keyboard no longer covers the bars at the foot of the editor or the box that is typed in.
- A score's menu opened at the foot of a phone's screen comes into sight whole.
- On a phone the bars, the score, and what opens over them each scroll one way only: the editing bar slid up and down inside itself, a swipe on the row of modes slid the tools under it, and a swipe on a heading moved the page behind.
- On a phone the speed is a button in the top bar that opens its slider, where the slider had a row of its own, and the top bar is one row on the narrowest phones too, where View and Edit show the one that is not on.
- On a phone the status line is one line in every mode, a guitar chord in Fingers included.
- On a touch screen the guitar's neck is drawn at a finger's size while editing, and on the narrowest phones the letters stand in two rows, so each is as wide as a finger.
- Lyrics go on to the next note at a space or a hyphen with a phone's keyboard too.
- On a phone, a score's menu and the command list stay open until something is chosen, Escape closes them wherever the focus is, and exported files can be saved.
- A tablet, which may have a keyboard, shows the keys of the commands. A phone does not.
- On a phone, every button is on the screen, large enough for a finger, and named for a screen reader.
- On a phone, a finger or a pen scrolls the score without writing notes on it, two fingers zoom it, a double tap selects a measure and does not zoom, and typing in a text box does not zoom either.
- On a phone, a bar under the score with the letters, a rest, the arrows, octaves, and delete, for writing and changing notes with no keyboard.
