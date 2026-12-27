"""Writes MuseScore scores of the things that no MusicXML file brings into
one: marks of its own, tablature, repeated measures, changes of instrument,
and chord symbols as people type them.

python musescore_scores.py OUT

The scores for both versions go into OUT/both, in MuseScore 3's format, and
those with marks only MuseScore 4 has into OUT/version-4. MuseScore opens
and saves them, so that the files tested are its own.
"""

import sys
from pathlib import Path

C, D, E, F, G, A, B = (
    (60, 14), (62, 16), (64, 18), (65, 13), (67, 15), (69, 17), (71, 19),
)  # fmt: skip
FOUR_FOUR = "<TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig>"
B_FLAT = (
    "<transposeDiatonic>-1</transposeDiatonic>"
    "<transposeChromatic>-2</transposeChromatic>"
)
IN_A = (
    "<transposeDiatonic>-2</transposeDiatonic>"
    "<transposeChromatic>-3</transposeChromatic>"
)
OCTAVE_DOWN = (
    "<transposeDiatonic>-7</transposeDiatonic>"
    "<transposeChromatic>-12</transposeChromatic>"
)


def tag(name, text):
    return f"<{name}>{text}</{name}>"


def note(pitch, inside="", written=None):
    """A pitch is its MIDI number and its place along the fifths."""
    midi, fifths = pitch
    tpc2 = "" if written is None else tag("tpc2", written)
    return tag("Note", inside + tag("pitch", midi) + tag("tpc", fifths) + tpc2)


def chord(length, notes, inside="", dots=0):
    dotted = tag("dots", dots) if dots else ""
    kind = tag("durationType", length)
    return tag("Chord", dotted + kind + inside + "".join(notes))


def quarter(pitch, inside="", in_note="", written=None):
    return chord("quarter", [note(pitch, in_note, written)], inside)


def rest(length):
    return tag("Rest", tag("durationType", length))


def filling(name, count=None):
    """A rest, or a sign that repeats measures, as long as its measure."""
    subtype = "" if count is None else tag("subtype", count)
    return tag(
        name,
        subtype + tag("durationType", "measure") + tag("duration", "4/4"),
    )


REST = filling("Rest")


def measure(*voices, before="", after="", length=None):
    attribute = f' len="{length}"' if length else ""
    inside = "".join(tag("voice", voice) for voice in voices)
    return f"<Measure{attribute}>{before}{inside}{after}</Measure>"


def key(sharps, inside=""):
    return tag("KeySig", tag("accidental", sharps) + inside)


def clef(name):
    return tag(
        "Clef", tag("concertClefType", name) + tag("transposingClefType", name)
    )


def at(fractions=None, measures=None, staves=None):
    return "".join(
        tag(name, value)
        for name, value in [
            ("staves", staves), ("measures", measures),
            ("fractions", fractions),
        ]
        if value is not None
    )  # fmt: skip


def begins(kind, end, inside=""):
    return (
        f'<Spanner type="{kind}">'
        f"{tag(kind, inside)}{tag('next', tag('location', end))}</Spanner>"
    )


def ends(kind, start):
    return (
        f'<Spanner type="{kind}">{tag("prev", tag("location", start))}</Spanner>'
    )


def symbol(name, root=14, bass=None):
    base = "" if bass is None else tag("base", bass)
    return tag("Harmony", tag("root", root) + tag("name", name) + base)


def instrument(name, sound, program, inside=""):
    return tag(
        "Instrument",
        tag("longName", name)
        + tag("trackName", name)
        + tag("instrumentId", sound)
        + inside
        + f'<Channel><program value="{program}"/></Channel>',
    )


def part(name, sound, program, inside="", staves=(("pitched", ""),)):
    """A part with its staves, each the group of its type and its clef."""
    types = {
        "pitched": "stdNormal",
        "tablature": "tab6StrCommon",
        "percussion": "perc5Line",
    }
    return "".join(
        [
            *(
                f'<Staff><StaffType group="{group}">'
                f"{tag('name', types[group])}</StaffType>"
                f"{tag('defaultClef', own) if own else ''}</Staff>"
                for group, own in staves
            ),
            tag("trackName", name),
            instrument(name, sound, program, inside),
        ]
    )


