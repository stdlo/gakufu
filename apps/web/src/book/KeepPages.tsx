import { linesThatBegin, sizeOf, type Book } from '@gakufu/pages'
import { textThatFits } from '@gakufu/core'
import { useEffect, useRef, useState } from 'react'
import { keepAwake } from '../awake.ts'
import { useFilesRefused } from '../filesRefused.ts'
import { hasPlace } from '../place.ts'
import { bookAddress } from './address.ts'
import { dropBook, keepBook } from './changeBooks.ts'
import { PagesFailed } from './drawing.ts'
import { pagesInWords, sizeInWords } from './inWords.ts'
import { takesToSend } from './packs.ts'
import { takeBook } from './takeBook.ts'

// How much of the person's room syncing a book takes, and whether it fits.
function syncingTakes(takes: number, left: number): string {
  const said = `Syncing it takes ${sizeInWords(takes)} of the ${sizeInWords(left)} you have left.`
  return takes > left
    ? `${said} It is kept on this device only until there is room.`
    : said
}

const NOT_STORED = 'The browser refused to store the pages.'

// Takes the pages of what was chosen, says how much room they take, and keeps
// them as a score once it is said what that is called. One in which several
// pieces are found opens to be cut into them.
export function KeepPages(props: {
  files: File[]
  // Which pages, as typed.
  pages: string
  // Nothing was kept: it was cancelled, or why it was not done.
  onLeft: (why: string | undefined) => void
}) {
  const { files, pages } = props
  const [progress, setProgress] = useState<{ page: number; of: number }>()
  const [taken, setTaken] = useState<Book>()
  const [left, setLeft] = useState<number>()
  const isKept = useRef(false)
  const onLeft = useRef(props.onLeft)
  useEffect(() => {
    onLeft.current = props.onLeft
  })

  useEffect(() => {
    const stopped = new AbortController()
    let book: Book | undefined
    takeBook(files, pages, stopped.signal, (page, of) =>
      setProgress({ page, of }),
    ).then(
      (taken) => {
        // Cancelled as the last page was taken, it is not left either.
        if (stopped.signal.aborted) return dropBook(taken.id)
        book = taken
        return setTaken(taken)
      },
      (error: unknown) => {
        if (stopped.signal.aborted) return
        onLeft.current(
          error instanceof PagesFailed ? error.message : NOT_STORED,
        )
      },
    )
    // Leaving the library, or “Cancel”, leaves nothing of a book not kept.
    return () => {
      stopped.abort()
      if (book && !isKept.current) void dropBook(book.id)
    }
  }, [files, pages])

  // A long book takes longer than a tablet that nobody touches stays on.
  const isTaking = taken === undefined
  useEffect(() => (isTaking ? keepAwake() : undefined), [isTaking])
  useFilesRefused(isTaking ? 'taking' : undefined)

  // What syncing it takes is said beside how much room there is for that. A
  // server that can't be asked now is asked again once the book is kept.
  useEffect(() => {
    if (!taken || !hasPlace()) return
    import('../place/roomLeft.ts')
      .then(({ roomLeft }) => roomLeft())
      .then(setLeft, () => undefined)
  }, [taken])

  async function keep(book: Book, form: FormData) {
    const typed = (field: string) => String(form.get(field) ?? '').trim()
    const name = textThatFits('title', typed('title') || book.name)
    const composer = textThatFits('composer', typed('composer'))
    isKept.current = true
    try {
      const id = await keepBook({ ...book, name }, composer)
      const pieces = linesThatBegin(book.pages).filter(Boolean).length
      location.hash =
        pieces > 1 ? bookAddress(book.id) : `#/score/${encodeURIComponent(id)}`
    } catch {
      isKept.current = false
      props.onLeft(NOT_STORED)
    }
  }

  const cancel = (
    <button type="button" onClick={() => props.onLeft(undefined)}>
      Cancel
    </button>
  )
  if (!taken) {
    return (
      <div className="form">
        <p role="status">
          {progress
            ? `Taking page ${progress.page} of ${progress.of}…`
            : 'Opening it…'}
        </p>
        <progress
          aria-label="How much is taken"
          value={progress && (progress.page - 1) / progress.of}
        />
        {cancel}
      </div>
    )
  }
  return (
    <form className="form" action={(form) => void keep(taken, form)}>
      <p role="status">
        {pagesInWords(taken.pages.length)}, {sizeInWords(sizeOf(taken))}
      </p>
      {left !== undefined && <p>{syncingTakes(takesToSend(taken), left)}</p>}
      <label className="field">
        <span>Title</span>
        <input name="title" defaultValue={taken.name} autoComplete="off" />
      </label>
      <label className="field">
        <span>Composer</span>
        <input name="composer" autoComplete="off" />
      </label>
      <div className="choices">
        <button type="submit" className="primary">
          Keep
        </button>
        {cancel}
      </div>
    </form>
  )
}
