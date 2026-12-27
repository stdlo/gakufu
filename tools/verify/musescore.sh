#!/bin/sh
# Makes everything in fixtures/musescore again but the scores under
# `downloaded`, of which it makes only the MusicXML.
#
# musescore.sh PYTHON MSCORE4 MSCORE3 WORK
#
# MSCORE4 and MSCORE3 start MuseScore 4 and 3 where they can open a display.
# WORK is an empty folder.
set -eu
python=$1 mscore4=$2 mscore3=$3 work=$4
tools=$(cd "$(dirname "$0")" && pwd)
fixtures=$(cd "$tools/../../fixtures" && pwd)
out=$fixtures/musescore
mkdir -p "$out/version-3" "$out/version-4"

# MuseScore $1 converts the files after the first two, as
# musescore_jobs.py says for $2. It names in its log what it can't convert:
# version 4 crashes on some of the test suite's tuplets.
convert() {
  mscore=$1 into=$2
  shift 2
  "$python" "$tools/musescore_jobs.py" "$into" "$@" >"$work/jobs.json"
  "$mscore" -j "$work/jobs.json" || echo "$mscore did not convert it all" >&2
}

"$python" "$tools/musescore_scores.py" "$work"
convert "$mscore3" "$out/version-3" \
  "$fixtures"/musicxml/*.mxl "$work"/both/*.mscx
convert "$mscore4" "$out/version-4" \
  "$fixtures"/musicxml/*.mxl "$fixtures"/expected/suite/*.musicxml \
  "$work"/both/*.mscx "$work"/version-4/*.mscx
convert "$mscore4" beside "$out"/*/*.msc[xz]