def score(parts, staves, style="", version="3.02"):
    music = "".join(
        f'<Staff id="{number}">{"".join(measures)}</Staff>'
        for number, measures in enumerate(staves, 1)
    )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>'
        f'<museScore version="{version}"><Score><Division>480</Division>'
        f'{tag("Style", style)}<metaTag name="workTitle">Test</metaTag>'
        f"{''.join(tag('Part', one) for one in parts)}{music}</Score></museScore>"
    )


PIANO = part("Piano", "keyboard.piano", 0)
FLUTE = part("Flute", "wind.flutes.flute", 73)
CLARINET = part("B♭ Clarinet", "wind.reed.clarinet.bflat", 71, B_FLAT)


def articulations():
    names = [
        "articStaccatoAbove", "articStaccatissimoAbove", "articAccentAbove",
        "articTenutoAbove", "articMarcatoAbove", "articAccentStaccatoAbove",
        "articTenutoStaccatoAbove", "articMarcatoStaccatoAbove",
        "articMarcatoTenutoAbove", "articTenutoAccentAbove",
        "articStressAbove", "articSoftAccentAbove", "stringsUpBow",
        "ornamentTrill", "ornamentTurn", "ornamentMordent",
    ]  # fmt: skip
    marked = [
        quarter(C, tag("Articulation", tag("subtype", name))) for name in names
    ]
    bars = ["".join(marked[at : at + 4]) for at in range(0, len(marked), 4)]
    bars[0] = FOUR_FOUR + bars[0]
    return score([PIANO], [[measure(bar) for bar in bars]])


def signs():
    segno = tag("Marker", tag("text", "") + tag("label", "segno"))
    to_coda = tag("Marker", tag("text", "To Coda") + tag("label", "coda"))
    coda = tag("Marker", tag("text", "") + tag("label", "codab"))
    fine = tag("Marker", tag("text", "Fine") + tag("label", "fine"))
    jump = tag(
        "Jump",
        tag("text", "D.S. al Coda")
        + tag("jumpTo", "segno")
        + tag("playUntil", "coda")
        + tag("continueAt", "codab"),
    )
    triplet = tag("normalNotes", 2) + tag("actualNotes", 3)
    tempo = tag("tempo", 1.5) + tag(
        "text", tag("sym", "metNoteQuarterUp") + " = 90"
    )
    diagram = tag("FretDiagram", symbol("7"))
    return score(
        [PIANO],
        [
            [
                measure(
                    FOUR_FOUR
                    + tag("RehearsalMark", tag("text", "A"))
                    + tag("Tempo", tempo)
                    + quarter(C)
                    + tag("Fermata", tag("subtype", "fermataAbove"))
                    + quarter(D)
                    + tag("Breath", tag("symbol", "breathMarkComma"))
                    + quarter(E)
                    + quarter(F),
                    before=segno,
                ),
                measure(
                    begins("HairPin", at(measures=1), tag("subtype", 0))
                    + begins("Pedal", at("1/2"))
                    + quarter(C)
                    + quarter(D)
                    + ends("Pedal", at("-1/2"))
                    + quarter(E)
                    + quarter(F),
                    after=to_coda,
                ),
                measure(
                    ends("HairPin", at(measures=-1))
                    + quarter(C, tag("Arpeggio", tag("subtype", 0)))
                    + quarter(D, "", tag("Fingering", tag("text", 3)))
                    + quarter(E, tag("Tremolo", tag("subtype", "r16")))
                    + quarter(F, tag("ChordLine", tag("subtype", 1)))
                ),
                # One tuplet inside another.
                measure(
                    tag("Tuplet", triplet + tag("baseNote", "half"))
                    + chord("half", [note(C)])
                    + tag("Tuplet", triplet + tag("baseNote", "quarter"))
                    + quarter(C)
                    + quarter(D)
                    + quarter(E)
                    + "<endTuplet/>"
                    + chord("half", [note(C)])
                    + "<endTuplet/>"
                ),
                measure(
                    chord("128th", [note(C)]) * 2
                    + "".join(
                        chord(length, [note(C)])
                        for length in [
                            "64th", "32nd", "16th", "eighth", "quarter",
                            "half",
                        ]
                    )
                ),  # fmt: skip
                measure(
                    chord("half", [note(C)], dots=3) + chord("16th", [note(D)])
                ),
                measure(
                    "<TimeSig><sigN>8</sigN><sigD>4</sigD></TimeSig>"
                    + chord("breve", [note(C)])
                ),
                measure(
                    FOUR_FOUR
                    + quarter(C)
                    + quarter(D)
                    + tag("BarLine", tag("subtype", "dashed"))
                    + quarter(E)
                    + quarter(F)
                    + tag("BarLine", tag("subtype", "double")),
                    after=jump,
                ),
                measure(
                    quarter(C)
                    + clef("F")
                    + quarter(D)
                    + quarter(E)
                    + quarter(F)
                    + clef("G"),
                    before=coda,
                ),
                measure(
                    key(-3, tag("mode", "minor"))
                    + quarter(C)
                    + tag("StaffText", tag("text", "dolce"))
                    + quarter(D)
                    + rest("half"),
                    after=fine,
                ),
                measure(
                    diagram
                    + quarter(C)
                    + symbol("7", bass=18)
                    + quarter(D)
                    + rest("half")
                ),
            ]
        ],
    )


