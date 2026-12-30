import { loadPages } from '../lazy.ts'
import { PlainRow, useRowActions, type RowProps } from '../PlainRow.tsx'
import { bookAddress } from './address.ts'
import { loadBook, loadPiece } from './books.ts'
import { pagesInWords } from './inWords.ts'
import { useHere } from './useHere.tsx'
import { usePdfExport } from './usePdfExport.tsx'

const GONE = 'It is no longer in the library.'

async function duplicate(id: string): Promise<string> {
  const { duplicatePiece } = await loadPages()
  return duplicatePiece(id)
}

// One score of the library that is pages.
export function PagesRow(props: RowProps) {
  const { listed } = props
  const { run, duplicating, deleting, said } = useRowActions(props, duplicate)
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
      listed={listed}
      standing={here.standing}
      kind={pagesInWords(listed.pages ?? 0)}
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
        ...here.items,
        deleting,
      ]}
    >
      {said}
      {here.said}
      {pdf.said && (
        <p className="row-note" role="status">
          {pdf.said}
        </p>
      )}
    </PlainRow>
  )
}
