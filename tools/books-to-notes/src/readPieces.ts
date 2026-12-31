// Reads the pieces of a book that are left, and writes each as a Gakufu file
// with its page in it.

import { createHash } from 'node:crypto'
import { Worker } from 'node:worker_threads'
import {
  importMusicXml,
  markUnsure,
  measuresWithLostNotes,
  type MeasureRef,
  type Score,
} from '@gakufu/core'
import type { Part } from '@gakufu/pages'
import { pngOf, sixteenGrays } from '@gakufu/pages/files'
import { engravedMeasures } from '@gakufu/reader/engravedNotes'
import type { PagePicture } from '@gakufu/reader/pdfPage'
import type { ReadPages, ToRead } from '@gakufu/reader/page'
import { pieceToFile, type Original } from '@gakufu/reader/pieceFile'
import { tieToPages } from '@gakufu/reader/score'
import { signsBetween, type Signs } from '@gakufu/reader/signs'
import { measuresUnlike, type SecondLook } from '@gakufu/reader/unlike'
import type { Word } from '@gakufu/reader/words'
import { issuesOf } from '@gakufu/web/issues'
import {
  fileOfPiece,
  piecesLeft,
  saveBook,
  writeWhole,
  type Book,
  type Piece,
} from './book.ts'
import {
  linesOf,
  madeSmaller,
  openBookPages,
  type BookPages,
  type DrawnPage,
  type Gray,
} from './bookPages.ts'
import type { FromReader } from './reading.worker.ts'

// How many pieces are read before they are written. A reading holds more memory
// the longer it goes on, and gives it back only as its worker ends.
const PIECES_AT_ONCE = 5

// As many as tell any two pieces apart.
const ID_LETTERS = 32

const NO_MUSIC = 'No staves found.'
const NO_SCORE = 'What was read couldn’t be made a score.'

type DrawnPiece = {
  // What its pages look like, in short, which is the piece's id: read again, or
  // from another copy of the book, it is the same piece.
  id: string
  pages: PagePicture[]
  // Whether each page has staves on it, whatever the reader finds.
  haveStaves: boolean[]
  // The notes that the signs of a notation program say it has, where one drew
  // it, and else its pages as another picture, for a second reading.
  check: Extract<SecondLook, { engraved: unknown }> | { again: PagePicture[] }
}

async function pictureOf(picture: Gray): Promise<PagePicture> {
  const png = pngOf(await sixteenGrays(picture))
  const { width, height } = picture
  return { picture: new Blob([png], { type: 'image/png' }), width, height }
}

function partOf({ width, data }: Gray, { top, bottom }: Part): Gray {
  const part = data.subarray(top * width, bottom * width)
  return { width, height: bottom - top, data: part }
}

function wordsIn(words: Word[], { top, bottom }: Part): Word[] {
  return words
    .filter(({ baseline }) => baseline >= top && baseline < bottom)
    .map((word) => ({ ...word, baseline: word.baseline - top }))
}

async function drawPieces(
  pages: BookPages,
  pieces: { parts: Part[] }[],
): Promise<DrawnPiece[]> {
  // Two pieces after one another are often on one page.
  let last: { number: number; page: DrawnPage } | undefined
  const drawn: DrawnPiece[] = []
  for (const { parts } of pieces) {
    const pictures: PagePicture[] = []
    const again: PagePicture[] = []
    const signs: Signs[] = []
    const haveStaves: boolean[] = []
    const id = createHash('sha256')
    for (const part of parts) {
      const number = part.page + 1
      if (last?.number !== number) {
        last = { number, page: await pages.draw(number) }
      }
      const { picture, words, engraved } = last.page
      const own = partOf(picture, part)
      id.update(`${own.width} by ${own.height} `).update(own.data)
      haveStaves.push(linesOf(own).lines.length > 0)
      pictures.push({
        ...(await pictureOf(own)),
        words: wordsIn(words, part),
      })
      again.push(await pictureOf(madeSmaller(own)))
      if (engraved) {
        const { signs: drawn, scale } = engraved
        signs.push(signsBetween(drawn, part.top / scale, part.bottom / scale))
      }
    }
    const engraved = engravedMeasures(signs)
    const isEngraved = engraved.some(({ staves }) => staves.flat().length > 0)
    drawn.push({
      id: id.digest('hex').slice(0, ID_LETTERS),
      pages: pictures,
      haveStaves,
      check: isEngraved ? { engraved } : { again },
    })
  }
  return drawn
}

function everyMeasure(score: Score): MeasureRef[] {
  return score.parts.flatMap(({ staves }, part) =>
    staves.flatMap(({ measures }, staff) =>
      measures.map((_, measure) => ({ part, staff, measure })),
    ),
  )
}

// The score that homr wrote, unless it is one that can't be opened.
function scoreIn({ musicXml }: ReadPages, id: string) {
  try {
    return importMusicXml(musicXml, id)
  } catch {
    return undefined
  }
}

