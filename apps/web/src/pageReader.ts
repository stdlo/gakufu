// The reader, which reads the music of a PDF or of photos in the page: its
// pages are drawn first, and what reads them is a worker that is started, and
// whose files are fetched, only once it is known what is to be read.
// Cancelling ends the worker, and what it held goes with it.

import { isPdf } from '@gakufu/reader'
import {
  drawPages,
  NotFetched,
  ReadRefused,
  type DrawnPage,
  type PagePicture,
  type Refusal,
} from '@gakufu/reader/draw'
import type { ReadPages, ReadProgress } from '@gakufu/reader/page'
import { keepAwake } from './awake.ts'
import { markReading } from './cutShort.ts'
import { inWords, type Told } from './pointer.ts'
import type { FromReader, ToReader } from './readPages.worker.ts'

// A reading takes about 1 GB, as measured on one page, and more in an older
// Safari. A browser that tells its device's memory rounds it down to 0.25,
// 0.5, 1, 2, 4, or 8.
const LEAST_MEMORY_GB = 2

// A phone or a tablet, where a finger presses, can't run the script.
const TOO_OLD: Told = {
  keys: 'Needs Safari 17.4, Chrome 119, or newer. Or use the script.',
  touch: 'Needs iOS 17.4, or Chrome 119 on Android. Or use a computer.',
}

const TOO_LITTLE_MEMORY =
  'Too little memory here. Use the script below, on a computer.'

const ONE_KIND = 'One PDF, or photos: not both, and not two PDFs.'

const NOT_FETCHED =
  'The reader didn’t load. Check the network, then read again.'

const STOPPED: Told = {
  keys: 'The reader stopped. Close other tabs, or use the script below.',
  touch: 'The reader stopped. Close other tabs, or read it on a computer.',
}

const NO_MUSIC = 'No staves found. Printed music, the right way up?'

// What went wrong, in words for whoever pressed Read.
export class ReadFailed extends Error {}

function refused(refusal: Refusal, files: File[]): string {
  if (refusal.kind === 'no picture') {
    return `${refusal.name} isn’t a picture. Choose a PDF, JPEG, or PNG.`
  }
  if (refusal.kind === 'locked') {
    return `${refusal.name} has a password. Save a copy without one.`
  }
  if (refusal.kind === 'damaged') {
    return `${refusal.name} couldn’t be opened as a PDF. Try another copy.`
  }
  const { count } = refusal
  const has = files.some(isPdf)
    ? `The PDF has ${count === 1 ? '1 page' : `${count} pages`}`
    : `There ${count === 1 ? 'is 1 photo' : `are ${count} photos`}`
  return `${has}. Type which to read, as “2 4-6”, or nothing for all.`
}

// Why these files can't be read on this device at all, known before
// anything is fetched.
function refusedAtOnce(files: File[]): string | undefined {
  if (
    files.filter(isPdf).length > 1 ||
    (files.some(isPdf) && files.length > 1)
  ) {
    return ONE_KIND
  }
  // What Pyodide asks of a browser at least, Safari 17.4, Chrome 119, and
  // Firefox 124, all have this, and hardly an older one has.
  if (!('withResolvers' in Promise)) return inWords(TOO_OLD)
  if (
    'deviceMemory' in navigator &&
    typeof navigator.deviceMemory === 'number' &&
    navigator.deviceMemory < LEAST_MEMORY_GB
  ) {
    return TOO_LITTLE_MEMORY
  }
  return undefined
}

// Draws the pages of one PDF, or of photos, and finds the lines of music on
// them, which takes no fetching. `typed` is which pages, and it stops at those
// that are `enough`. Fails with a `ReadFailed`, and once the signal is aborted
// never settles.
export async function drawChosen(
  files: File[],
  typed: string,
  signal: AbortSignal,
  onPage: (drawn: number, of: number) => void,
  enough: (pages: DrawnPage[]) => boolean,
): Promise<DrawnPage[]> {
  const refusal = refusedAtOnce(files)
  if (refusal) throw new ReadFailed(refusal)
  const base = readerFolder()
  const takeOffMark = markReading()
  signal.addEventListener('abort', takeOffMark)
  try {
    return await drawPages({ files, typed, base }, signal, onPage, enough)
  } catch (error) {
    if (error instanceof ReadRefused) {
      throw new ReadFailed(refused(error.refusal, files))
    }
    const isNotFetched = error instanceof NotFetched
    throw new ReadFailed(isNotFetched ? NOT_FETCHED : inWords(STOPPED))
  } finally {
    signal.removeEventListener('abort', takeOffMark)
    takeOffMark()
  }
}

