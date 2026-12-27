"""Writes the MusicXML scores the drawing check opens, one for each thing that
a beginner has to be able to trust.

python drawing_scores.py OUT
"""

import sys
from pathlib import Path

from music21 import (
    clef,
    converter,
    instrument,
    key,
    metadata,
    meter,
    note,
    stream,
    tie,
)


def score(title, staves):
    whole = stream.Score()
    whole.metadata = metadata.Metadata(title=title, composer="Test")
    for staff in staves:
        whole.insert(0, staff)
    return whole


def staff(bars, time="4/4", of=clef.TrebleClef, sharps=0, player=None):
    """One staff from TinyNotation, a bar to a string; a bar with "|" in it
    has two voices."""
    part = stream.Part([player or instrument.Recorder()])
    for number, bar in enumerate(bars, 1):
        measure = stream.Measure(number=number)
        if number == 1:
            measure.append([of(), key.KeySignature(sharps)])
            measure.append(meter.TimeSignature(time))
        voices = [
            converter.parse(f"tinyNotation: {time} {text}").flatten()
            for text in bar.split("|")
        ]
        for index, voice in enumerate(voices, 1):
            notes = [one for one in voice.notesAndRests]
            if len(voices) == 1:
                measure.append(notes)
            else:
                measure.insert(0, stream.Voice(notes, id=str(index)))
        part.append(measure)
    join_ties(part, bars)
    return part


def join_ties(part, bars):
    """TinyNotation reads each bar alone, so a tie over a barline, a "~" at
    the end of a bar, is made here."""
    written = list(part.getElementsByClass(stream.Measure))
    for bar, before, after in zip(bars, written, written[1:]):
        if bar.endswith("~"):
            last = before.recurse().notes.last()
            last.tie = tie.Tie("continue" if last.tie else "start")
            after.recurse().notes.first().tie = tie.Tie("stop")


def scales(of, octave, player):
    """A rising scale in each key from seven flats to seven sharps."""
    part = stream.Part([player])
    for number, sharps in enumerate(range(-7, 8), 1):
        measure = stream.Measure(number=number)
        if number == 1:
            measure.append([of(), meter.TimeSignature("4/4")])
        signature = key.KeySignature(sharps)
        measure.insert(0, signature)
        major = signature.asKey("major")
        tonic = major.tonic.name
        scale = major.getPitches(f"{tonic}{octave}", f"{tonic}{octave + 1}")
        measure.append([note.Note(p, type="eighth") for p in scale])
        part.append(measure)
    return part


def every_step(low, high, of, player):
    """The natural notes from one pitch to another, four to a bar."""
    steps = []
    lowest, highest = note.Note(low), note.Note(high)
    for number in range(
        lowest.pitch.diatonicNoteNum, highest.pitch.diatonicNoteNum + 1
    ):
        step = note.Note(type="quarter")
        step.pitch.diatonicNoteNum = number
        steps.append(step)
    part = stream.Part([player])
    for index in range(0, len(steps), 4):
        measure = stream.Measure(steps[index : index + 4])
        measure.number = index // 4 + 1
        if index == 0:
            measure.insert(0, of())
            measure.insert(0, meter.TimeSignature("4/4"))
        while measure.quarterLength < 4:
            measure.append(note.Rest(type="quarter"))
        part.append(measure)
    return part


