"""Copies MusicXML files of nothing but rests with a note in place of each.

python audible.py OUT FILE...

The test suite writes many of its repeats over empty measures, whose order no
one could hear. Each measure's note is a semitone above the one before it.
"""

import sys
import xml.etree.ElementTree as ElementTree
from pathlib import Path

LOWEST = 60
STEPS = [("C", 0), ("C", 1), ("D", 0), ("D", 1), ("E", 0), ("F", 0)]
STEPS += [("F", 1), ("G", 0), ("G", 1), ("A", 0), ("A", 1), ("B", 0)]


def pitch(midi):
    step, alter = STEPS[midi % 12]
    element = ElementTree.Element("pitch")
    ElementTree.SubElement(element, "step").text = step
    if alter:
        ElementTree.SubElement(element, "alter").text = str(alter)
    ElementTree.SubElement(element, "octave").text = str(midi // 12 - 1)
    return element


if __name__ == "__main__":
    out = Path(sys.argv[1])
    for file in map(Path, sys.argv[2:]):
        root = ElementTree.parse(file).getroot()
        if root.find(".//note/pitch") is not None:
            continue
        for part in root.iter("part"):
            for index, measure in enumerate(part.iter("measure")):
                for note in measure.iter("note"):
                    rest = note.find("rest")
                    place = list(note).index(rest)
                    note.remove(rest)
                    note.insert(place, pitch(LOWEST + index))
        ElementTree.ElementTree(root).write(
            out / file.name, encoding="utf-8", xml_declaration=True
        )
