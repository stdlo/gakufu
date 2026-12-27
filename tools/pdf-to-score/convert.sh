#!/bin/sh
# Turns a PDF of printed sheet music into the two files Gakufu opens, with
# Audiveris, on macOS, Linux, and WSL. The README beside it, at
# https://github.com/stdlo/gakufu/tree/main/tools/pdf-to-score, says more.
#
# What has been run: all of it on aarch64 Linux, and on x86_64 Linux under an
# emulator.
# What has not:
# - macOS: nothing has run on a Mac. The disk image's checksum and the path of
#   the program in it are from the real download; the `hdiutil` commands that
#   open it, and the program, are untried.
# - WSL, and a Linux other than Debian: untried.
set -eu

readonly RELEASES=https://github.com/Audiveris/audiveris/releases/download/5.11.0

usage() {
  cat <<'END'
Turns a PDF of printed sheet music into a score that Gakufu opens.

  sh convert.sh song.pdf      writes song.mxl and song.omr beside song.pdf
  sh convert.sh --uninstall   removes everything this script downloaded

A picture (PNG, JPEG, or TIFF) works too. To use an Audiveris that is
somewhere unusual, put the path of its program in AUDIVERIS.
END
}

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

# Everything this script downloads or keeps is in this one folder.
own_folder() {
  case ${HOME:-} in
    /?*) printf '%s\n' "$HOME/.gakufu-pdf-to-score" ;;
    *) fail 'HOME does not name your home folder, so there is nowhere to install.' ;;
  esac
}

# Deletes a folder, if it is this script's own folder or inside it.
remove_own() {
  case $1 in
    */../* | */..) fail "Not deleting $1." ;;
    "$folder" | "$folder"/?*) rm -rf -- "$1" ;;
    *) fail "Not deleting $1: it is outside $folder." ;;
  esac
}

uninstall() {
  [ -d "$folder" ] || fail "There is nothing to remove: $folder does not exist."
  remove_own "$folder"
  echo "Removed $folder. Your PDFs and scores are untouched."
}

# --- Installing ---

sha256_of() {
  if command -v sha256sum >/dev/null; then
    sha256sum <"$1"
  else
    shasum -a 256 <"$1"
  fi | cut -d ' ' -f 1
}

# download <address> <SHA-256> <file>
download() {
  echo "Downloading $1"
  curl --proto '=https' --fail --location --progress-bar --output "$3" "$1" ||
    fail 'The download failed. Check your network, then run this again.'
  [ "$(sha256_of "$3")" = "$2" ] ||
    fail "The download is not the file it should be, so it was thrown away: $1"
}

# Sets `engine` to the Audiveris to run, or to nothing when there is none.
find_engine() {
  if [ -n "${AUDIVERIS:-}" ]; then
    [ -x "$AUDIVERIS" ] || fail "AUDIVERIS names no program: $AUDIVERIS"
    engine=$AUDIVERIS
    return
  fi
  for engine in \
    "$folder/engine/run" \
    /opt/audiveris/bin/Audiveris \
    /Applications/Audiveris.app/Contents/MacOS/Audiveris; do
    [ ! -x "$engine" ] || return 0
  done
  engine=
}

# What Audiveris needs that only the system's own package manager can add.
check_linux() {
  missing=
  command -v curl >/dev/null || missing="$missing curl"
  [ -n "$(fc-list 2>/dev/null)" ] || missing="$missing fontconfig fonts-dejavu-core"
  if ! command -v dpkg-deb >/dev/null; then
    command -v ar >/dev/null || missing="$missing binutils"
    command -v zstd >/dev/null || missing="$missing zstd"
  fi
  [ -z "$missing" ] || fail "Audiveris needs some packages of your system first. On Ubuntu or Debian, WSL's
included, install them with this, then run this script again. Other systems
name them much the same.

  sudo apt install$missing"
}

# Prints what is about to be downloaded, before any of it is.
announce() {
  echo "Reading music needs these, once. They go into $folder:"
  if [ -z "$engine" ]; then
    case $system in
      Darwin-*) echo '- Audiveris 5.11.0 (85 to 87 MB), from github.com/Audiveris/audiveris' ;;
      *) echo '- Audiveris 5.11.0 (78 MB), from github.com/Audiveris/audiveris' ;;
    esac
    case $system in
      Linux-aarch64) echo '- Java 25 (61 MB), from github.com/adoptium/temurin25-binaries' ;;
    esac
    echo '  Audiveris is free software under the AGPL 3.0 licence.'
  fi
  [ -f "$language" ] ||
    echo '- English for its text recognition (23 MB), from github.com/tesseract-ocr/tessdata'
}