SCORES = {
    "every-key": score(
        "Every key", [scales(clef.TrebleClef, 4, instrument.Recorder())]
    ),
    "every-key-in-bass": score(
        "Every key in bass", [scales(clef.BassClef, 2, instrument.Recorder())]
    ),
    "accidentals": score(
        "Accidentals",
        [
            staff(
                [
                    # Carried, cancelled, and gone after the barline.
                    "f#4 g4 f#4 fn4",
                    "f4 f#4 f#4 g4",
                    "f4 b-4 b-4 bn4",
                    "b4 c'4 c'#4 c#4",
                    # Another octave has an accidental of its own.
                    "f#4 f'4 f'#4 f4",
                    "f##4 f#4 g--4 g-4",
                    "e#4 f4 c-4 B4",
                ]
            )
        ],
    ),
    "accidentals-in-a-key": score(
        "Accidentals in a key",
        [
            staff(
                [
                    "f#4 fn4 f#4 c'#4",
                    "f#4 c'n4 c'4 c'#4",
                    "g#4 g#4 gn4 g#4",
                    "f##4 f#4 d4 d-4",
                ],
                sharps=3,
            )
        ],
    ),
    "tied-accidentals": score(
        "Tied accidentals",
        [
            staff(
                [
                    "g2 f#2~",
                    "f#4 g4 f#4 g4",
                    "f4 g4 b-2~",
                    "b-1~",
                    "b-2 b-2",
                    "c'#4~ c'#4 c'#2",
                ]
            )
        ],
    ),
    "two-voices": score(
        "Two voices",
        [
            staff(
                [
                    "c''4 b4 a4 g4 | e2 f2",
                    "f'#4 e'4 f'4 g'4 | c'4 c'#4 c'4 e4",
                    "r4 g'#4 a'4 r4 | e8 f8 g#4 g#4 a4",
                    # The lower voice's sharp holds for the upper one too.
                    "b4 a4 g4 g4 | e4 g#4 c4 d4",
                ]
            )
        ],
    ),
    "values": score(
        "Note values",
        [
            staff(
                [
                    "c'1",
                    "c'2 c'2",
                    "c'4 c'4 c'2",
                    "c'8 r8 c'8 r8 c'16 r16 c'16 r16 c'32 r32 c'32 r32 r8",
                    "c'2. c'4",
                    "c'4. c'8 c'4. c'8",
                    "c'8. c'16 c'8. c'16 r4. c'8",
                    "r2. c'4",
                    "r4. c'8 r8. c'16 r4",
                    "c'2.. c'8",
                    "r1",
                    "c'16 c'16 c'16 c'16 c'8 c'16 c'16 c'16 c'16 c'8 r4",
                ]
            )
        ],
    ),
    "triplets": score(
        "Triplets",
        [
            staff(
                [
                    "trip{c'8 d'8 e'8} trip{f'4 e'4 d'4} c'4",
                    "trip{c'8 r8 e'8} trip{r8 e'8 d'8} trip{c'4 d'8} c'4",
                    "trip{c'2 d'2 e'2}",
                ]
            )
        ],
    ),
    "beams-in-six-eight": score(
        "Six eight",
        [
            staff(
                [
                    "c'8 d'8 e'8 f'8 e'8 d'8",
                    "c'4 d'8 e'4.",
                    "c'16 d'16 e'16 f'16 g'16 a'16 c'8 d'8 e'8",
                    "c'8. d'16 e'8 f'8 r8 d'8",
                ],
                time="6/8",
            )
        ],
    ),
    "beams-in-three-four": score(
        "Three four",
        [
            staff(
                [
                    "c'8 d'8 e'8 f'8 e'8 d'8",
                    "c'4. d'8 e'8 f'8",
                    "c'8 d'8 e'4 f'8 g'8",
                    "c'16 d'16 e'16 f'16 e'8 d'8 c'4",
                ],
                time="3/4",
            )
        ],
    ),
    "beams-in-four-four": score(
        "Four four",
        [
            staff(
                [
                    "c'8 d'8 e'8 f'8 g'8 f'8 e'8 d'8",
                    "c'4 d'8 e'8 f'8 g'8 a'4",
                    "c'8 d'4 e'8 f'8 e'4 d'8",
                ]
            )
        ],
    ),
    "beams-in-two-four": score(
        "Two four",
        [staff(["c'8 d'8 e'8 f'8", "c'16 d'16 e'8 f'8 e'8"], time="2/4")],
    ),
    "beams-in-three-eight": score(
        "Three eight",
        [staff(["c'8 d'8 e'8", "c'16 d'16 e'16 f'16 e'8"], time="3/8")],
    ),
    "beams-in-nine-eight": score(
        "Nine eight",
        [staff(["c'8 d'8 e'8 f'8 e'8 d'8 c'8 d'8 e'8"], time="9/8")],
    ),
    "beams-in-twelve-eight": score(
        "Twelve eight",
        [
            staff(
                ["c'8 d'8 e'8 f'8 e'8 d'8 c'8 d'8 e'8 f'4."],
                time="12/8",
            )
        ],
    ),
    "beams-in-two-two": score(
        "Two two",
        [
            staff(["c'8 d'8 e'8 f'8 g'8 f'8 e'8 d'8"], time="2/2"),
        ],
    ),
    "beams-after-a-quarter-in-two-two": score(
        "Two two after a quarter",
        [staff(["c'4 d'8 e'8 f'8 e'8 d'4"], time="2/2")],
    ),
    "piano-range": score(
        "Every natural note of a piano",
        [
            every_step("C4", "C8", clef.TrebleClef, instrument.Piano()),
            every_step("A0", "C5", clef.BassClef, instrument.Piano()),
        ],
    ),
    "treble-below": score(
        "Below the treble staff",
        [
            every_step(
                "A3", "G4", clef.TrebleClef, instrument.Recorder()
            )
        ],
    ),
    "guitar-range": score(
        "Every natural note of a guitar",
        [
            every_step(
                "E2", "E5", clef.Treble8vbClef, instrument.AcousticGuitar()
            )
        ],
    ),
}

if __name__ == "__main__":
    for name, whole in SCORES.items():
        whole.write(
            "musicxml",
            Path(sys.argv[1]) / f"{name}.musicxml",
            makeNotation=False,
        )
