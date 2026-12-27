"""What the music21 scripts share: a score as its staves and their measures."""

from fractions import Fraction

import music21


def staves(score):
    """The score's staves, top first. music21 makes a part of each staff."""
    return list(score.parts)


def measures(staff):
    return list(staff.getElementsByClass(music21.stream.Measure))


def number(value):
    """A length or a place in quarter notes: "1", "1/2", "4/3"."""
    return str(Fraction(value).limit_denominator(6720))


def pitch_name(pitch):
    """C#4, Bb3: the letter, the sharps or flats, and the octave."""
    alter = int(pitch.alter)
    sign = "#" * alter if alter > 0 else "b" * -alter
    return f"{pitch.step}{sign}{pitch.octave}"


def heads(measure):
    """Each note of a measure that takes time, with where it starts.

    A chord gives one entry for each of its notes. Grace notes take no time
    and are left out, as are chord symbols and unpitched percussion.
    """
    for element in measure.recurse().notes:
        if element.duration.isGrace or isinstance(
            element, (music21.harmony.Harmony, music21.note.Unpitched)
        ):
            continue
        start = element.getOffsetInHierarchy(measure)
        for note in getattr(element, "notes", [element]):
            if hasattr(note, "pitch"):
                yield start, element, note