# Each engine is put together in $work/engine, as a folder with a program
# named `run`, and moved into place whole.
install_engine() {
  mkdir "$work/engine"
  case $system in
    Darwin-arm64)
      install_mac arm64 17491af8b6d40153b031dd1f0815e37213f0999ef23f10586af46706e59b2eb6
      ;;
    Darwin-x86_64)
      install_mac x86_64 11794424c6f1698617836a77d2c5818c46405a3fe7388281c623c4e383fa33cb
      ;;
    Linux-x86_64)
      unpack_linux_package
      cat >"$work/engine/run" <<'END'
#!/bin/sh
exec "${0%/*}/opt/audiveris/bin/Audiveris" "$@"
END
      ;;
    Linux-aarch64) install_linux_arm ;;
  esac
  chmod +x "$work/engine/run"
  remove_own "$folder/engine"
  mv "$work/engine" "$folder/engine"
  engine=$folder/engine/run
}

install_mac() {
  download "$RELEASES/Audiveris-5.11.0-macosx-$1.dmg" "$2" "$work/audiveris.dmg"
  # The image asks to have its licence agreed to when it is opened, which a
  # copy converted to a plain image doesn't.
  hdiutil convert -quiet -format UDTO -o "$work/plain" "$work/audiveris.dmg"
  mkdir "$work/volume"
  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$work/volume" "$work/plain.cdr"
  cp -R "$work/volume/Audiveris.app" "$work/engine/Audiveris.app"
  hdiutil detach -quiet "$work/volume"
  cat >"$work/engine/run" <<'END'
#!/bin/sh
exec "${0%/*}/Audiveris.app/Contents/MacOS/Audiveris" "$@"
END
}

# The package is unpacked, never installed, so this needs no root.
unpack_linux_package() {
  package=$work/audiveris.deb
  download "$RELEASES/Audiveris-5.11.0-ubuntu24.04-x86_64.deb" \
    f20113aaa33b3149ec8d6a09b2a7963360e65fafd92d69389987a85bbc3ec7a3 "$package"
  if command -v dpkg-deb >/dev/null; then
    dpkg-deb -x "$package" "$work/engine"
  else
    ar p "$package" data.tar.zst | zstd -dc | tar -xf - -C "$work/engine"
  fi
}

