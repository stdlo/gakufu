import {
  partsOf,
  type Book,
  type PagesPiece,
  type Writing,
} from '@gakufu/pages'
import { useState, type ReactNode } from 'react'
import { download, fileName } from '../download.ts'
import { loadPages } from '../lazy.ts'

type State =
  | { is: 'asking'; make: (withMarks: boolean) => void }
  | { is: 'making' }
  | { is: 'made'; save: () => void }

// Makes a PDF of a score that is pages and saves it, and where something is
// written on them asks whether that is to be in it. What it gives says how
// that goes. A browser that lets a page save a file only just after a press
// gets another, on the button that is there once the PDF is made. `run` does
// the work and says what went wrong with it.
export function usePdfExport(
  run: (work: () => Promise<void>) => Promise<void>,
) {
  const [state, setState] = useState<State>()

  async function make(
    book: Book,
    piece: PagesPiece,
    strokes?: Writing['strokes'],
  ) {
    setState({ is: 'making' })
    let worker
    try {
      const { PagesWorker } = await loadPages()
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

  async function start(book: Book, piece: PagesPiece) {
    setState(undefined)
    const { loadMarks } = await loadPages()
    const strokes = await loadMarks(book.id)
    const isWrittenOn = partsOf(piece, book).some(({ page }) =>
      strokes.has(book.pages[page]?.number ?? 0),
    )
    if (!isWrittenOn) return make(book, piece)
    setState({
      is: 'asking',
      make: (withMarks) =>
        void run(() => make(book, piece, withMarks ? strokes : undefined)),
    })
  }

  let said: ReactNode
  if (state?.is === 'asking') {
    said = (
      <>
        <button onClick={() => state.make(true)}>With marks</button>{' '}
        <button onClick={() => state.make(false)}>Without marks</button>
      </>
    )
  } else if (state?.is === 'making') said = 'Making the PDF…'
  else if (state) said = <button onClick={state.save}>Save the PDF</button>
  return { start, said }
}
