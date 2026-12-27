# Reference answers

What established music programs make of the scores in `fixtures/musicxml` and of the files here. The tests compare Gakufu with these answers, so they run without the programs. No answer was written or corrected by hand.

| Answers | What they say | Made by | Compared in |
|---|---|---|---|
| `reading/` | Every note's start, length, spelling, and MIDI number, by staff and measure | music21 10.5.3 | `packages/core/test/reference.test.ts` |
| `playing/` | Every note played: start, length (both in seconds), and MIDI number | MuseScore 4.7.7, through MIDI | `packages/core/test/reference.test.ts` |
| `transposing.json` | Each key signature and note of the fixtures moved by ten intervals, and by ten numbers of semitones to the simplest key | music21 10.5.3 | `packages/core/test/reference.test.ts` |
| `drawing/` | What each staff must show: clef, key, time, and for each note its line, accidental, value, dots, and beam | MuseScore 4.7.7 for the accidentals, music21 10.5.3 for the rest | `apps/web/test/browser/drawing.test.ts` |
| `key-signatures.json` | Where the signs of each key signature stand in each clef | Verovio 6.5.0 | `apps/web/test/browser/drawing.test.ts` |
| `chord-names.json`, `chord-symbols.json` | The name of every inversion of every triad and seventh chord, and the notes of every chord symbol both programs read | music21 10.5.3 | `packages/theory/test/reference.test.ts` |
| `recorder.json` | The baroque fingerings of soprano and alto | Dolmetsch's [text chart](https://www.dolmetsch.com/textfingeringchart.htm) | `packages/theory/test/reference.test.ts` |

## Files

- `suite/` holds files from the [MusicXML test suite](https://github.com/cuthbertLab/musicxmlTestSuite) at commit `0618bdee`, under the MIT licence in `suite/LICENSE`. Those that `tools/verify/audible.py` names in `make.sh` are changed: each has notes where the suite has rests, so the order of its measures can be heard.
- `scores/` holds scores made for the drawing check by `tools/verify/drawing_scores.py`, and `whole-rest-in-three-four.musicxml`, written by hand.

## Making them again

`tools/verify/make.sh` makes everything here but the copied files of `suite/`; its first lines say what it needs. MuseScore needs a display, which `xvfb-run` gives it.

## Where Gakufu differs on purpose

- An import keeps two voices to a staff and no cue notes, and its report says so. The test lists each note this leaves out.
- No note is given three sharps or flats: music21's B triple flat is written as the A flat it sounds like.
- `brahms-scheiden-und-meiden` is played otherwise: MuseScore holds a tie from a first ending into the second, which is not what is played next.
- `puget-adieu-cousine` and `zumsteeg-sehnsucht` have repeats played three and four times. Gakufu plays them twice, and the import's report says so.
- The accidentals are MuseScore's and not those of music21's `makeAccidentals`, which lets a natural in one octave stand for one in another.

## What does not agree yet

- A tie that skips over other notes to a later one, as in a chord built up note by note, is struck again and not held. `kralik-einleitung` and `quilter-prelude` have some, so their playing is not compared.
- A key signature that changes in the middle of a line is drawn in a bass staff where it would stand in the treble clef. `every-key-in-bass` shows it.
- A tied note gets its accidental again after a barline. `tied-accidentals` shows it.
- In 2/2, eighths that follow a quarter are drawn without a beam. `beams-after-a-quarter-in-two-two` shows it.
