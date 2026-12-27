"""Writes the notes of each MIDI file MuseScore made, one JSON file for each.

python playing.py OUT FILE.mid...

Each note is "START LENGTH MIDI", in seconds. MuseScore ends every note one
tick early, so that one played twice is heard twice; the tick is given back.
"""

import json
import sys
from pathlib import Path

import music21


def events(track):
    now = 0
    for event in track.events:
        if event.isDeltaTime():
            now += event.time
        else:
            yield now, event


def seconds_at(tick, tempos, ticks_per_quarter):
    seconds = 0
    for index, (start, microseconds) in enumerate(tempos):
        if start >= tick:
            break
        end = tempos[index + 1][0] if index + 1 < len(tempos) else tick
        ticks = min(end, tick) - start
        seconds += ticks * microseconds / 1_000_000 / ticks_per_quarter
    return seconds


def play(path):
    midi = music21.midi.MidiFile()
    midi.open(path)
    midi.read()
    midi.close()
    # A tempo later in the list replaces one at the same tick.
    tempos = {0: 500_000}
    spans = []
    for track in midi.tracks:
        sounding = {}
        for tick, event in events(track):
            if event.type == music21.midi.MetaEvents.SET_TEMPO:
                tempos[tick] = int.from_bytes(event.data, "big")
            elif event.isNoteOn() and event.velocity > 0:
                key = event.channel, event.pitch
                sounding.setdefault(key, []).append(tick)
            elif event.isNoteOff() or event.isNoteOn():
                # MuseScore writes the shorter of two voices' unison as a
                # note with no volume or no length.
                starts = sounding.get((event.channel, event.pitch))
                if starts and (start := starts.pop(0)) < tick:
                    spans.append((start, tick + 1, event.pitch))
    changes = sorted(tempos.items())
    notes = []
    for start, end, pitch in sorted(spans):
        begins = seconds_at(start, changes, midi.ticksPerQuarterNote)
        ends = seconds_at(end, changes, midi.ticksPerQuarterNote)
        notes.append(f"{begins:.3f} {ends - begins:.3f} {pitch}")
    return notes


if __name__ == "__main__":
    out = Path(sys.argv[1])
    for file in map(Path, sys.argv[2:]):
        text = json.dumps(play(file), indent=0)
        (out / f"{file.stem}.json").write_text(text + "\n")