function readerFolder(): string {
  return new URL('reader/', document.baseURI).href
}

// How many pieces one worker reads. It finds the staves of all it is sent
// before it reads the first, so with a whole book the first score would be
// long in coming, and a reading that was stopped before it would leave none.
const PIECES_A_WORKER = 10

// What is told of a reading, each piece by its number from 0.
export type Hears = {
  onProgress: (progress: ReadProgress) => void
  onRead: (piece: number, read: ReadPages) => void
  // A piece was not read, and why.
  onUnread: (piece: number, why: string) => void
}

// Has one worker read the pieces, and gives the piece it broke at, or nothing
// once it has been through them all. Fails with a `ReadFailed` where it could
// not begin.
function readUntilItBreaks(
  message: ToReader,
  signal: AbortSignal,
  { onProgress, onRead, onUnread }: Hears,
): Promise<number | undefined> {
  return new Promise<number | undefined>((resolve, reject) => {
    const worker = new Worker(
      new URL('./readPages.worker.ts', import.meta.url),
      { type: 'module' },
    )
    signal.addEventListener('abort', () => worker.terminate())
    let last: ReadProgress = { kind: 'fetching', share: 0 }
    // What reads the staves is fetched after they are found, and a worker
    // that breaks then has more likely run out of memory.
    let hasBegun = false
    const broke = (isNotFetched: boolean) => {
      worker.terminate()
      if (last.kind !== 'fetching') resolve(last.piece)
      else {
        const message = isNotFetched ? NOT_FETCHED : inWords(STOPPED)
        reject(new ReadFailed(message))
      }
    }
    // A message that was on its way when the reading was cancelled is not
    // heard.
    worker.addEventListener(
      'message',
      ({ data }: MessageEvent<FromReader>) => {
        if (data.kind === 'read') {
          if (data.read) onRead(data.piece, data.read)
          else onUnread(data.piece, NO_MUSIC)
        } else if (data.kind === 'finished') {
          worker.terminate()
          resolve(undefined)
        } else if (data.kind === 'failed') broke(data.while === 'fetching')
        else {
          last = data
          hasBegun ||= data.kind !== 'fetching'
          onProgress(data)
        }
      },
      { signal },
    )
    // The worker's own script could not be fetched, or the worker broke
    // in a way it could not tell of itself, as when it runs out of memory.
    worker.addEventListener('error', () => broke(!hasBegun), { signal })
    worker.postMessage(message)
  })
}

// Reads the music of so many pieces, each as a score of its own, a worker for
// every few, whose pages `picturesOf` gives, in order, just before. One that the
// reader breaks at is told of, and a new reader goes on with those that are
// left. `oneStaffPart` is what plays the parts of one staff,
// by its name in MusicXML, where that was asked. Fails with a `ReadFailed`
// where nothing can be read, and once the signal is aborted never settles.
export async function readInPage(
  count: number,
  picturesOf: (pieces: number[]) => Promise<PagePicture[][]>,
  oneStaffPart: string | undefined,
  signal: AbortSignal,
  hears: Hears,
): Promise<void> {
  const takeOffMark = markReading()
  const letSleep = keepAwake()
  const end = () => {
    takeOffMark()
    letSleep()
  }
  signal.addEventListener('abort', end)
  try {
    let left = Array.from({ length: count }, (_, piece) => piece)
    while (left.length > 0) {
      const now = left.slice(0, PIECES_A_WORKER)
      // The worker counts the pieces it is sent, and whoever asked all.
      const numberOf = (piece: number) => now[piece] ?? piece
      const done = (piece: number) => {
        left = left.filter((one) => one !== numberOf(piece))
      }
      const message: ToReader = {
        pieces: await picturesOf(now),
        oneStaffPart,
        base: readerFolder(),
      }
      signal.throwIfAborted()
      const brokeAt = await readUntilItBreaks(message, signal, {
        onProgress: (progress) =>
          hears.onProgress(
            progress.kind === 'fetching'
              ? progress
              : { ...progress, piece: numberOf(progress.piece) },
          ),
        onRead: (piece, read) => {
          done(piece)
          hears.onRead(numberOf(piece), read)
        },
        onUnread: (piece, why) => {
          done(piece)
          hears.onUnread(numberOf(piece), why)
        },
      })
      // It may break once a piece is read, before it says what it goes on with.
      if (brokeAt === undefined || !left.includes(numberOf(brokeAt))) continue
      done(brokeAt)
      hears.onUnread(numberOf(brokeAt), inWords(STOPPED))
    }
  } finally {
    signal.removeEventListener('abort', end)
    end()
  }
}
