import {
  importMusicXml,
  unevenMeasures,
  type ImportReport,
  type ImportReportItem,
  type Score,
} from '@gakufu/core'
import { layoutOf, measuresIn } from '@gakufu/reader/layout'
import type { ReadPages, ReadProgress } from '@gakufu/reader/page'
import { placeWords } from '@gakufu/reader/words'
import { useEffect, useRef, useState } from 'react'
import { deleteScore, newId, saveScore, saveSource } from './db.ts'
import { ReadFailed, readInPage } from './pageReader.ts'
import { tiedToPages, withUnsureOfPages } from './pages.ts'

function statusOf(progress: ReadProgress): string {
  if (progress.kind === 'fetching') return 'Fetching what reads the music…'
  const { page, of, staves } = progress
  const read =
    staves === 0
      ? ''
      : ` ${staves === 1 ? '1 staff' : `${staves} staves`} read.`
  return `Reading the music: page ${page} of ${of}…${read}`
}

const NOT_MATCHED =
  'The pages beside the score, and the words on them: the score’s measures ' +
  'couldn’t be matched to theirs'
const NO_ROOM =
  'The pages beside the score: the browser had no room to keep them'

function left(what: string): ImportReportItem {
  return { what, outcome: 'dropped', count: 1, firstMeasure: 0 }
}

// Saves a score that was read, with the words its pages hold and with the
// pages beside it, when each of its measures has its place on them. Gives
// what to add to the import report.
async function saveRead(
  score: Score,
  pages: ReadPages['pages'],
): Promise<ImportReportItem[]> {
  if (measuresIn(pages) !== score.measures.length) {
    await saveScore(score)
    return [left(NOT_MATCHED)]
  }
  const layout = layoutOf(pages, new Set(unevenMeasures(score)))
  const worded = placeWords(score, pages, layout)
  try {
    // The pages first: they are what may not fit in the browser's storage.
    await saveSource({
      id: score.id,
      pages: pages.map((page) => page.picture),
      layout,
    })
  } catch {
    await saveScore(worded.score)
    return [...worded.items, left(NO_ROOM)]
  }
  await saveScore(withUnsureOfPages(tiedToPages(worded.score), layout))
  return worded.items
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
      // The score has its file's name where its pages give no title.
      const title = first.name.replace(/\.[^.]+$/, '')
      const more = await saveRead({ ...score, title }, read.pages)
      // Cancelled while it was being saved, it is not to be in the library.
      if (stopped.signal.aborted) return await deleteScore(score.id)
      props.onImported(score.id, { items: [...report.items, ...more] })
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
        and chord names are taken from a PDF that holds them as words, and
        aren’t read from a scan or a photo.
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
