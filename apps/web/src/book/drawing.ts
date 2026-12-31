// Asks the worker that has the books' pages for one thing after another, and
// ends it now and then: Safari's engine holds several times the size of every
// canvas until the thread that drew on it is gone.

import type { Book, BookPage, PagesPiece, Turn, Writing } from '@gakufu/pages'
import type { PagePicture } from '@gakufu/reader/pdfPage'
import type { BookKey } from './cameAs.ts'
import { bring } from './bringing.ts'
import { itemsIn } from './packs.ts'
import type {
  Answer,
  Ask,
  Bring,
  Drawing,
  Refusal,
  ToPages,
} from './pages.worker.ts'
import type { StoredBook } from '../db.ts'

// How many answers one worker gives.
const LASTS = 10

// Why a book could not be stored or a page not be taken, in words to show.
export class PagesFailed extends Error {}
// It is on another device, and could not be fetched.
export class PagesNotHere extends PagesFailed {}

const TOO_OLD = 'Needs Safari 16.4, Chrome 80, Firefox 114, or newer.'
const STOPPED = 'The pages stopped. Close other tabs, then try again.'

function inWords(refusal: Refusal): string {
  if (refusal.kind === 'no room') {
    return 'No room for it here. Delete a book, or take fewer pages.'
  }
  if (refusal.kind === 'not here') return refusal.why
  const { kind, name } = refusal
  if (kind === 'no picture') {
    return `${name} isn’t a picture. Choose a PDF, JPEG, or PNG.`
  }
  if (kind === 'locked') {
    return `${name} has a password. Save a copy without one.`
  }
  return `${name} couldn’t be opened as a PDF. Try another copy.`
}

type Asked = {
  ask: Ask
  signal?: AbortSignal | undefined
  resolve: (answer: Answer) => void
  reject: (error: unknown) => void
}

function isOf<Kind extends Answer['kind']>(
  answer: Answer,
  kind: Kind,
): answer is Extract<Answer, { kind: Kind }> {
  return answer.kind === kind
}

// A book, or what of one is needed to draw its pages.
export type DrawnBook = BookKey & Pick<StoredBook, 'isBrought' | 'packs'>

function keyOf({ id, from, original, isBrought, packs }: DrawnBook): BookKey {
  const isPictured =
    isBrought === true &&
    itemsIn({ packs }).some(({ kind }) => kind === 'picture')
  return { id, from, original, isPictured }
}

export class PagesWorker {
  #worker: Worker | undefined
  #answered = 0
  #asked: Asked[] = []
  #now: Asked | undefined

  // Ends it for good. Nothing that was asked for is answered any more.
  end(): void {
    this.#stop()
    const left = [...(this.#now ? [this.#now] : []), ...this.#asked]
    this.#now = undefined
    this.#asked = []
    const ended = new DOMException('Ended', 'AbortError')
    for (const { reject } of left) reject(ended)
  }

  // What the worker holds goes with it.
  #stop(): void {
    this.#worker?.terminate()
    this.#worker = undefined
    this.#answered = 0
  }

  #start(): Worker {
    const worker = new Worker(new URL('./pages.worker.ts', import.meta.url), {
      type: 'module',
    })
    worker.addEventListener(
      'message',
      ({ data }: MessageEvent<Answer | Bring>) => {
        if (data.kind === 'bring') {
          const { wanted } = data
          void bring(wanted.book, wanted).then((why) => {
            const brought = { wanted, ...(why && { whyNot: why.message }) }
            worker.postMessage({ brought } satisfies ToPages)
          })
          return
        }
        this.#answered += 1
        this.#settle(({ resolve, reject }) => {
          if (data.kind === 'refused') {
            const isAway = data.refusal.kind === 'not here'
            const Failed = isAway ? PagesNotHere : PagesFailed
            reject(new Failed(inWords(data.refusal)))
          } else if (data.kind === 'failed') {
            reject(new PagesFailed(STOPPED, { cause: data.why }))
          } else resolve(data)
        })
      },
    )
    // Its script could not be fetched, or it ran out of memory.
    worker.addEventListener('error', () => {
      this.#stop()
      this.#settle(({ reject }) => reject(new PagesFailed(STOPPED)))
    })
    return worker
  }

  #settle(how: (asked: Asked) => void): void {
    const asked = this.#now
    this.#now = undefined
    if (asked) how(asked)
    this.#next()
  }

  #next(): void {
    if (this.#now) return
    const next = this.#asked.shift()
    if (!next) return
    if (next.signal?.aborted) {
      next.reject(next.signal.reason)
      this.#next()
      return
    }
    this.#now = next
    if (this.#answered >= LASTS) this.#stop()
    this.#worker ??= this.#start()
    const message: ToPages = {
      ask: next.ask,
      base: new URL('reader/', document.baseURI).href,
    }
    this.#worker.postMessage(message)
  }

  async #answer<Kind extends Answer['kind']>(
    ask: Ask,
    kind: Kind,
    signal?: AbortSignal,
  ): Promise<Extract<Answer, { kind: Kind }>> {
    if (!('OffscreenCanvas' in window)) throw new PagesFailed(TOO_OLD)
    const answer = await new Promise<Answer>((resolve, reject) => {
      this.#asked.push({ ask, signal, resolve, reject })
      this.#next()
    })
    if (signal?.aborted && answer.kind === 'drawn') answer.picture.close()
    signal?.throwIfAborted()
    if (!isOf(answer, kind)) throw new Error(`Asked to ${ask.kind}`)
    return answer
  }

  store(book: string, files: File[], signal: AbortSignal) {
    return this.#answer({ kind: 'store', book, files }, 'stored', signal)
  }

  // A page as it came, whatever is shown of it.
  async asItCame(book: DrawnBook, page: BookPage): Promise<Blob> {
    const ask: Ask = { kind: 'came', book: keyOf(book), page }
    return (await this.#answer(ask, 'came')).picture
  }

  async take(
    book: DrawnBook,
    number: number,
    options: { turn?: Turn; signal?: AbortSignal } = {},
  ): Promise<BookPage> {
    const { turn, signal } = options
    const ask: Ask = {
      kind: 'take',
      book: keyOf(book),
      number,
      ...(turn !== undefined && { turn }),
    }
    return (await this.#answer(ask, 'taken', signal)).page
  }

  async draw(
    book: DrawnBook,
    drawing: Drawing,
    signal: AbortSignal,
  ): Promise<ImageBitmap> {
    const ask: Ask = { kind: 'draw', book: keyOf(book), drawing }
    return (await this.#answer(ask, 'drawn', signal)).picture
  }

  // Some of a page as a file, with the words on it.
  async picture(
    book: DrawnBook,
    drawing: Drawing,
    signal?: AbortSignal,
  ): Promise<PagePicture> {
    const ask: Ask = { kind: 'picture', book: keyOf(book), drawing }
    return (await this.#answer(ask, 'pictured', signal)).picture
  }

  // The score as a PDF, with what is written on its pages if that is given.
  async exported(
    book: Book,
    piece: PagesPiece,
    strokes?: Writing['strokes'],
  ): Promise<Uint8Array<ArrayBuffer>> {
    const ask: Ask = {
      kind: 'export',
      book: { ...book, ...keyOf(book) },
      piece,
      ...(strokes && { strokes }),
    }
    return (await this.#answer(ask, 'exported')).pdf
  }
}
