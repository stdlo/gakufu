import type { Book, PagesPiece } from '@gakufu/pages'
import { useState } from 'react'
import { download, fileName } from '../download.ts'
import { loadPages } from '../lazy.ts'

// Makes a PDF of a score that is pages and saves it. What it gives says how
// that goes. A browser that lets a page save a file only just after a press
// gets another, on the button that is there once the PDF is made.
export function usePdfExport() {
  const [state, setState] = useState<
    'making' | { save: () => void } | undefined
  >()

  async function start(book: Book, piece: PagesPiece) {
    setState('making')
    let worker
    try {
      const { PagesWorker } = await loadPages()
      worker = new PagesWorker()
      const pdf = await worker.exported(book, piece)
      const save = () => {
        download(`${fileName(piece.title)}.pdf`, pdf, 'application/pdf')
        setState(undefined)
      }
      if (navigator.userActivation?.isActive) save()
      else setState({ save })
    } catch (error) {
      setState(undefined)
      throw error
    } finally {
      worker?.end()
    }
  }

  const said =
    state === 'making'
      ? 'Making the PDF…'
      : state && <button onClick={state.save}>Save the PDF</button>
  return { start, said }
}
