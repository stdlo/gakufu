"""Writes how music21 transposes every note of every key in some files.

python transposing.py OUT FILE...

For each distance, and each key signature the files have (counted in sharps,
flats being negative), it gives the key signature that key moves to and what
each note written under it becomes.
"""

import json
import sys
from collections import defaultdict
from pathlib import Path

import music21
from music21.interval import Interval
from music21.key import KeySignature

from score21 import heads, measures, pitch_name, staves

NAMED = ["m2", "M2", "m3", "P4", "A4"]
SEMITONES = [1, 2, 3, 5, 6]
# Every interval of so many semitones that a key could be moved by.
SPELLINGS = {
    1: ["A1", "m2"],
    2: ["M2", "d3"],
    3: ["A2", "m3"],
    5: ["A3", "P4"],
    6: ["A4", "d5"],
}


def notes_by_key(paths):
    """The pitches written under each key signature, as they sound."""
    found = defaultdict(dict)
    for path in paths:
        score = music21.converter.parse(path, forceSource=True)
        score.toSoundingPitch(inPlace=True)
        for staff in staves(score):
            sharps = 0
            for measure in measures(staff):
                if measure.keySignature:
                    sharps = measure.keySignature.sharps
                for _, _, note in heads(measure):
                    found[sharps][pitch_name(note.pitch)] = note.pitch
    return found


def moved(sharps, pitches, interval):
    return {
        "key": KeySignature(sharps).transpose(interval).sharps,
        "notes": {
            name: pitch_name(pitch.transpose(interval))
            for name, pitch in sorted(pitches.items())
        },
    }


def sharps_after(sharps, interval):
    return abs(KeySignature(sharps).transpose(interval).sharps)


def by_interval(sharps, pitches, name, sign):
    """Moved by a named interval, or where that key would have more than
    seven sharps or flats, by the interval that sounds the same."""
    if sharps_after(sharps, Interval(sign + name)) > 7:
        semitones = Interval(name).semitones
        name = next(one for one in SPELLINGS[semitones] if one != name)
    return moved(sharps, pitches, Interval(sign + name))


def by_semitones(sharps, pitches, semitones, sign):
    """Every way of moving that ends in the key with the fewest sharps or
    flats: two when six sharps and six flats are equally few."""
    intervals = [Interval(sign + name) for name in SPELLINGS[semitones]]
    fewest = min(sharps_after(sharps, interval) for interval in intervals)
    return [
        moved(sharps, pitches, interval)
        for interval in intervals
        if sharps_after(sharps, interval) == fewest
    ]


if __name__ == "__main__":
    written = sorted(notes_by_key(sys.argv[2:]).items())
    result = {
        "intervals": {
            sign + name: {
                sharps: by_interval(sharps, pitches, name, sign)
                for sharps, pitches in written
            }
            for name in NAMED
            for sign in ("", "-")
        },
        "semitones": {
            f"{sign}{count}": {
                sharps: by_semitones(sharps, pitches, count, sign)
                for sharps, pitches in written
            }
            for count in SEMITONES
            for sign in ("", "-")
        },
    }
    text = json.dumps(result, indent=0)
    (Path(sys.argv[1]) / "transposing.json").write_text(text + "\n")