# Audiveris has no package for aarch64, but the jars in the other one hold
# the native libraries for both. Only its Java and launcher are replaced.
install_linux_arm() {
  unpack_linux_package
  remove_own "$work/engine/opt/audiveris/lib/runtime"
  remove_own "$work/engine/opt/audiveris/bin"
  download \
    https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5.1%2B2/OpenJDK25U-jre_aarch64_linux_hotspot_25.0.5.1_2.tar.gz \
    c6161dcfb365024fbfbcda265343d562d6f821c78dd8e7aeaeaf294893f6ff8b "$work/java.tar.gz"
  mkdir "$work/engine/java"
  tar -xzf "$work/java.tar.gz" -C "$work/engine/java" --strip-components=1
  # These are the package's own Java options, with a smaller heap. Its jar
  # has to come first: it finds its resources beside whatever does.
  cat >"$work/engine/run" <<'END'
#!/bin/sh
here=${0%/*}
app=$here/opt/audiveris/lib/app
exec "$here/java/bin/java" \
  --add-exports=java.desktop/sun.awt.image=ALL-UNNAMED \
  --enable-native-access=ALL-UNNAMED \
  -Dfile.encoding=UTF-8 \
  -Xmx3g \
  -cp "$app/audiveris.jar:$app/*" \
  Audiveris "$@"
END
}

# Without this file Audiveris reads no titles or lyrics, and doesn't say so.
# It needs the one of this version, not a newer one.
install_language() {
  mkdir -p "$folder/tessdata"
  download https://github.com/tesseract-ocr/tessdata/raw/4.1.0/eng.traineddata \
    daa0c97d651c19fba3b25e81317cd697e9908c8208090c94c3905381c23fc047 "$work/eng.traineddata"
  mv "$work/eng.traineddata" "$language"
}

install_missing() {
  if [ -z "$engine" ]; then
    system=$(uname -s)-$(uname -m)
    case $system in
      Darwin-arm64 | Darwin-x86_64) ;;
      Linux-x86_64 | Linux-aarch64) check_linux ;;
      *) fail "Audiveris has no version for $system. On Windows, use convert.ps1." ;;
    esac
  fi
  announce
  [ -n "$engine" ] || install_engine
  [ -f "$language" ] || install_language
}

# --- Converting ---

# Runs Audiveris on one file, whose results it writes beside it. Its home is
# this script's folder, so its settings and logs stay in there too.
run_engine() (
  unset XDG_CONFIG_HOME XDG_CACHE_HOME XDG_DATA_HOME
  export HOME="$folder/home" TESSDATA_PREFIX="$folder/tessdata"
  # Java reads this itself, and takes the inner quotes away.
  # shellcheck disable=SC2089
  JAVA_TOOL_OPTIONS="-Duser.home=\"$HOME\""
  if [ "$(uname -s)" = Linux ]; then
    # It only writes files, but on Linux it would load GTK and X11, which
    # not every system has, to ask about a screen.
    export GDK_SCALE=1
    JAVA_TOOL_OPTIONS="$JAVA_TOOL_OPTIONS -Djava.awt.headless=true"
  fi
  # shellcheck disable=SC2090
  export JAVA_TOOL_OPTIONS
  # Left on, that constant takes an indented line of music for the start of
  # another piece.
  "$engine" -batch -export \
    -constant org.audiveris.omr.sheet.ProcessingSwitches.indentations=false \
    -output "$work" -- "$1" 2>&1
)

show_progress() {
  tee -a "$log" | sed -n \
    -e 's/.*| \([0-9]*\) sheets\{0,1\} in .*/  \1 page(s) to read/p' \
    -e 's/.*| End of Stub#\([0-9]*\).*/  page \1 done/p'
}

explain_failure() {
  if grep -q InvalidPasswordException "$log"; then
    fail 'The PDF is locked with a password. Save a copy without one and convert that.'
  elif grep -q 'Cannot find a loader' "$log"; then
    fail 'The file could not be opened. It may be damaged: save it again as a PDF.'
  elif grep -q OutOfMemoryError "$log"; then
    fail 'Audiveris ran out of memory. Split the PDF and convert fewer pages at a time.'
  elif grep -q 'Too large image' "$log"; then
    fail 'The pages are too large to read. Scan them at 300 dots an inch.'
  elif grep -q -e 'No system found' -e 'flagged as invalid' -e 'too low interline' "$log"; then
    fail 'No music was found on the pages. They may be text, handwriting, or too blurred.'
  fi
  tail -n 15 "$log" >&2
  fail "Audiveris stopped before it had read the music. All it said is in $log"
}

# Audiveris's exit code doesn't tell success, only an .mxl file does.
has_score() {
  for score in "$work"/input*.mxl; do
    [ ! -f "$score" ] || return 0
  done
  return 1
}

convert() {
  [ -f "$1" ] || fail "There is no file $1."
  kind=$(printf '%s' "${1##*.}" | tr '[:upper:]' '[:lower:]')
  case $kind in
    pdf | png | jpg | jpeg | tif | tiff) ;;
    *) fail "This converts a PDF, PNG, JPEG, or TIFF, not $1." ;;
  esac
  name=$(basename -- "$1")
  name=${name%.*}
  target=$(CDPATH='' cd -- "$(dirname -- "$1")" && pwd)/$name
  for made in "$target.mxl" "$target.omr" "$target".piece*.mxl; do
    [ ! -e "$made" ] || fail "$made is already there. Move or rename it, then run this again."
  done

  mkdir -p "$folder/home"
  work=$(mktemp -d "$folder/work.XXXXXX")
  find_engine
  if [ -z "$engine" ] || [ ! -f "$language" ]; then install_missing; fi

  echo "Reading $1 with $engine"
  : >"$log"
  # Its own name for the file, as Audiveris shortens some names.
  cp -- "$1" "$work/input.$kind"
  run_engine "$work/input.$kind" | show_progress
  [ -f "$work/input.omr" ] || explain_failure
  # A page without music keeps all the others from being exported. By now
  # the project file has it marked, and a second run exports the rest.
  has_score || run_engine "$work/input.omr" | show_progress
  has_score || explain_failure
  hand_over
}

# A page without music in between makes the music on each side a piece of
# its own, in its own file: input.mvt1.mxl, input.mvt2.mxl, and so on.
hand_over() {
  mv "$work/input.omr" "$target.omr"
  set -- "$work"/input*.mxl
  echo
  if [ $# -eq 1 ]; then
    mv "$1" "$target.mxl"
    echo 'Done. In Gakufu, press "Open a file" and choose both of these at once:'
    echo "  $target.mxl"
    echo "  $target.omr"
    return
  fi
  echo "Done. The pages hold $# pieces. In Gakufu, press \"Open a file\" and choose"
  echo 'one piece at a time, each together with the .omr file:'
  for score in "$@"; do
    piece=$target.piece${score##*.mvt}
    mv "$score" "$piece"
    echo "  $piece"
  done
  echo "  $target.omr"
}

clean_up() {
  [ -n "$work" ] || return 0
  # Only an installation on a Mac that was cut short leaves this open.
  if [ -d "$work/volume/Audiveris.app" ] && ! hdiutil detach -quiet "$work/volume"; then
    return 0
  fi
  remove_own "$work"
}

main() {
  folder=$(own_folder)
  language=$folder/tessdata/eng.traineddata
  log=$folder/last-run.log
  work=
  case ${1:-} in
    '' | -h | --help) usage ;;
    --uninstall) uninstall ;;
    *)
      [ $# -eq 1 ] || fail 'Give one file. If its name has spaces, put it in quotes.'
      trap clean_up EXIT
      trap 'exit 130' INT TERM
      convert "$1"
      ;;
  esac
}

main "$@"
