import { isWrittenOn, type Book, type PagesPiece } from '@gakufu/pages'
import { useState, type ReactNode } from 'react'
import { download, fileName } from '../download.ts'
import { loadPages } from '../lazy.ts'

type State =
  | { is: 'asking' }
  | { is: 'making' }
  | { is: 'made'; save: () => void }

// Makes a PDF of a score that is pages and saves it, and where something is
// written on them asks whether that is to be in it. What it gives says how
// that goes. A browser that lets a page save a file only just after a press
// gets another, on the button that is there once the PDF is made. `run` does
// the work and says what went wrong with it, and `read` gives the score as it
// is now, which may have changed since the question was asked.
export function usePdfExport(
  run: (work: () => Promise<void>) => Promise<void>,
  read: () => Promise<{ book: Book; piece: PagesPiece }>,
) {
  const [state, setState] = useState<State>()

  async function make(withMarks: boolean) {
    setState({ is: 'making' })
    let worker
    try {
      const { book, piece } = await read()
      const { loadMarks, PagesWorker } = await loadPages()
      const strokes = withMarks ? await loadMarks(book.id) : undefined
      worker = new PagesWorker()
      const pdf = await worker.exported(book, piece, strokes)
      const save = () => {
        download(`${fileName(piece.title)}.pdf`, pdf, 'application/pdf')
        setState(undefined)
      }
      if (navigator.userActivation?.isActive) save()
      else setState({ is: 'made', save })
    } catch (error) {
      setState(undefined)
      throw error
    } finally {
      worker?.end()
    }
  }

  async function start() {
    setState(undefined)
    const { book, piece } = await read()
    const { loadMarks } = await loadPages()
    const isAsked = isWrittenOn(piece, book, await loadMarks(book.id))
    if (isAsked) setState({ is: 'asking' })
    else await make(false)
  }

  let said: ReactNode
  if (state?.is === 'asking') {
    said = (
      <>
        <button onClick={() => void run(() => make(true))}>With marks</button>{' '}
        <button onClick={() => void run(() => make(false))}>
          Without marks
        </button>
      </>
    )
  } else if (state?.is === 'making') said = 'Making the PDF…'
  else if (state) said = <button onClick={state.save}>Save the PDF</button>
  return { start, said }
}
