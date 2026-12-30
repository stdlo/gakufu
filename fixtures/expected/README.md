# Reference answers

What established music programs make of the scores in `fixtures/musicxml` and of the files here. The tests compare Gakufu with these answers, so they run without the programs. No answer was written or corrected by hand.

| Answers | What they say | Made by | Compared in |
|---|---|---|---|
| `reading/` | Every note's start, length, spelling, and MIDI number, by staff and measure | music21 10.5.3 | `packages/core/test/reference.test.ts` |
| `playing/` | Every note played: start, length (both in seconds), and MIDI number | MuseScore 4.7.7, through MIDI | `packages/core/test/reference.test.ts` |
| `midi/` | The MIDI files `playing/` is read from, for the import of MIDI | MuseScore 4.7.7 | `packages/core/test/reference.test.ts` |
| `held/` | The same as `playing/`, with every fermata left in and held | MuseScore 4.7.7, through MIDI | `packages/core/test/reference.test.ts` |
| `midi-with-instruments/` | A MIDI file with its instruments named, which MuseScore gives notes let go a little early | MuseScore 4.7.7 | `packages/core/test/reference.test.ts` |
| `transposing.json` | Each key signature and note of the fixtures moved by ten intervals, and by ten numbers of semitones to the simplest key | music21 10.5.3 | `packages/core/test/reference.test.ts` |
| `drawing/` | What each staff must show: clef, key, time, and for each note its line, accidental, value, dots, and beam | MuseScore 4.7.7 for the accidentals, music21 10.5.3 for the rest | `apps/web/test/browser/drawing.test.ts` |
| `key-signatures.json` | Where the signs of each key signature stand in each clef | Verovio 6.5.0 | `apps/web/test/browser/drawing.test.ts` |
| `chord-names.json`, `chord-symbols.json` | The name of every inversion of every triad and seventh chord, and the notes of every chord symbol both programs read | music21 10.5.3 | `packages/theory/test/reference.test.ts` |
| `recorder.json` | The baroque fingerings of soprano and alto | Dolmetsch's [text chart](https://www.dolmetsch.com/textfingeringchart.htm) | `packages/theory/test/reference.test.ts` |

## Files

- `suite/` holds files from the [MusicXML test suite](https://github.com/cuthbertLab/musicxmlTestSuite) at commit `0618bdee`, under the MIT licence in `suite/LICENSE`. Those that `tools/verify/audible.py` names in `make.sh` are changed: each has notes where the suite has rests, so the order of its measures can be heard.
- `scores/` holds scores made for the drawing check by `tools/verify/drawing_scores.py`, and `whole-rest-in-three-four.musicxml` and `fermatas.musicxml`, written by hand.

- `midi/` holds what `mscore -o NAME.mid NAME.musicxml` makes of each score after `tools/verify/plain.py` has taken out what the two do not both play alike. `midi-with-instruments/hensel-bitte.mid` is made straight from `fixtures/musicxml/hensel-bitte.mxl`.
- `midi/` and `playing/` are made with the fermatas taken out as well, though Gakufu holds them. A MIDI file says a fermata as a slower tempo for a while, and the import of MIDI spreads a tempo that changes inside a measure over the whole of it, so it is compared on files with none. `held/` is the playing of the three scores whose fermatas are compared, made the same way with the fermatas left in: MuseScore plays a note or rest under one at half the tempo until the next note or rest starts in any voice or staff, and so does Gakufu. A score that has an answer there is played and exported against it.

## Making them again

`tools/verify/make.sh` makes everything here but the copied files of `suite/`; its first lines say what it needs. MuseScore needs a display, which `xvfb-run` gives it.

## Where Gakufu differs on purpose

- An import keeps two voices to a staff and no cue notes, and its report says so. The test lists each note this leaves out.
- A keyboard part with one staff in its file gets an empty one for the other hand, as in `foster-jeanie`, `joplin-entertainer`, and `piano-range`. The tests leave it out or expect it by name.
- No note is given three sharps or flats: music21's B triple flat is written as the A flat it sounds like.
- An imported MIDI file keeps two voices to a staff. Where its notes need three, in `kralik-einleitung`, `quilter-interlude`, and `quilter-prelude`, each keeps its start and pitch but some get another length, which the import's report counts. The test lists each.
- `brahms-scheiden-und-meiden` is played otherwise: MuseScore holds a tie from a first ending into the second, which is not what is played next.
- `puget-adieu-cousine` and `zumsteeg-sehnsucht` have repeats played three and four times. Gakufu plays them twice, and the import's report says so.
- Gakufu plays tempo words, jumps, dynamics, hairpins, and the pedal, which the answers know nothing of: `tools/verify/plain.py` takes them out of what MuseScore plays, since it reads tempo words and jumps from a MusicXML file as plain text, and the others change how loud a note is or how long it rings, which is not compared. So the test takes the same marks out of each score before it compares its playing, and `packages/core/test/performance.test.ts` has the tests of how they are played. An exported MIDI file is compared twice: with what Gakufu plays of the whole score, and without the marks with the answer.
- The accidentals are MuseScore's and not those of music21's `makeAccidentals`, which lets a natural in one octave stand for one in another.
- A note back in the key after a measure that altered it is drawn with its accidental, as a reminder, which MuseScore leaves out. The drawing test passes over a sign the answer lacks only on a line that had an accidental in the measure before, and only where it is the key's own.

## What does not agree yet

- A tie that skips over other notes to a later one, as in a chord built up note by note, is struck again and not held. `kralik-einleitung` and `quilter-prelude` have some, so their playing is not compared.
