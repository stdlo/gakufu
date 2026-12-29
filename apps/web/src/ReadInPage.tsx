import { importMusicXml, type ImportReport } from '@gakufu/core'
import type { ReadProgress } from '@gakufu/reader/page'
import { useEffect, useRef, useState } from 'react'
import { newId, saveScore } from './db.ts'
import { ReadFailed, readInPage } from './pageReader.ts'

function statusOf(progress: ReadProgress): string {
  if (progress.kind === 'fetching') return 'Fetching what reads the music…'
  const { page, of, staves } = progress
  const read =
    staves === 0
      ? ''
      : ` ${staves === 1 ? '1 staff' : `${staves} staves`} read.`
  return `Reading the music: page ${page} of ${of}…${read}`
}

// Reads the music of a PDF, or of photos of its pages, in the page itself,
// and saves it as a score.
export function ReadInPage(props: {
  onImported: (id: string, report: ImportReport) => void
}) {
  const [progress, setProgress] = useState<ReadProgress>()
  const [problem, setProblem] = useState<string>()
  const reading = useRef<AbortController>(undefined)

  // Leaving the library stops a reading under way: its score would
  // otherwise open over whatever she has gone on to.
  useEffect(() => cancel, [])

  async function read(files: File[], pages: string) {
    const [first] = files
    if (!first) return
    const stopped = new AbortController()
    reading.current = stopped
    setProblem(undefined)
    try {
      const { musicXml } = await readInPage(
        files,
        pages,
        stopped.signal,
        setProgress,
      )
      const { score, report } = importMusicXml(musicXml, newId())
      // homr reads no title, so the score has its file's name.
      await saveScore({ ...score, title: first.name.replace(/\.[^.]+$/, '') })
      if (!stopped.signal.aborted) props.onImported(score.id, report)
    } catch (error) {
      if (stopped.signal.aborted) return
      setProblem(
        error instanceof ReadFailed
          ? error.message
          : `What was read couldn’t be made a score. ${String(error)}`,
      )
    } finally {
      if (reading.current === stopped) {
        reading.current = undefined
        setProgress(undefined)
      }
    }
  }

  function cancel() {
    reading.current?.abort()
    reading.current = undefined
    setProgress(undefined)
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
        void read(files, String(form.get('pages') ?? ''))
      }}
    >
      <p>
        The music of a PDF, or of photos of its pages, is read here in the
        browser. Nothing is sent anywhere.
      </p>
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
      <p>
        The first time, about 200 MB is fetched for this, and kept for use with
        no network. A page takes about a minute and about 2 GB of memory. Lyrics
        and chord names aren’t read.
      </p>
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
        <button key="read" type="submit" className="primary">
          Read
        </button>
      )}
    </form>
  )
}
