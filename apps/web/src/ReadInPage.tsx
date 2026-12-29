import {
  importMusicXml,
  unevenMeasures,
  type ImportReport,
  type Score,
} from '@gakufu/core'
import { layoutOf, measuresIn } from '@gakufu/reader/layout'
import type { ReadPages, ReadProgress } from '@gakufu/reader/page'
import { useEffect, useRef, useState } from 'react'
import { newId, saveScore, saveSource } from './db.ts'
import { ReadFailed, readInPage } from './pageReader.ts'
import { tiedToPages } from './source.ts'

function statusOf(progress: ReadProgress): string {
  if (progress.kind === 'fetching') return 'Fetching what reads the music…'
  const { page, of, staves } = progress
  const read =
    staves === 0
      ? ''
      : ` ${staves === 1 ? '1 staff' : `${staves} staves`} read.`
  return `Reading the music: page ${page} of ${of}…${read}`
}

// Saves a score that was read, with the pages it was read from beside it
// when each of its measures has its place on them. Gives why the pages
// aren't beside it, when they aren't.
async function saveRead(
  score: Score,
  pages: ReadPages['pages'],
): Promise<string | undefined> {
  if (measuresIn(pages) !== score.measures.length) {
    await saveScore(score)
    return 'The pages beside the score: its measures couldn’t be matched to theirs'
  }
  try {
    // The pages first: they are what may not fit in the browser's storage.
    await saveSource({
      id: score.id,
      pages: pages.map((page) => page.picture),
      layout: layoutOf(pages, new Set(unevenMeasures(score))),
    })
  } catch {
    await saveScore(score)
    return 'The pages beside the score: the browser had no room to keep them'
  }
  await saveScore(tiedToPages(score))
  return undefined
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
      const read = await readInPage(files, pages, stopped.signal, setProgress)
      const { score, report } = importMusicXml(read.musicXml, newId())
      // homr reads no title, so the score has its file's name.
      const title = first.name.replace(/\.[^.]+$/, '')
      const withoutPages = await saveRead({ ...score, title }, read.pages)
      const items: ImportReport['items'] = withoutPages
        ? [
            ...report.items,
            {
              what: withoutPages,
              outcome: 'dropped',
              count: 1,
              firstMeasure: 0,
            },
          ]
        : report.items
      if (!stopped.signal.aborted) props.onImported(score.id, { items })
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
