// The reader, which reads the music of a PDF or of photos in the page: a
// worker that is started, and whose files are fetched, only when
// something is to be read. Cancelling ends the worker, and what it held
// goes with it.

import { isPdf } from '@gakufu/reader'
import type { ReadPages, ReadProgress, Refusal } from '@gakufu/reader/page'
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

const NOT_FETCHED = 'The reader didn’t load. Check the network, then “Read”.'

const STOPPED: Told = {
  keys: 'The reader stopped. Close other tabs, or use the script below.',
  touch: 'The reader stopped. Close other tabs, or read it on a computer.',
}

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
  if (refusal.kind === 'no music') {
    return 'No staves found. Printed music, the right way up?'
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

// Reads the music of one PDF, or of photos, until the signal is aborted.
// `pages` is which pages, as typed. Fails with a `ReadFailed`.
export function readInPage(
  files: File[],
  pages: string,
  signal: AbortSignal,
  onProgress: (progress: ReadProgress) => void,
): Promise<ReadPages> {
  const refusal = refusedAtOnce(files)
  if (refusal) return Promise.reject(new ReadFailed(refusal))
  return new Promise((resolve, reject) => {
    const takeOffMark = markReading()
    const worker = new Worker(
      new URL('./readPages.worker.ts', import.meta.url),
      { type: 'module' },
    )
    const stop = () => {
      worker.terminate()
      takeOffMark()
    }
    signal.addEventListener('abort', stop)
    let isReading = false
    const end = (act: () => void) => {
      stop()
      act()
    }
    // A message that was on its way when the reading was cancelled is not
    // heard.
    worker.addEventListener(
      'message',
      ({ data }: MessageEvent<FromReader>) => {
        if (data.kind === 'read') end(() => resolve(data.read))
        else if (data.kind === 'refused') {
          end(() => reject(new ReadFailed(refused(data.refusal, files))))
        } else if (data.kind === 'failed') {
          const isFetching = data.while === 'fetching'
          const message = isFetching ? NOT_FETCHED : inWords(STOPPED)
          end(() => reject(new ReadFailed(message)))
        } else {
          // What reads the staves is fetched after they are found, and a
          // worker that breaks then has more likely run out of memory.
          isReading ||= data.kind !== 'fetching'
          onProgress(data)
        }
      },
      { signal },
    )
    // The worker's own script could not be fetched, or the worker broke
    // in a way it could not tell of itself, as when it runs out of memory.
    worker.addEventListener(
      'error',
      () => {
        const message = isReading ? inWords(STOPPED) : NOT_FETCHED
        end(() => reject(new ReadFailed(message)))
      },
      { signal },
    )
    const message: ToReader = {
      files,
      pages,
      base: new URL('reader/', document.baseURI).href,
    }
    worker.postMessage(message)
  })
}