// Gives a score that was read its id and its title, and marks every measure in
// doubt: those that homr was unsure of, those that don't add up, those with more
// voices than a score has room for, and those that a second look at the pages
// has otherwise. One that is not `isWhole`, with a page of music missing, has
// every measure in doubt.
export async function scoreOf(
  read: ReadPages,
  { id, title, isWhole }: { id: string; title: string; isWhole: boolean },
  look: SecondLook,
): Promise<{ score: Score; original: Original } | undefined> {
  const made = scoreIn(read, id)
  if (!made) return undefined
  const { pages } = read
  const score = { ...made.score, title }
  const doubted = isWhole
    ? [...measuresWithLostNotes(made.report), ...measuresUnlike(score, look)]
    : score.measures.keys()
  const tied = tieToPages(score, pages, { isNamed: true, doubted })
  const pictures = await Promise.all(
    pages.map(
      async ({ picture }) => new Uint8Array(await picture.arrayBuffer()),
    ),
  )
  if (tied) {
    return {
      score: tied.score,
      original: { pages: pictures, layout: tied.layout },
    }
  }
  // Where the measures can't be matched to the pages, nothing says which of them
  // are in doubt.
  const places = pages.map(({ width, height }) => ({
    width,
    height,
    measures: [],
  }))
  return {
    score: markUnsure(score, everyMeasure(score), 'page'),
    original: { pages: pictures, layout: { pages: places } },
  }
}

// The pages of the PDF, from 1, that have staves of which the reader found none.
function pagesMissed(
  { pages }: ReadPages,
  { parts }: Piece,
  haveStaves: boolean[],
): number[] {
  return parts
    .filter(
      (_, index) =>
        haveStaves[index] && pages[index]?.reading.systems.length === 0,
    )
    .map(({ page }) => page + 1)
}

// Has one worker read the pieces in turn, until it has been through them all or
// breaks.
function readUntilItEnds(
  workerData: Required<ToRead>,
  onRead: (read: ReadPages | undefined) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./reading.worker.ts', import.meta.url), {
      workerData,
    })
    let hasBegun = false
    worker.on('message', (message: FromReader) => {
      if (message.kind === 'read') onRead(message.read)
      hasBegun ||= message.kind !== 'fetching'
    })
    // One that breaks before it has begun would break again.
    worker.on('error', (error) => (hasBegun ? resolve() : reject(error)))
    worker.on('exit', () => resolve())
  })
}

// What came of a piece: what was read, or why nothing can be, or that the reader
// stopped at it, which it may not do another time.
type Read = ReadPages | { unread: string } | 'stopped'

// Reads each piece as a score of its own. One that the reader stops at is passed
// over, and a new worker goes on with those after it.
async function readAll({
  pieces,
  oneStaffPart,
}: Required<ToRead>): Promise<Read[]> {
  const all: Read[] = []
  while (all.length < pieces.length) {
    const left = { pieces: pieces.slice(all.length), oneStaffPart }
    await readUntilItEnds(left, (read) => {
      all.push(read ?? { unread: NO_MUSIC })
    })
    if (all.length < pieces.length) all.push('stopped')
  }
  return all
}

// What a second look at each piece says is in it, unless the reader stopped.
async function lookAgain(
  drawn: DrawnPiece[],
  oneStaffPart: string,
): Promise<(SecondLook | 'stopped')[]> {
  const again = drawn.flatMap(({ check }) =>
    'again' in check ? [check.again] : [],
  )
  const second = (await readAll({ pieces: again, oneStaffPart })).values()
  return drawn.map(({ id, check }) => {
    if ('engraved' in check) return check
    const read = second.next().value
    if (!read || read === 'stopped') return 'stopped'
    const made = 'musicXml' in read ? scoreIn(read, id) : undefined
    return { again: made?.score }
  })
}

// Writes a piece that was read as its file, and notes on it what came of it.
async function writePiece(
  file: string,
  piece: Piece,
  {
    pages: { id, haveStaves },
    read,
    look,
  }: {
    pages: DrawnPiece
    read: ReadPages | { unread: string }
    look: SecondLook
  },
): Promise<void> {
  if ('unread' in read) {
    piece.unread = read.unread
    return
  }
  const missed = pagesMissed(read, piece, haveStaves)
  const isWhole = missed.length === 0
  const made = await scoreOf(read, { id, title: piece.title, isWhole }, look)
  if (!made) {
    piece.unread = NO_SCORE
    return
  }
  const { score, original } = made
  await writeWhole(file, pieceToFile(score, original))
  piece.read = {
    measures: score.measures.length,
    issues: issuesOf(score).length,
    ...(!isWhole && { missed }),
  }
}

// `onDone` is told of each piece once what came of it is kept, and `onStopped` of
// each that the reader stopped at, which is left for the next time.
export async function readBook(
  book: Book,
  file: string,
  {
    onDone,
    onStopped,
  }: {
    onDone: (index: number) => Promise<void>
    onStopped: (index: number) => void
  },
): Promise<void> {
  const stopped = new Set<number>()
  for (;;) {
    const now = piecesLeft(book)
      .filter((index) => !stopped.has(index))
      .slice(0, PIECES_AT_ONCE)
    if (now.length === 0) return
    const asked = now.flatMap((index) => book.pieces[index] ?? [])
    const pages = await openBookPages(file)
    const drawn = await drawPieces(pages, asked)
    await pages.close()
    const { oneStaffPart } = book
    const first = drawn.map((piece) => piece.pages)
    const readings = await readAll({ pieces: first, oneStaffPart })
    const looks = await lookAgain(drawn, oneStaffPart)

    for (const [at, index] of now.entries()) {
      const piece = book.pieces[index]
      const [pages, read, look] = [drawn[at], readings[at], looks[at]]
      if (!piece || !pages || !read || !look) continue
      if (read === 'stopped' || look === 'stopped') {
        stopped.add(index)
        onStopped(index)
        continue
      }
      await writePiece(fileOfPiece(book, index), piece, { pages, read, look })
      await saveBook(book)
      await onDone(index)
    }
  }
}
