"""Writes what a page must show for each MusicXML file.

python drawing.py OUT FILE...

The files are ones MuseScore has written out again from copies with no
accidentals in them (see make.sh), so each accidental is one MuseScore decided
a player needs. music21 gives the rest: each clef and signature, the line each
pitch stands on, the note values, and the beams.

A staff's measure is its clef, key signature (sharps, or flats as a negative
number), time signature, and voices. A voice is its notes and rests in turn,
each written as its value and then every notehead on it from the lowest up:
how many half spaces it is above the bottom line, and the accidental printed
before it, if any. "eighth 1# 3" is F sharp and A in the treble clef. The marks
[ - ] say that a beam begins, goes on, and ends there, and ~ that a tie arrives.
"""

import json
import sys
from pathlib import Path

import music21

from score21 import measures, staves

SIGNS = {-2: "bb", -1: "b", 0: "n", 1: "#", 2: "##"}
BEAMS = {"start": "[", "continue": "-", "stop": "]"}


def value(element):
    kind = "rest " if element.isRest else ""
    if getattr(element, "fullMeasure", None) is True:
        return "rest whole"
    return kind + element.duration.type + "." * element.duration.dots


def head(note, of):
    line = note.pitch.diatonicNoteNum - of.lowestLine
    accidental = note.pitch.accidental
    if accidental is None or not accidental.displayStatus:
        return str(line)
    return f"{line}{SIGNS[int(accidental.alter)]}"


def is_joined(note):
    return note.tie is not None and note.tie.type in ("stop", "continue")


def shown(element, of):
    if element.isRest:
        return value(element)
    notes = sorted(
        getattr(element, "notes", [element]),
        key=lambda note: note.pitch.diatonicNoteNum,
    )
    heads = [head(note, of) + "~" * is_joined(note) for note in notes]
    beams = element.beams.beamsList
    mark = [BEAMS[beams[0].type]] if beams else []
    return " ".join([value(element), *heads, *mark])


def sign_unisons(measure):
    """Two voices that strike the same note together each print its sign, as
    both programs that draw may do: MuseScore writes it on one of them."""
    signed = {}
    voices = list(measure.voices) or [measure]
    struck = [
        (one.offset, note.pitch)
        for voice in voices
        for one in voice.notes
        for note in getattr(one, "notes", [one])
        if not is_joined(note)
    ]
    for offset, pitch in struck:
        if pitch.accidental and pitch.accidental.displayStatus:
            signed[offset, pitch.nameWithOctave] = pitch.accidental
    for offset, pitch in struck:
        accidental = signed.get((offset, pitch.nameWithOctave))
        if accidental:
            pitch.accidental = music21.pitch.Accidental(accidental.name)
            pitch.accidental.displayStatus = True


def without_extras(measure):
    """Chord symbols, grace notes, and percussion are not checked here."""
    for element in list(measure.recurse().notes):
        if element.duration.isGrace or isinstance(
            element,
            (
                music21.harmony.Harmony,
                music21.note.Unpitched,
                music21.percussion.PercussionChord,
            ),
        ):
            measure.remove(element, recurse=True)


def draw(path):
    score = music21.converter.parse(path, forceSource=True)
    score.toSoundingPitch(inPlace=True)
    result = []
    for staff in staves(score):
        of, sharps, time = music21.clef.TrebleClef(), 0, None
        drawn = []
        for measure in measures(staff):
            without_extras(measure)
            starting = measure.getElementsByOffset(0)
            of = next(iter(starting.getElementsByClass("Clef")), of)
            if measure.keySignature:
                sharps = measure.keySignature.sharps
            time = measure.timeSignature or time
            sign_unisons(measure)
            measure.makeBeams(inPlace=True)
            voices = list(measure.voices) or [measure]
            drawn.append(
                {
                    "clef": of.name,
                    "key": sharps,
                    "time": time.ratioString if time else "4/4",
                    "voices": [
                        [shown(one, of) for one in voice.notesAndRests]
                        for voice in voices
                    ],
                }
            )
            later = list(measure.recurse().getElementsByClass("Clef"))
            of = later[-1] if later else of
        result.append(drawn)
    return result


if __name__ == "__main__":
    out = Path(sys.argv[1])
    for file in map(Path, sys.argv[2:]):
        text = json.dumps(draw(file), indent=0)
        (out / f"{file.stem}.json").write_text(text + "\n")