def slurs_and_lyrics():
    def lyric(text, **settings):
        return tag(
            "Lyrics",
            "".join(tag(name, value) for name, value in settings.items())
            + tag("text", text),
        )

    def grace(pitch, kind, length="16th"):
        return chord(length, [note(pitch)], f"<{kind}/>")

    upper = [
        measure(
            FOUR_FOUR
            + grace(D, "acciaccatura", "eighth")
            + quarter(C, begins("Slur", at("1/4")))
            + quarter(D, ends("Slur", at("-1/4")) + begins("Slur", at("1/4")))
            + quarter(E, ends("Slur", at("-1/4")))
            + grace(E, "grace16after")
            + grace(F, "grace16after")
            + quarter(F)
        ),
        measure(
            quarter(
                C,
                lyric("Hal<i>le</i>lu", syllabic="begin")
                + lyric("one‿two", no=1),
            )
            + quarter(
                D, lyric("jah", syllabic="end", ticks=480, ticks_f="1/4")
            )
            + quarter(E, lyric('<font size="8"/>1. O <b>Lord</b> of'))
            + quarter(F, begins("Slur", at("-3/4", measures=1, staves=1)))
        ),
        measure(
            chord("half", [note(C, begins("Tie", at("1/2")))])
            + chord("half", [note(C, ends("Tie", at("-1/2")))]),
            # A note on the staff below, and then a beat left empty.
            rest("quarter")
            + quarter((48, 14), tag("staffMove", 1))
            + tag("location", at("1/4"))
            + quarter(G),
        ),
        measure(chord("whole", [note(C, begins("Tie", at("0/1", 1)))])),
        measure(
            quarter(C, "", ends("Tie", at(measures=-1)))
            + rest("quarter")
            + rest("half")
        ),
    ]
    lower = [
        measure(clef("F") + FOUR_FOUR + REST),
        measure(REST),
        measure(
            quarter((48, 14), ends("Slur", at("3/4", measures=-1, staves=-1)))
            + rest("quarter")
            + rest("half")
        ),
        measure(REST),
        measure(REST),
    ]
    piano = part(
        "Piano", "keyboard.piano", 0, staves=[("pitched", ""), ("pitched", "F")]
    )
    return score([piano], [upper, lower])


def instrument_change():
    def play(pitches, fifths):
        return "".join(
            quarter(pitch, written=pitch[1] + fifths) for pitch in pitches
        )

    def change(name, sound, program, inside=""):
        return tag(
            "InstrumentChange",
            instrument(name, sound, program, inside) + tag("text", name),
        )

    clarinet = [
        measure(key(2) + FOUR_FOUR + play([C, D, E, F], 2)),
        measure(
            change("A Clarinet", "wind.reed.clarinet.a", 71, IN_A)
            + key(-3)
            + symbol("m", root=14)
            + play([C, D, E, F], -3)
        ),
        measure(
            change("Flute", "wind.flutes.flute", 73)
            + key(0)
            + quarter(C)
            + quarter(D)
            + rest("half")
        ),
        measure(key(1) + quarter((66, 20)) + quarter(G) + rest("half")),
    ]
    flute = [
        measure(FOUR_FOUR + REST),
        measure(REST),
        measure(REST),
        measure(key(1) + REST),
    ]
    return score([CLARINET, FLUTE], [clarinet, flute])


