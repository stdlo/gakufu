# PDF to score

Two scripts that turn a PDF of printed sheet music into a score Gakufu opens, on your own computer. They install and run [Audiveris](https://github.com/Audiveris/audiveris), a free program that reads printed music. The PDF is sent nowhere. The app links to both under "Import PDF", as another way than reading the PDF in the page, and one that reads the lyrics too.

**`convert.ps1` has never run on Windows, and `convert.sh` has never run on a Mac.** What has been tried:

- `convert.sh` ran whole on aarch64 Linux, downloads included, and on x86_64 Linux under an emulator. On WSL it is untried. For a Mac, the download was checked on Linux, but the commands that open it, and the program in it, have not run.
- `convert.ps1` ran on Linux in PowerShell 7, with a Linux Audiveris in place of the Windows one, and another tool unpacking the real Windows download in place of `msiexec`. An analyzer found nothing in it that Windows PowerShell 5.1 lacks.

## Use

On Windows, in PowerShell:

```powershell
cd ~\Downloads
powershell -ExecutionPolicy Bypass -File convert.ps1 song.pdf
```

On a Mac, Linux, or WSL, in a terminal:

```sh
cd ~/Downloads
sh convert.sh song.pdf
```

In WSL, the Downloads folder of Windows is `/mnt/c/Users/<your name>/Downloads`.

Either one writes `song.mxl`, the music, and `song.omr`, the pages with the place of every measure, beside the PDF. In Gakufu's library, press "Open a file" and choose both at once, or drop both on the page. The `.mxl` file also opens alone, without the original page beside it.

A page without music in the middle of a PDF splits it into pieces: `song.piece1.mxl`, `song.piece2.mxl`, and so on. Open each with the same `song.omr`.

A PNG, JPEG, or TIFF works like a PDF. Nothing is ever written over: a script stops when a score of that name is already there.

## What they download

Only what is missing, once, from the projects' own GitHub releases and repository. Each script says what it is about to download, and checks each file's SHA-256 against a value written in the script.

| What | For | Size | From |
|---|---|---|---|
| Audiveris 5.11.0 | Windows (`.msi`) | 85 MB | `github.com/Audiveris/audiveris` |
| | Mac (`.dmg`), Apple silicon or Intel | 85 or 87 MB | |
| | Linux (`.deb`) | 78 MB | |
| Java 25 (Temurin) | Linux on aarch64 only | 61 MB | `github.com/adoptium/temurin25-binaries` |
| English for text recognition, 4.1.0 | all | 23 MB | `github.com/tesseract-ocr/tessdata` |

The Audiveris project warns that `audiveris.com` and `audiveris.net` are not its own.

Everything goes into one folder, which takes 200 to 300 MB, along with Audiveris's settings and the log of the last run, `last-run.log`:

- Windows: `%LOCALAPPDATA%\gakufu-pdf-to-score`
- Mac, Linux, and WSL: `~/.gakufu-pdf-to-score`

The packages are unpacked there rather than installed, so neither script asks for an administrator's password. An Audiveris that is already installed in its usual place is used instead of a download. For one anywhere else, put the path of its program in the `AUDIVERIS` environment variable. The scripts and the app were tried with version 5.11.0.

## What may need your own hands

- **Linux and WSL:** Audiveris needs `fontconfig` and a font, and the script needs `curl`. When one is missing, the script stops and prints the `sudo apt install` line. It needs glibc 2.34 or later: Ubuntu 22.04, Debian 12, or newer.
- **Windows:** when Windows refuses to unpack the download, the script says so. `winget install audiveris.org.Audiveris` then installs it, which asks for an administrator, and the script finds it. Audiveris is not signed, so Smart App Control, where it is on, may refuse to start it.

## Remove it

```powershell
powershell -ExecutionPolicy Bypass -File convert.ps1 -Uninstall
```

```sh
sh convert.sh --uninstall
```

This deletes that one folder and nothing else.
