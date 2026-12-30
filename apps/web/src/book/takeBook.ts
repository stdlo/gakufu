// Takes the pages of a PDF or of photos into the library's storage, cleaned
// where they are scans or photos.

import { framed, type Book, type BookPage } from '@gakufu/pages'
import { isPdf, pagesIn } from '@gakufu/reader'
import { newId } from '../db.ts'
import { beginBook, dropBook } from './changeBooks.ts'
import { PagesFailed, PagesWorker } from './drawing.ts'

const ONE_KIND = 'One PDF, or photos: not both, and not two PDFs.'
const NO_SUCH_PAGES = 'No such pages. Type them as “2 4-6”, or nothing for all.'

// Takes the pages that are typed, or all, and gives the book they make, which
// is stored and not in the library yet. `onPage` hears which page is being taken. When it
// fails, with a `PagesFailed`, or is aborted, nothing of it is left.
export async function takeBook(
  files: File[],
  typed: string,
  signal: AbortSignal,
  onPage: (page: number, of: number) => void,
): Promise<Book> {
  const [first] = files
  if (!first || (files.some(isPdf) && files.length > 1)) {
    throw new PagesFailed(ONE_KIND)
  }
  const id = newId()
  const name = first.name.replace(/\.[^.]+$/, '')
  const worker = new PagesWorker()
  const stop = () => worker.end()
  signal.addEventListener('abort', stop)
  const begun: Book = { id, name, from: 'photos', pages: [], original: 0 }
  try {
    await beginBook(begun)
    const stored = await worker.store(id, files, signal)
    const numbers = pagesIn(typed, stored.pages)
    if (!numbers) throw new PagesFailed(NO_SUCH_PAGES)
    const { from, original } = stored
    const pages: BookPage[] = []
    for (const [index, number] of numbers.entries()) {
      onPage(index + 1, numbers.length)
      pages.push(await worker.take({ id, from, original }, number, { signal }))
    }
    const taken = {
      ...begun,
      from,
      original,
      pages: framed(pages, from),
    }
    await beginBook(taken)
    return taken
  } catch (error) {
    worker.end()
    await dropBook(id)
    throw error
  } finally {
    signal.removeEventListener('abort', stop)
    worker.end()
  }
}