def clarinet(before="", style="", root=14):
    """Concert B flat major, which the clarinet reads as C major."""
    notes = "".join(
        quarter(pitch, written=pitch[1] + 2) for pitch in [(58, 12), D, C, F]
    )
    chords = symbol("7", root)
    return score([CLARINET], [[measure(before + FOUR_FOUR + chords + notes)]], style)


def guitar(kind, staves, sound="pluck.guitar.nylon-string", inside=""):
    lowest = 38 if kind == "dropped" else 40
    strings = [lowest, 45, 50, 55, 59, 64]
    data = tag(
        "StringData",
        tag("frets", 19) + "".join(tag("string", string) for string in strings),
    )

    def fretted(pitch, string, fret):
        return note(pitch, tag("fret", fret) + tag("string", string))

    # Open strings and frets that are not the lowest there are.
    bar = (
        chord("quarter", [fretted((lowest, 16 if lowest == 38 else 18), 5, 0)])
        + chord("quarter", [fretted(A, 3, 19), fretted(E, 1, 5)])
        + chord("quarter", [fretted(G, 2, 12)])
        + chord("quarter", [fretted(E, 0, 0)])
    )
    music = [
        [
            measure((clef("TAB") if group == "tablature" else "") + FOUR_FOUR + bar),
            measure(REST),
        ]
        for group, _ in staves
    ]
    return score(
        [part("Classical Guitar", sound, 24, inside + data, staves)], music
    )


def recorders():
    bar = [measure(FOUR_FOUR + quarter((72, 14)) + quarter((74, 16)) + rest("half"))]
    sound = "wind.flutes.recorder"
    return score(
        [
            part("Soprano Recorder", f"{sound}.soprano", 74, staves=[("pitched", "G8va")]),
            part("Alto Recorder", f"{sound}.alto", 74),
        ],
        [bar, bar],
    )


def drums():
    snare = (
        '<Drum pitch="38"><head>normal</head><line>3</line><voice>0</voice>'
        "<name>Snare</name><stem>1</stem></Drum>"
    )
    drumset = part(
        "Drumset", "drum.group.set", 0,
        tag("useDrumset", 1) + snare, [("percussion", "")],
    )  # fmt: skip
    hit = quarter((38, 16))
    return score([drumset], [[measure(FOUR_FOUR + hit + hit + rest("half"))]])


def multi_measure_rests():
    return score(
        [FLUTE],
        [
            [
                measure(FOUR_FOUR + quarter(C) + quarter(D) + rest("half")),
                *[measure(REST)] * 5,
                measure(quarter(C) + rest("quarter") + rest("half")),
            ]
        ],
        tag("createMultiMeasureRests", 1),
    )


def endings():
    def ending(passes, length):
        text = tag("beginText", passes) + tag("endings", passes)
        return begins("Volta", at(measures=length), text)

    def whole(pitch):
        return chord("whole", [note(pitch)])

    return score(
        [FLUTE],
        [
            [
                measure(
                    FOUR_FOUR + quarter(C),
                    before=tag("irregular", 1),
                    length="1/4",
                ),
                measure(whole(C), before="<startRepeat/>"),
                measure(ending("1, 2", 2) + whole(D)),
                measure(whole(D), before=tag("endRepeat", 3)),
                measure(
                    ends("Volta", at(measures=-2)) + ending("3", 1) + whole(E)
                ),
                measure(ends("Volta", at(measures=-1)) + whole(F)),
            ]
        ],
    )


def measure_repeats():
    sign = filling("RepeatMeasure")
    return score(
        [PIANO],
        [
            [
                measure(
                    FOUR_FOUR
                    + quarter(C)
                    + tag("Dynamic", tag("subtype", "p"))
                    + quarter(D)
                    + quarter(E, begins("Slur", at("1/4")))
                    + quarter(F, ends("Slur", at("-1/4"))),
                    quarter((48, 14)) + rest("quarter") + rest("half"),
                ),
                measure(sign),
                measure(sign),
                measure(chord("whole", [note(C)])),
            ]
        ],
    )


