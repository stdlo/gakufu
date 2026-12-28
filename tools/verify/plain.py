"""Copies MusicXML files without the marks the two don't both play alike.

python plain.py [--with-fermatas] OUT FILE...

MuseScore plays chord symbols, ornaments, grace notes, arpeggios, and
staccato. Gakufu shows some of these and lists the others in its import
report, and plays none, so they are taken out before the two are compared.
So is what names the instruments, for MuseScore shortens the notes of some
of them.

Gakufu plays tempo words and jumps, which MuseScore reads from a MusicXML file
as plain text. Dynamics, hairpins, and the pedal change how loud a note is or
how long it rings, which is not compared. All of them are taken out here, and
the test that compares the playing takes them out of what Gakufu plays too.

Both hold a fermata. A MIDI file says one as a slower tempo for a while,
which Gakufu's import of MIDI spreads over the whole measure, so fermatas
are taken out too of what that import is compared on, and --with-fermatas
leaves them in for the comparison of playing alone.
"""

import sys
import xml.etree.ElementTree as ElementTree
import zipfile
from pathlib import Path

TAKEN_OUT = {
    "harmony",
    "ornaments",
    "articulations",
    "technical",
    "arpeggiate",
    "non-arpeggiate",
    "glissando",
    "slide",
    "words",
    "dynamics",
    "wedge",
    "segno",
    "coda",
    "octave-shift",
    "pedal",
    "score-instrument",
    "midi-instrument",
}
JUMPS = ["dacapo", "dalsegno", "tocoda", "fine", "segno", "coda"]


def parse(path):
    if path.suffix != ".mxl":
        return ElementTree.parse(path).getroot()
    with zipfile.ZipFile(path) as archive:
        container = ElementTree.fromstring(
            archive.read("META-INF/container.xml")
        )
        inside = next(container.iter("rootfile")).get("full-path")
        return ElementTree.fromstring(archive.read(inside))


def is_taken_out(element, with_fermatas):
    if element.tag == "fermata":
        return not with_fermatas
    return element.tag in TAKEN_OUT or element.find("grace") is not None


def drop_empty_directions(parent):
    """A direction with nothing left in it is not valid MusicXML."""
    for direction in parent.findall("direction"):
        for kind in direction.findall("direction-type"):
            if len(kind) == 0:
                direction.remove(kind)
        if direction.find("direction-type") is None:
            place = list(parent).index(direction)
            sound = direction.find("sound")
            parent.remove(direction)
            if sound is not None:
                parent.insert(place, sound)


if __name__ == "__main__":
    arguments = sys.argv[1:]
    with_fermatas = arguments[0] == "--with-fermatas"
    if with_fermatas:
        arguments.pop(0)
    out = Path(arguments[0])
    for file in map(Path, arguments[1:]):
        root = parse(file)
        for parent in list(root.iter()):
            for element in list(parent):
                if is_taken_out(element, with_fermatas):
                    parent.remove(element)
            drop_empty_directions(parent)
        for name in root.iter("part-name"):
            name.text = "Part"
        for sound in root.iter("sound"):
            for jump in JUMPS:
                sound.attrib.pop(jump, None)
        ElementTree.ElementTree(root).write(
            out / f"{file.stem}.musicxml",
            encoding="utf-8",
            xml_declaration=True,
        )
