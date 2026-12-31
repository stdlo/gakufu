import { loadPages } from '../lazy.ts'
import { factsOf } from '../LibraryRow.tsx'
import { PlainRow, useRowActions, type RowProps } from '../PlainRow.tsx'
import { bookAddress } from './address.ts'
import { loadBook, loadPiece } from './books.ts'
import { useHere } from './useHere.tsx'
import { usePdfExport } from './usePdfExport.tsx'

const GONE = 'It is no longer in the library.'

async function duplicate(id: string): Promise<string> {
  const { duplicatePiece } = await loadPages()
  return duplicatePiece(id)
}

// One score of the library that is pages.
// In its book's row, that says why the book's pages are not synced.
export function PagesRow(props: RowProps & { isInBook: boolean }) {
  const { listed, face, isInBook } = props
  const { run, duplicating, selecting, deleting, said } = useRowActions(
    props,
    duplicate,
  )
  const pdf = usePdfExport(run, read)
  const here = useHere([listed.id], run)

  async function read() {
    const stored = await loadPiece(listed.id)
    const book = stored && (await loadBook(stored.piece.book))
    if (!book) throw new Error(GONE)
    return { book, piece: stored.piece }
  }

  return (
    <PlainRow
      face={face}
      sign="sheet"
      facts={[
        ...factsOf(listed),
        isInBook && here.held ? undefined : here.where,
      ]}
      isKept={here.isSynced}
      items={[
        {
          label: 'Cut into pieces',
          run: () =>
            void run(async () => {
              location.hash = bookAddress((await read()).book.id)
            }),
        },
        duplicating,
        { label: 'Export PDF', run: () => void run(pdf.start) },
        ...here.keeping,
        ...here.removing,
        selecting,
        deleting,
      ]}
    >
      {said}
      {!isInBook && here.said}
      {pdf.said && (
        <p className="row-note" role="status">
          {pdf.said}
        </p>
      )}
    </PlainRow>
  )
}