def chord_names():
    names = [
        "Maj7", "ma7", "^7", "mi7", "-7", "min7", "m7(b5)", "0",
        "o7", "o", "+", "7+", "mmaj7", "mMaj7", "(add9)", "7-9",
        "9+", "maj6", "4", "sus 4", "maj7#11", "7(no5)", "69", "7sus4",
    ]  # fmt: skip
    named = [symbol(name) + quarter(C) for name in names]
    bars = ["".join(named[at : at + 4]) for at in range(0, len(named), 4)]
    bars[0] = FOUR_FOUR + bars[0]
    bars.append(tag("Harmony", tag("name", "N.C.")) + quarter(C) + rest("half") + rest("quarter"))
    return score([PIANO], [[measure(bar) for bar in bars]])


def longer_measure_repeats():
    def count(number):
        return tag("measureRepeatCount", number)

    return score(
        [PIANO],
        [
            [
                measure(FOUR_FOUR + quarter(C) + quarter(D) + quarter(E) + quarter(F)),
                measure(quarter(G) + quarter(A) + quarter(B) + quarter(C)),
                measure(filling("MeasureRepeat", 2), before=count(1)),
                measure(REST, before=count(2)),
                measure(filling("MeasureRepeat", 1), before=count(1)),
                measure(quarter(C) + quarter(D) + rest("half")),
            ]
        ],
        version="4.70",
    )


def newer_marks():
    def dynamic(name, inside=""):
        return tag("Dynamic", tag("subtype", name) + inside)

    def tremolo(kind, subtype):
        return tag(kind, tag("subtype", subtype))

    letters = tag("sym", "dynamicMezzo") + tag("sym", "dynamicForte")
    # The two notes of the tremolo each show a half note and last a quarter.
    shared = tag("duration", "1/4")
    return score(
        [PIANO],
        [
            [
                measure(
                    FOUR_FOUR
                    + begins(
                        "GradualTempoChange",
                        at(measures=1),
                        tag("tempoChangeType", "ritardando")
                        + tag("beginText", "rit."),
                    )
                    + quarter(C)
                    + quarter(D)
                    + quarter(E)
                    + quarter(F)
                ),
                measure(
                    ends("GradualTempoChange", at(measures=-1))
                    + chord("half", [note(C, "<LaissezVib></LaissezVib>")])
                    + chord("half", [note(C)], tremolo("TremoloSingleChord", "r16"))
                ),
                measure(
                    chord("half", [note(C)], shared + tremolo("TremoloTwoChord", "c16"))
                    + chord("half", [note(E)], shared)
                    + rest("half")
                ),
                measure(
                    dynamic("other-dynamics", tag("text", letters + " espress."))
                    + quarter(C)
                    + dynamic("p", tag("visible", 0))
                    + quarter(D)
                    + rest("half")
                ),
            ]
        ],
        version="4.70",
    )


def capo():
    clip = tag("active", 1) + tag("fretPosition", 2) + tag("text", "Capo 2")
    return score(
        [part("Classical Guitar", "pluck.guitar.nylon-string", 24)],
        [[measure(FOUR_FOUR + tag("Capo", clip) + quarter(C) + quarter(D) + rest("half"))]],
        version="4.70",
    )


BOTH = {
    "articulations": articulations(),
    "chord-names": chord_names(),
    "clarinet": clarinet(key(0)),
    "clarinet-at-concert-pitch": clarinet(key(-2), tag("concertPitch", 1), 12),
    "clarinet-with-no-key": clarinet(),
    "drums": drums(),
    "endings": endings(),
    "guitar-in-drop-d": guitar("dropped", [("pitched", "G8vb")]),
    "guitar-under-a-plain-clef": guitar("", [("pitched", "")], inside=OCTAVE_DOWN),
    "guitar-with-tablature": guitar("", [("pitched", "G8vb"), ("tablature", "TAB")]),
    "instrument-change": instrument_change(),
    "measure-repeats": measure_repeats(),
    "multi-measure-rests": multi_measure_rests(),
    "only-tablature": guitar("", [("tablature", "TAB")], "pluck.guitar.electric"),
    "recorders": recorders(),
    "signs": signs(),
    "slurs-and-lyrics": slurs_and_lyrics(),
}
VERSION_4 = {
    "capo": capo(),
    "longer-measure-repeats": longer_measure_repeats(),
    "newer-marks": newer_marks(),
}

for folder, scores in [("both", BOTH), ("version-4", VERSION_4)]:
    out = Path(sys.argv[1]) / folder
    out.mkdir(parents=True, exist_ok=True)
    for name, text in scores.items():
        (out / f"{name}.mscx").write_text(text)
