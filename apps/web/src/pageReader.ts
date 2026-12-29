// The reader, which reads the music of a PDF or of photos in the page: a
// worker that is started, and whose files are fetched, only when
// something is to be read. Cancelling ends the worker, and what it held
// goes with it.

import { isPdf } from '@gakufu/reader'
import type { ReadPages, ReadProgress, Refusal } from '@gakufu/reader/page'
import type { FromReader, ToReader } from './readPages.worker.ts'

// A reading takes 1.4 to 2.2 GB, as measured on one page. A browser that
// tells its device's memory rounds it down to 0.25, 0.5, 1, 2, 4, or 8.
const LEAST_MEMORY_GB = 4

const TOO_LITTLE_MEMORY =
  'Too little memory here. Use the script below, on a computer.'

const OLD_BROWSER =
  'This browser is too old. Use a newer one, or the script below.'

const ONE_KIND = 'One PDF, or photos: not both, and not two PDFs.'

const NOT_FETCHED = 'The reader didn’t load. Check the network, then “Read”.'

const STOPPED =
  'The reader stopped. It needs 2 GB: close tabs or use the script.'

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
  // homr's Python waits for its models by switching stacks in WebAssembly.
  if (!('Suspending' in WebAssembly)) return OLD_BROWSER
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
    const worker = new Worker(
      new URL('./readPages.worker.ts', import.meta.url),
      { type: 'module' },
    )
    signal.addEventListener('abort', () => worker.terminate())
    let isReading = false
    const end = (act: () => void) => {
      worker.terminate()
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
          const message = data.while === 'fetching' ? NOT_FETCHED : STOPPED
          end(() => reject(new ReadFailed(message)))
        } else {
          isReading = data.kind === 'reading'
          onProgress(data)
        }
      },
      { signal },
    )
    // The worker's own script could not be fetched, or the worker broke
    // in a way it could not tell of itself, as when it runs out of memory.
    worker.addEventListener(
      'error',
      () =>
        end(() => reject(new ReadFailed(isReading ? STOPPED : NOT_FETCHED))),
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
