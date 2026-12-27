"""Writes where Verovio puts the signs of every key signature.

python key_signatures.py OUT

Each sign is how many half spaces it stands above the bottom line, and # or b.
"""

import json
import sys
import xml.etree.ElementTree as ElementTree
from pathlib import Path

import verovio

SVG = "{http://www.w3.org/2000/svg}"
CLEFS = {"treble": ("G", 2, 0), "bass": ("F", 4, 0), "treble8vb": ("G", 2, -1)}

SCORE = """<score-partwise version="4.0"><part-list><score-part id="P1">
<part-name>Part</part-name></score-part></part-list><part id="P1">
<measure number="1"><attributes><divisions>1</divisions><key><fifths>{sharps}
</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef>
<sign>{sign}</sign><line>{line}</line><clef-octave-change>{octave}
</clef-octave-change></clef></attributes><note><rest measure="yes"/>
<duration>4</duration></note></measure></part></score-partwise>"""


def group(root, name):
    return next(
        one for one in root.iter(f"{SVG}g") if one.get("class") == name
    )


def signs(sharps, clef):
    sign, line, octave = CLEFS[clef]
    toolkit = verovio.toolkit()
    toolkit.loadData(
        SCORE.format(sharps=sharps, sign=sign, line=line, octave=octave)
    )
    root = ElementTree.fromstring(toolkit.renderToSVG(1))
    lines = [
        int(path.get("d").split()[1])
        for path in group(root, "staff").findall(f"{SVG}path")
    ]
    bottom, half_space = max(lines), (max(lines) - min(lines)) / 8
    return [
        f"{round((bottom - int(place(use)[1])) / half_space)}"
        f"{'#' if sharps > 0 else 'b'}"
        for use in group(root, "keySig").iter(f"{SVG}use")
    ]


def place(use):
    """The x and y of a "translate(x, y) scale(...)"."""
    return use.get("transform").split("(")[1].split(")")[0].split(",")


if __name__ == "__main__":
    result = {
        clef: {
            sharps: signs(sharps, clef) for sharps in range(-7, 8) if sharps
        }
        for clef in CLEFS
    }
    text = json.dumps(result, indent=0)
    (Path(sys.argv[1]) / "key-signatures.json").write_text(text + "\n")
