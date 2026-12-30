import type { ImportReport } from '@gakufu/core'
import { useEffect, useState } from 'react'
import { loadBookPage } from './lazy.ts'
import { getBook } from './openBook.ts'

type BookPage = Awaited<ReturnType<typeof loadBookPage>>

// Opens the book that is to be cut into its pieces, once its page is
// fetched. With no book, as after the page is loaded again, it goes back to
// the library.
export function BookOpener(props: {
  onImported: (id: string, report: ImportReport) => void
}) {
  const [Page, setPage] = useState<{ BookPage: BookPage }>()
  const [problem, setProblem] = useState<string>()
  const book = getBook()

  useEffect(() => {
    if (!getBook()) {
      location.replace('#/')
      return
    }
    loadBookPage().then(
      (BookPage) => setPage({ BookPage }),
      (error: unknown) =>
        setProblem(error instanceof Error ? error.message : String(error)),
    )
  }, [])

  if (book && Page) {
    return <Page.BookPage book={book} onImported={props.onImported} />
  }
  if (!problem) return null
  return (
    <main className="library">
      <p className="problem" role="alert">
        {problem}
      </p>
      <a href="#/">Back to the library</a>
    </main>
  )
}
