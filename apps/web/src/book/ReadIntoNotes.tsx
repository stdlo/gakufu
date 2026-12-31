import type { ImportReport } from '@gakufu/core'
import type { Book, PagesPiece, Part } from '@gakufu/pages'
import { useState } from 'react'
import { standBeside } from '../db.ts'
import { hasOneStaff, likelyInstrument } from './instruments.ts'
import { READING_TAKES } from './inWords.ts'
import { OneStaffField } from './OneStaffField.tsx'
import type { Made } from './readPieces.ts'
import { ReadingStatus } from './ReadingStatus.tsx'
import { useReading } from './useReading.ts'

// Reads a score that is pages into notes: a second score, which has these pages
// as its original and opens once it is made.
export function ReadIntoNotes(props: {
  // The score as it is stored now, by a name that was just typed.
  piece: () => Promise<PagesPiece>
  book: Book
  parts: Part[]
  onRead: (id: string, report: ImportReport) => void
}) {
  const { piece, book, parts } = props
  const asksInstrument = hasOneStaff(book.pages, parts)
  const [instrument, setInstrument] = useState(() =>
    likelyInstrument(book.pages),
  )
  const [problem, setProblem] = useState<string>()
  const { reading, read, cancel } = useReading()
  const isBusy = reading !== undefined

  async function start() {
    let made: Made | undefined
    setProblem(undefined)
    try {
      const { id, title, composer } = await piece()
      const isRead = await read(
        book,
        [{ title, composer, parts }],
        asksInstrument ? instrument : undefined,
        {
          onMade: async (_, score) => {
            made = score
            await standBeside(id, score.id)
          },
          onUnread: (_, why) => setProblem(why),
        },
      )
      if (isRead && made) props.onRead(made.id, made.report)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <details>
      <summary>Read into notes</summary>
      <div className="form">
        <p>{READING_TAKES}</p>
        {asksInstrument && (
          <OneStaffField
            instrument={instrument}
            isBusy={isBusy}
            onInstrument={setInstrument}
          />
        )}
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        {reading && <ReadingStatus reading={reading} />}
        {/* Two buttons, told apart by key, as in the form that reads a file. */}
        {isBusy ? (
          <button
            key="cancel"
            // The second click of a double click on “Read” falls on it.
            onClick={(event) => {
              if (event.detail <= 1) cancel()
            }}
          >
            Cancel
          </button>
        ) : (
          <button key="read" className="primary" onClick={() => void start()}>
            Read
          </button>
        )}
      </div>
    </details>
  )
}
