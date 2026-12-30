import type { ImportReport } from '@gakufu/core'
import { useEffect, useState } from 'react'
import { loadPages } from '../lazy.ts'
import type { OpenBook } from './cutting.ts'

type Pages = Awaited<ReturnType<typeof loadPages>>

// Opens a book where it is cut into its pieces, once that is fetched. A book
// that is gone opens the library.
export function CutOpener(props: {
  book: string
  onImported: (id: string, report: ImportReport) => void
}) {
  const [opened, setOpened] = useState<{
    book: OpenBook
    Screen: Pages['CutScreen']
  }>()
  const [problem, setProblem] = useState<string>()

  useEffect(() => {
    let isLeft = false
    async function open() {
      const { CutScreen, openCutting } = await loadPages()
      const book = await openCutting(props.book)
      if (isLeft) return
      if (book) setOpened({ book, Screen: CutScreen })
      else location.replace('#/')
    }
    open().catch((error: unknown) =>
      setProblem(error instanceof Error ? error.message : String(error)),
    )
    return () => {
      isLeft = true
    }
  }, [props.book])

  if (opened) {
    const { Screen, book } = opened
    return <Screen opened={book} onImported={props.onImported} />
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
