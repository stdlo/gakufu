#!/bin/sh
# Makes everything in fixtures/expected again.
#
# make.sh PYTHON MSCORE WORK SUITE CHART
#
# PYTHON has music21 and Verovio installed. MSCORE starts MuseScore where it
# can open a display. WORK is an empty folder. SUITE is the xmlFiles folder of
# the MusicXML test suite, and CHART is what recorder.py reads.
set -eu
python=$1 mscore=$2 work=$3 suite=$4 chart=$5
tools=$(cd "$(dirname "$0")" && pwd)
fixtures=$(cd "$tools/../../fixtures" && pwd)
expected=$fixtures/expected
mkdir -p "$work"/plain "$work"/midi "$work"/held "$work"/held-midi \
  "$work"/unsigned "$work"/signed \
  "$expected"/scores "$expected"/reading "$expected"/playing \
  "$expected"/held "$expected"/drawing "$expected"/midi \
  "$expected"/midi-with-instruments

# MuseScore converts every file of folder $1 into folder $2, to format $3. It
# crashes on some of the test suite's tremolos, which then have no answer.
convert() {
  for file in "$1"/*; do
    "$mscore" -o "$2/$(basename "$file" .musicxml).$3" "$file" ||
      echo "MuseScore can't convert $file" >&2
  done
}

"$python" "$tools/drawing_scores.py" "$expected/scores"
"$python" "$tools/audible.py" "$expected/suite" \
  "$suite"/45d-Repeats-Nested-Alternatives.musicxml "$suite"/45e-*.musicxml \
  "$suite"/45j-*.musicxml "$suite"/46a-*.musicxml
set -- "$fixtures"/musicxml/*.mxl "$expected"/suite/*.musicxml \
  "$expected"/scores/*.musicxml

"$python" "$tools/reading.py" "$expected/reading" "$@"

"$python" "$tools/plain.py" "$work/plain" "$@"
convert "$work/plain" "$work/midi" mid
cp "$work"/midi/*.mid "$expected/midi/"
"$mscore" -o "$expected/midi-with-instruments/hensel-bitte.mid" \
  "$fixtures/musicxml/hensel-bitte.mxl"
"$python" "$tools/playing.py" "$expected/playing" "$work"/midi/*.mid

# The scores whose fermatas are compared, played with them left in.
"$python" "$tools/plain.py" --with-fermatas "$work/held" \
  "$expected"/suite/21d-*.musicxml "$expected"/suite/42a-*.musicxml \
  "$expected"/scores/fermatas.musicxml
convert "$work/held" "$work/held-midi" mid
"$python" "$tools/playing.py" "$expected/held" "$work"/held-midi/*.mid

"$python" "$tools/unsigned.py" "$work/unsigned" \
  "$fixtures"/musicxml/*.mxl "$expected"/scores/*.musicxml
convert "$work/unsigned" "$work/signed" musicxml
"$python" "$tools/drawing.py" "$expected/drawing" "$work"/signed/*.musicxml
"$python" "$tools/key_signatures.py" "$expected"

"$python" "$tools/transposing.py" "$expected" "$fixtures"/musicxml/*.mxl
"$python" "$tools/chords.py" "$expected"
"$python" "$tools/recorder.py" "$expected" "$chart"
