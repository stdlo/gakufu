"""Writes how music21 names chords, and what notes it reads in chord symbols.

python chords.py OUT
"""

import json
import sys
from pathlib import Path

from music21 import chord, harmony

from score21 import pitch_name

ROOTS = "C C# D- D D# E- E F F# G- G G# A- A A# B- B".split()
KINDS = [
    "major",
    "minor",
    "augmented",
    "diminished",
    "dominant-seventh",
    "major-seventh",
    "minor-seventh",
    "minor-major-seventh",
    "half-diminished-seventh",
    "diminished-seventh",
    "augmented-seventh",
    "augmented-major-seventh",
    "seventh-flat-five",
]
# Each way of writing a chord that both programs read. music21 writes a flat
# as "-", so "C-7" is a chord on C flat to it; and it reads no "Δ", "°",
# "maj9", or "(maj7)".
SUFFIXES = (
    " maj M m min 7 m7 min7 maj7 M7 dim o mb5 m7b5 min7b5 ø7 dim7 o7 aug + "
    "sus4 sus sus2 6 m6 min6 7sus4 7sus mM7 minmaj7 aug7 +7 7#5 7b5 add9 "
    "madd9 9 m9 min9 M9 7b9 7#9 11 m11 min11 M11 13 m13 min13 M13"
).split(" ")


def named():
    """Every inversion of every chord: its notes, and music21's name for it."""
    for kind in KINDS:
        for root in ROOTS:
            notes = harmony.ChordSymbol(root=root, kind=kind).pitches
            for inversion in range(len(notes)):
                raised = [note.transpose("P8") for note in notes[:inversion]]
                found = chord.Chord([*notes[inversion:], *raised])
                _, found_kind = harmony.chordSymbolFigureFromChord(
                    found, True
                )
                yield (
                    " ".join(map(pitch_name, found.pitches)),
                    f"{found.root().name.replace('-', 'b')} {found_kind}",
                )


def spelled():
    for root in ROOTS:
        for suffix in SUFFIXES:
            notes = harmony.ChordSymbol(root + suffix).pitches
            yield (
                root.replace("-", "b") + suffix,
                " ".join(dict.fromkeys(pitch_name(p)[:-1] for p in notes)),
            )


if __name__ == "__main__":
    out = Path(sys.argv[1])
    for name, result in {
        "names": dict(named()),
        "symbols": dict(spelled()),
    }.items():
        text = json.dumps(result, indent=0, ensure_ascii=False)
        (out / f"chord-{name}.json").write_text(text + "\n")
