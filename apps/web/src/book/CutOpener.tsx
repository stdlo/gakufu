import type { Book } from '@gakufu/pages'
import { useEffect, useState } from 'react'
import { loadPages } from '../lazy.ts'
import { loadBook } from './books.ts'

type Pages = Awaited<ReturnType<typeof loadPages>>

// Opens a book where it is cut into its pieces, once that is fetched. A book
// that is gone opens the library.
export function CutOpener(props: { book: string }) {
  const [opened, setOpened] = useState<{
    book: Book
    Screen: Pages['CutScreen']
  }>()
  const [problem, setProblem] = useState<string>()

  useEffect(() => {
    let isLeft = false
    Promise.all([loadBook(props.book), loadPages()]).then(
      ([book, { CutScreen }]) => {
        if (isLeft) return
        if (book) setOpened({ book, Screen: CutScreen })
        else location.replace('#/')
      },
      (error: unknown) =>
        setProblem(error instanceof Error ? error.message : String(error)),
    )
    return () => {
      isLeft = true
    }
  }, [props.book])

  if (opened) return <opened.Screen book={opened.book} />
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
