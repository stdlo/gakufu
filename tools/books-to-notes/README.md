# Books to notes

Turns PDFs of music books into notes, on your own computer: each piece a Gakufu file with its page beside it, and each place that may be wrong an issue. It is Gakufu's own reader, run without a browser over as many files as you give it. Nothing of yours is sent anywhere.

**It makes mistakes, and it can't tell you of all of them.** Settle every issue, and then still compare each measure with its page before you rely on it. How often it is wrong is under [How right it is](#how-right-it-is).

## Use

It needs this repository, Node 26, and pnpm. With Nix, in fish, from the repository's folder:

```fish
nix shell nixpkgs#nodejs_26 nixpkgs#pnpm
pnpm install --frozen-lockfile
pnpm books ~/Books
```

`~/Books` is a folder of PDFs, and of folders of them; one or more PDFs work too. The first time, it stops and says what it still needs, 171 MB, and from where. `--fetch` gets that, once:

```fish
pnpm books ~/Books --fetch
```

A page doesn't say what plays a line of one staff. It is read as a piano's; for a book of recorder or guitar music, say so:

```fish
pnpm books ~/Books/Recorder --recorder
pnpm books ~/Books/Guitar --guitar
```

A book is read on for what it was begun for. To change that, delete its folder. A piece that is in Gakufu already keeps its instrument when its folder is brought in again; it is changed in the menu of its row.

It then reads one book after another, and says of each piece how many issues it has. In `~/Books/Gakufu`, or the folder given after `--to`, it writes:

- a folder for each book, with a `.gakufu` file for each piece;
- `pieces.html`, which lists every piece of every book there, whenever it was read, with the pages it is on and how many issues it had when it was read.

Stop it with `Ctrl+C` whenever you like. The same command goes on with the pieces that are left, and with any the reader stopped at, as it does when the memory runs out. It reads again a piece whose file you deleted. To have a whole book read again, delete its folder; a book whose PDF is changed is read again by itself, and the files of its earlier pieces go. A piece is the same one to Gakufu as long as its pages are the same, so one you brought in stays as you left it.

It reads with one processor core and lets everything else on the computer go first. A Mac that sleeps stops it; `caffeinate -i pnpm books ~/Books` keeps the Mac awake until it is done.

In Gakufu's library press “Import”, then “Open a folder”, and choose a book's folder, or `Gakufu` for all of them. Each book is one row that opens to its pieces, and each piece says how many issues are left, or “No issues left” once you have settled every one, which does not say that every note is right. Bring the folder in again when more of it is read: the pieces you have stay as you left them.

## What it does

1. Each page is drawn. One that is a scan is cleaned and held straight, as in the app.
2. The pieces are found as "Import PDF" finds them, by their final bar lines, numbers, and names. A book with none of those stays one piece.
3. homr reads each piece.
4. Something else then says what notes the piece has. Where a notation program made the page, that is the page itself: its noteheads, accidentals, and clefs are characters of a music font, and are read as what they are. Otherwise homr reads the page a second time, made a little smaller, and the two readings are compared note by note, voice by voice, in their order, with their rests, ties, small notes, and repeats.
5. A measure is in doubt when homr was unsure of a note in it, when its notes don't add up, or when the two of step 4 differ. Where the measures can't be matched to the page at all, or homr found no staves on a page that has some, every one is, and `pieces.html` names such a page.

## How right it is

Measured on music whose every note is known. A measure is wrong when any note in it is missing, too many, or has another pitch, accidental, or length. "Marked" is the share of all measures that are in doubt.

| Pages | Measures | Wrong | Wrong and marked | Wrong and not marked | Marked |
|---|---|---|---|---|---|
| A scanned book of piano pieces, 7 pages | 191 | 44 | 41 | 3 | 50% |
| 16 piano scores as clean scans, 32 pages | 606 | 37 | 32 | 5 | 20% |
| The same 16 as MuseScore's PDFs, notes alone | 606 | 19 | 19 | 0 | 15% |

- On a scan about one wrong measure in ten has no mark. So a score whose issues are all settled can still be wrong.
- homr mostly makes the same mistake in both readings of a scan. With voices, times, rests, ties, small notes, and repeats counted too, 109 measures of the 16 scores were wrong, and 38 of those had no mark.
- In MuseScore's PDFs the notes were caught each time, but not when each is played: 24 more measures had the right notes at a wrong time, as a wrong figure on a group of three, and 2 of those had no mark.
- Nothing checks slurs, dynamics, fingerings, ornaments, or words on any page, nor, on a page a notation program made, when a note is played, its voice, rests, ties, small notes, or repeats. A scan's words are not read at all, so its pieces are named by the book and their number.

The page's own signs are read where its font follows SMuFL, the standard that names the signs of a music font, and the PDF says which character each is. MuseScore's PDFs do, in each of its fonts tried: Leland, Bravura, Petaluma, Gonville, and Emmentaler. LilyPond's do not say it, and PDFs from Finale, Sibelius, and Dorico have not been tried. Those are read twice, as a scan is.

## What it takes

- On one core of an ARM server, a scanned page took 2 minutes 20 seconds, and a page from MuseScore 53 seconds, since it is read once. **It has not run on a Mac.**
- Up to 1.6 GB of memory.
- Between a quarter and half a megabyte for each page, since its picture is in the file.

## What it uses

It installs nothing of its own. The reader's files are those the app is built with, kept in `node_modules/.cache/gakufu-reader` and checked on every run against the SHA-256 in `packages/reader/src/files.ts`, so that one that was cut short or damaged is asked for again: Pyodide's packages from `cdn.jsdelivr.net`, homr's models from `github.com`, and homr from `files.pythonhosted.org`. homr is under the GNU Affero General Public License version 3, with a permission for apps, and its models under CC BY-SA 4.0: [its folder](../../packages/reader/homr/README.md) says which of its files are changed.
