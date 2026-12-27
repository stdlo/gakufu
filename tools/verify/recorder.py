"""Writes the published fingering of every note of a recorder, by MIDI note.

python recorder.py OUT CHART

CHART holds the rows of the tables on
https://www.dolmetsch.com/textfingeringchart.htm, a soprano's and then an
alto's, each cell after the note's name, octave, and holes closed with "|".
"""

import json
import re
import sys
from pathlib import Path

from music21 import pitch

# What each size sounds with every hole closed, which the chart leaves
# unsaid. Its octave numbers go up at that note.
LOWEST = {"soprano": pitch.Pitch("C5"), "alto": pitch.Pitch("F4")}


def midi_note(name, octave, lowest):
    note = pitch.Pitch(name.split("/")[0].replace(" sharp", "#"))
    above = (note.pitchClass - lowest.pitchClass) % 12
    return lowest.midi + above + 12 * (octave - 1)


def hole(cells):
    """x for closed, o for open, and / for one closed of a pair."""
    closed = sum(cell != "." for cell in cells)
    return "x" if closed == len(cells) else "/" if closed else "o"


def fingering(cells):
    thumb = {"0": "x", "x": "/", ".": "o"}[cells[0]]
    pairs = [cells[1:2], cells[2:3], cells[3:4], cells[4:5], cells[5:6]]
    return thumb + "".join(map(hole, [*pairs, cells[6:8], cells[8:10]]))


def charts(text):
    tables = [part for part in re.split(r"(?m)^\d+ Note name.*$", text) if part]
    for (size, lowest), table in zip(LOWEST.items(), tables, strict=True):
        rows = []
        for line in table.strip().splitlines():
            name, octave, *cells = line.split(" ", 1)[1].split("|")
            name = name.replace("alternative/", "")
            midi = midi_note(name, int(octave), lowest)
            bell = " end closed" if cells[10] == "close" else ""
            rows.append(f"{midi} {fingering(cells)}{bell}")
        yield size, rows


if __name__ == "__main__":
    result = dict(charts(Path(sys.argv[2]).read_text()))
    text = json.dumps(result, indent=0)
    (Path(sys.argv[1]) / "recorder.json").write_text(text + "\n")
