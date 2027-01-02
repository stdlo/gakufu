import type { ImportReport } from '@gakufu/core'
import { useEffect, useRef, useState } from 'react'
import { bookAddress } from './book/address.ts'
import { READING_TAKES } from './book/inWords.ts'
import { useFilesRefused } from './filesRefused.ts'
import type { HearsOfImport, Imported, ImportProgress } from './importPages.ts'
import { loadImportPages } from './lazy.ts'

type Progress = ImportProgress | { kind: 'opening' }

function statusOf(progress: Progress): string {
  if (progress.kind === 'opening') return 'Opening it…'
  if (progress.kind === 'fetching') return 'Fetching the reader…'
  const page = `page ${progress.page} of ${progress.of}…`
  if (progress.kind === 'drawing') return `Looking at ${page}`
  if (progress.kind === 'taking') return `Taking ${page}`
  if (progress.kind === 'finding') return `Finding the staves: ${page}`
  const { staves } = progress
  const read =
    staves === 0
      ? ''
      : ` ${staves === 1 ? '1 staff' : `${staves} staves`} read.`
  return `Reading ${page}${read}`
}

// The files that were chosen, and which of their pages, as typed.
type Chosen = { files: File[]; typed: string }

type Importing = Awaited<ReturnType<typeof loadImportPages>>

// What was chosen, by its name, or by how many there are of it.
function namedAs(files: File[]): string {
  const [first] = files
  return files.length === 1 && first ? first.name : `${files.length} files`
}

// Asks the one thing there is to ask of a PDF, or of photos of its pages, that
// was chosen: whether its notes are read, in the page itself, into a score, or
// its pages kept as they are. Pages that several pieces are found on open to be
// cut into them first.
export function ReadInPage(props: {
  files: File[]
  onImported: (id: string, report: ImportReport) => void
  // The pages are to be kept as they are, and nothing on them read.
  onKeepPages: (pages: string) => void
}) {
  const { files } = props
  const [progress, setProgress] = useState<Progress>()
  const [problem, setProblem] = useState<string>()
  // The files whose pages are being read as one piece, which can still be cut.
  const [whole, setWhole] = useState<Chosen>()
  const reading = useRef<AbortController>(undefined)

  // Leaving the library stops a reading under way: its score would
  // otherwise open over whatever she has gone on to.
  useEffect(() => cancel, [])

  async function run(
    take: (
      importing: Importing,
      signal: AbortSignal,
      onProgress: HearsOfImport['onProgress'],
    ) => Promise<Imported>,
  ) {
    cancel()
    const stopped = new AbortController()
    const { signal } = stopped
    reading.current = stopped
    setProblem(undefined)
    setProgress({ kind: 'opening' })
    try {
      const importing = await loadImportPages()
      signal.throwIfAborted()
      const imported = await take(importing, signal, setProgress)
      if (signal.aborted) return
      if (imported.kind === 'refused') setProblem(imported.why)
      else if (imported.kind === 'book')
        location.hash = bookAddress(imported.id)
      else props.onImported(imported.id, imported.report)
    } catch (error) {
      if (signal.aborted) return
      setProblem(error instanceof Error ? error.message : String(error))
    } finally {
      if (reading.current === stopped) cancel()
    }
  }

  function read(chosen: Chosen) {
    return run(({ importPages }, signal, onProgress) =>
      importPages(chosen.files, chosen.typed, signal, {
        onProgress,
        onWhole: () => setWhole(chosen),
      }),
    )
  }

  function cut({ files, typed }: Chosen) {
    return run(({ importToCut }, signal, onProgress) =>
      importToCut(files, typed, signal, { onProgress }),
    )
  }

  function cancel() {
    reading.current?.abort()
    reading.current = undefined
    setProgress(undefined)
    setWhole(undefined)
  }

  const running = progress !== undefined
  useFilesRefused(running ? 'reading' : undefined)
  return (
    <form
      className="form"
      // Not the form's action, which would empty the form: after a problem,
      // “Read the notes” is pressed again with the same pages.
      onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const pages = String(form.get('pages') ?? '')
        const { submitter } = event.nativeEvent
        if (submitter?.matches('[value=keep]')) props.onKeepPages(pages)
        else void read({ files, typed: pages })
      }}
    >
      <p className="detail typed">{namedAs(files)}</p>
      <label className="field">
        <span>Pages (all if empty)</span>
        <input name="pages" placeholder="2 4-6" disabled={running} />
      </label>
      <p>{READING_TAKES}</p>
      <p>Read in this browser. Nothing is sent.</p>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {progress && <p role="status">{statusOf(progress)}</p>}
      {progress?.kind === 'fetching' && (
        <progress aria-label="How much is fetched" value={progress.share} />
      )}
      {/* Two buttons, told apart by key: one button that changed from “Cancel”
          to “Read the notes” while it was being clicked would go on to send
          the form, and so begin the reading it had just cancelled. */}
      {running ? (
        <button
          key="cancel"
          type="button"
          // The second click of a double click on “Read the notes” falls on it.
          onClick={(event) => {
            if (event.detail <= 1) cancel()
          }}
        >
          Cancel
        </button>
      ) : (
        <div key="read" className="choices">
          <button type="submit" className="primary">
            Read the notes
          </button>
          <button type="submit" value="keep">
            Keep the pages
          </button>
        </div>
      )}
      {whole && (
        <button type="button" onClick={() => void cut(whole)}>
          Cut into pieces
        </button>
      )}
    </form>
  )
}
