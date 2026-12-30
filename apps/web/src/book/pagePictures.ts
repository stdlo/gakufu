import type { Book } from '@gakufu/pages'
import { PagesWorker } from './drawing.ts'

// The pages of a book as pictures, each drawn as sharp as the screen once it is
// asked for, and kept until they are ended.
export class PagePictures {
  readonly #book: Book
  readonly #onFailed: () => void
  readonly #worker = new PagesWorker()
  readonly #listeners = new Set<() => void>()
  // The address of each page's picture, or nothing while it is drawn.
  readonly #urls = new Map<number, string | undefined>()

  constructor(book: Book, onFailed: () => void) {
    this.#book = book
    this.#onFailed = onFailed
  }

  // Tells whoever listens of each picture that is drawn.
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  urlOf(page: number): string | undefined {
    return this.#urls.get(page)
  }

  // Draws a page that many CSS pixels wide, unless it is drawn or being drawn.
  async ask(index: number, width: number): Promise<void> {
    const page = this.#book.pages[index]
    if (!page || this.#urls.has(index)) return
    this.#urls.set(index, undefined)
    const { frame, height, asItWas = false } = page
    const box = { ...frame, top: 0, bottom: height }
    const wide = frame.right - frame.left
    const scale = Math.min(1, (width * window.devicePixelRatio) / wide)
    try {
      const { picture } = await this.#worker.picture(this.#book, {
        page,
        box,
        width: Math.round(wide * scale),
        height: Math.round(height * scale),
        asItWas,
      })
      this.#urls.set(index, URL.createObjectURL(picture))
      for (const listener of this.#listeners) listener()
    } catch (error) {
      // It is drawn when it is next asked for.
      this.#urls.delete(index)
      const isEnded =
        error instanceof DOMException && error.name === 'AbortError'
      if (!isEnded) this.#onFailed()
    }
  }

  end(): void {
    this.#worker.end()
    for (const url of this.#urls.values()) if (url) URL.revokeObjectURL(url)
    this.#urls.clear()
  }
}
