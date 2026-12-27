"""Writes how music21 reads each MusicXML file, one JSON file for each.

python reading.py OUT FILE...
"""

import json
import sys
from pathlib import Path

import music21
from score21 import heads, measures, number, pitch_name, staves


def read(path):
    score = music21.converter.parse(path, forceSource=True)
    score.toSoundingPitch(inPlace=True)
    return [
        [
            sorted(
                f"{number(start)} {number(element.quarterLength)} "
                f"{pitch_name(note.pitch)} {note.pitch.midi}"
                for start, element, note in heads(measure)
            )
            for measure in measures(staff)
        ]
        for staff in staves(score)
    ]


out = Path(sys.argv[1])
for file in map(Path, sys.argv[2:]):
    try:
        result = read(file)
    except Exception as error:
        print(f"{file.stem}: music21 can't read it: {error!r}", file=sys.stderr)
        continue
    text = json.dumps(result, indent=0, ensure_ascii=False)
    (out / f"{file.stem}.json").write_text(text + "\n")
