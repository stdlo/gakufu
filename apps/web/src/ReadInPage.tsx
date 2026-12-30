import type { ImportReport } from '@gakufu/core'
import { useEffect, useRef, useState } from 'react'
import type { ImportProgress } from './importPages.ts'
import { loadImportPages } from './lazy.ts'
import { openBook, type Book } from './openBook.ts'

type Progress = ImportProgress | { kind: 'opening' }

function statusOf(progress: Progress): string {
  if (progress.kind === 'opening') return 'Opening it…'
  if (progress.kind === 'fetching') return 'Fetching the reader…'
  const page = `page ${progress.page} of ${progress.of}…`
  if (progress.kind === 'drawing') return `Looking at ${page}`
  if (progress.kind === 'finding') return `Finding the staves: ${page}`
  const { staves } = progress
  const read =
    staves === 0
      ? ''
      : ` ${staves === 1 ? '1 staff' : `${staves} staves`} read.`
  return `Reading ${page}${read}`
}

// Reads the music of a PDF, or of photos of its pages, in the page itself,
// and saves it as a score. Pages that several pieces are found on open to be
// cut into them first.
export function ReadInPage(props: {
  onImported: (id: string, report: ImportReport) => void
  // The pages are to be kept as they are, and nothing on them read.
  onKeepPages: (files: File[], pages: string) => void
}) {
  const [progress, setProgress] = useState<Progress>()
  const [problem, setProblem] = useState<string>()
  // The pages that are being read as one piece, which can still be cut.
  const [whole, setWhole] = useState<Book>()
  const reading = useRef<AbortController>(undefined)

  // Leaving the library stops a reading under way: its score would
  // otherwise open over whatever she has gone on to.
  useEffect(() => cancel, [])

  async function read(files: File[], typed: string) {
    const stopped = new AbortController()
    const { signal } = stopped
    reading.current = stopped
    setProblem(undefined)
    setProgress({ kind: 'opening' })
    try {
      const importPages = await loadImportPages()
      signal.throwIfAborted()
      const imported = await importPages(files, typed, signal, {
        onProgress: setProgress,
        onWhole: setWhole,
      })
      if (signal.aborted) return
      if (imported.kind === 'refused') setProblem(imported.why)
      else if (imported.kind === 'book') openBook(imported.book)
      else props.onImported(imported.id, imported.report)
    } catch (error) {
      if (signal.aborted) return
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      if (reading.current === stopped) cancel()
    }
  }

  function cancel() {
    reading.current?.abort()
    reading.current = undefined
    setProgress(undefined)
    setWhole(undefined)
  }

  const running = progress !== undefined
  return (
    <form
      className="form"
      // Not the form's action, which would empty the form: after a problem,
      // “Read” is pressed again with the same files.
      onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const files = form
          .getAll('files')
          .filter((file): file is File => file instanceof File && file.size > 0)
        const pages = String(form.get('pages') ?? '')
        const { submitter } = event.nativeEvent
        if (submitter?.matches('[value=keep]')) props.onKeepPages(files, pages)
        else void read(files, pages)
      }}
    >
      <p>Read in this browser. Nothing is sent.</p>
      <label className="field">
        <span>PDF or photos</span>
        <input
          name="files"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg"
          multiple
          required
          disabled={running}
        />
      </label>
      <label className="field">
        <span>Pages (all if empty)</span>
        <input name="pages" placeholder="2 4-6" disabled={running} />
      </label>
      <p>“Read” downloads 200 MB, once. About a minute a page.</p>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {progress && <p role="status">{statusOf(progress)}</p>}
      {progress?.kind === 'fetching' && (
        <progress aria-label="How much is fetched" value={progress.share} />
      )}
      {/* Two buttons, told apart by key: one button that changed from
          “Cancel” to “Read” while it was being clicked would go on to send
          the form, and so begin the reading it had just cancelled. */}
      {running ? (
        <button key="cancel" type="button" onClick={cancel}>
          Cancel
        </button>
      ) : (
        <div key="read" className="choices">
          <button type="submit" className="primary">
            Read
          </button>
          <button type="submit" value="keep">
            Keep as pages
          </button>
        </div>
      )}
      {whole && (
        <button type="button" onClick={() => openBook(whole)}>
          Cut into pieces
        </button>
      )}
    </form>
  )
}
