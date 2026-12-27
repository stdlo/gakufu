"""Copies MusicXML files without the accidentals they say to print.

python unsigned.py OUT FILE...

The notes keep their pitches, so whoever draws the copy has to work out which
accidentals a player needs.
"""

import sys
import xml.etree.ElementTree as ElementTree
from pathlib import Path

from plain import parse

if __name__ == "__main__":
    out = Path(sys.argv[1])
    for file in map(Path, sys.argv[2:]):
        root = parse(file)
        for note in root.iter("note"):
            for accidental in note.findall("accidental"):
                note.remove(accidental)
        ElementTree.ElementTree(root).write(
            out / f"{file.stem}.musicxml",
            encoding="utf-8",
            xml_declaration=True,
        )
