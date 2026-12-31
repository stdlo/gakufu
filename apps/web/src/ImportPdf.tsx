import type { ImportReport } from '@gakufu/core'
import type { JobStatus, Layout, OmrClient } from '@gakufu/omr-client'
import { useEffect, useRef, useState } from 'react'
import convertPs1 from '../../../tools/pdf-to-score/convert.ps1?url&no-inline'
import convertSh from '../../../tools/pdf-to-score/convert.sh?url&no-inline'
import { newId, saveScore, saveSource } from './db.ts'
import {
  importClient,
  importService,
  setImportService,
  type ImportService,
} from './importService.ts'
import { loadPages, loadReaders } from './lazy.ts'
import { tiedToPages, withUnsureOfPages } from '@gakufu/reader/pages'
import { ReadInPage } from './ReadInPage.tsx'

type Pages = Awaited<ReturnType<typeof loadPages>>

const POLL_MS = 1000
const POLL_RETRIES = 5

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function progress(status: JobStatus | undefined): string {
  if (!status || status.state === 'queued') return 'Waiting for the service…'
  const of = status.pages ? ` of ${status.pages}` : ''
  return `Reading page ${status.pagesDone + 1}${of}…`
}

// The ways to turn a PDF into a score: read in the page itself, or its pages
// kept as they are, which need nothing else; read with a script that runs on
// one's own computer; and with the import service, for someone who runs one.
export function ImportPdf(props: {
  onImported: (id: string, report: ImportReport) => void
  onChooseFiles: () => void
}) {
  // What was chosen to be kept as pages, and what keeps it, while that is
  // under way.
  const [chosen, setChosen] = useState<{
    files: File[]
    pages: string
    KeepPages: Pages['KeepPages']
  }>()
  const [problem, setProblem] = useState<string>()

  async function keepPages(files: File[], pages: string) {
    setProblem(undefined)
    try {
      const { KeepPages } = await loadPages()
      setChosen({ files, pages, KeepPages })
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  // The form stays, out of sight, so that the files are still chosen if they
  // are not kept.
  return (
    <>
      {chosen && (
        <chosen.KeepPages
          files={chosen.files}
          pages={chosen.pages}
          onLeft={(why) => {
            setProblem(why)
            setChosen(undefined)
          }}
        />
      )}
      <div className="import-pdf how-to" hidden={chosen !== undefined}>
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <ReadInPage
          onImported={props.onImported}
          onKeepPages={(files, pages) => void keepPages(files, pages)}
        />
        <details>
          <summary>A script, for lyrics too</summary>
          <ScriptImport onChooseFiles={props.onChooseFiles} />
          <details>
            <summary>Or an import service</summary>
            <ServiceImport onImported={props.onImported} />
          </details>
        </details>
      </div>
    </>
  )
}

function ScriptImport(props: { onChooseFiles: () => void }) {
  return (
    <>
      <p>It runs on your computer. The PDF isn’t sent anywhere.</p>
      <ol>
        <li>
          Download the script:{' '}
          <a href={convertPs1} download="convert.ps1">
            for Windows
          </a>{' '}
          or{' '}
          <a href={convertSh} download="convert.sh">
            for Mac, Linux, or WSL
          </a>
          .
        </li>
        <li>
          Run it on song.pdf, with both in Downloads:
          <dl>
            <dt>Windows, in PowerShell</dt>
            <dd>
              <code>cd ~\Downloads</code>
              <code>
                powershell -ExecutionPolicy Bypass -File convert.ps1 song.pdf
              </code>
            </dd>
            <dt>Mac, Linux, or WSL, in a terminal</dt>
            <dd>
              <code>cd ~/Downloads</code>
              <code>sh convert.sh song.pdf</code>
            </dd>
          </dl>
          <p className="detail">The first run downloads 100 to 165 MB.</p>
        </li>
        <li>
          It leaves song.mxl and song.omr.{' '}
          <button type="button" onClick={props.onChooseFiles}>
            Open both files
          </button>{' '}
          at once, or drop them here.
        </li>
      </ol>
    </>
  )
}

// Sends a PDF or a picture of sheet music to the import service, waits
// for it to be read, and saves the score with the pages it came from.
function ServiceImport(props: {
  onImported: (id: string, report: ImportReport) => void
}) {
  const [service, setService] = useState(importService)
  const [status, setStatus] = useState<JobStatus>()
  const [running, setRunning] = useState(false)
  const [problem, setProblem] = useState<string>()
  const cancelled = useRef(false)
  const job = useRef<{ id: string; service: ImportService }>(undefined)

  // Leaving the library stops an import in progress: its result would
  // otherwise open over whatever she has gone on to.
  useEffect(() => stop, [])

  // Asks how the job is doing. The service may be slow to answer while
  // the engine runs, so a few failed asks in a row are let pass.
  async function poll(client: OmrClient, id: string): Promise<JobStatus> {
    let failures = 0
    for (;;) {
      try {
        return await client.status(id)
      } catch (error) {
        failures += 1
        if (failures > POLL_RETRIES) throw error
        await wait(POLL_MS)
      }
    }
  }

  // The pages the score was read from, for showing beside it, with where
  // each measure is on them. The score is whole without them, so failing to
  // fetch them only loses the view and what the engine was unsure of.
  async function keepPages(
    client: OmrClient,
    id: string,
    scoreId: string,
  ): Promise<Layout | undefined> {
    try {
      const layout = await client.layout(id)
      const pages = await Promise.all(
        layout.pages.map((_, page) => client.pageImage(id, page)),
      )
      await saveSource({ id: scoreId, pages, layout })
      return layout
    } catch {
      setProblem('Read, but its pages didn’t load: it opens without them.')
      return undefined
    }
  }

  async function run(file: File, pages: string) {
    if (!service) return
    const client = importClient(service)
    cancelled.current = false
    setProblem(undefined)
    setStatus(undefined)
    setRunning(true)
    try {
      // Before the job, which takes long: its result is not left on the
      // service for want of what reads it.
      const { importMusicXml, readMxl } = await loadReaders()
      const id = await client.start(file, pages.trim() || undefined)
      job.current = { id, service }
      // A cancel that came while the file was still going up.
      if (cancelled.current) return stop()
      let latest = await poll(client, id)
      while (latest.state === 'queued' || latest.state === 'running') {
        setStatus(latest)
        await wait(POLL_MS)
        if (cancelled.current) return
        latest = await poll(client, id)
      }
      if (latest.state === 'failed') {
        throw new Error(latest.error ?? 'The music could not be read.')
      }
      const xml = readMxl(await client.result(id))
      const { score, report } = importMusicXml(xml, newId())
      const fallback = file.name.replace(/\.[^.]+$/, '')
      const tied = tiedToPages({
        ...score,
        title: score.title.trim() || fallback,
      })
      const layout = await keepPages(client, id, tied.id)
      const recognized = layout ? withUnsureOfPages(tied, layout) : tied
      await saveScore(recognized)
      if (cancelled.current) return
      stop()
      props.onImported(recognized.id, report)
    } catch (error) {
      stop()
      if (!cancelled.current) {
        setProblem(error instanceof Error ? error.message : String(error))
      }
    } finally {
      setRunning(false)
    }
  }

  // Ends the job on the service, which then holds the upload no longer.
  // The job is already over, or never began, when this fails.
  function stop() {
    const running = job.current
    job.current = undefined
    if (running) {
      importClient(running.service)
        .cancel(running.id)
        .catch(() => undefined)
    }
  }

  function cancel() {
    cancelled.current = true
    stop()
    setRunning(false)
  }

  if (!service) {
    return (
      <form
        className="form"
        action={(form) => {
          const entered = {
            endpoint: String(form.get('endpoint')).trim().replace(/\/$/, ''),
            token: String(form.get('token')).trim(),
          }
          setImportService(entered)
          setService(importService())
        }}
      >
        <p>For your own import service.</p>
        <label className="field">
          <span>Address</span>
          <input
            name="endpoint"
            type="url"
            required
            defaultValue={location.origin}
          />
        </label>
        <label className="field">
          <span>Token</span>
          <input name="token" type="password" required />
        </label>
        <button type="submit">Save</button>
      </form>
    )
  }

  return (
    <form
      className="form"
      action={(form) => {
        const file = form.get('file')
        if (file instanceof File && file.size > 0) {
          void run(file, String(form.get('pages') ?? ''))
        }
      }}
    >
      <label className="field">
        <span>PDF or picture</span>
        <input
          name="file"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.tif,.tiff"
          required
          disabled={running}
        />
      </label>
      <label className="field">
        <span>Pages (all if empty)</span>
        <input name="pages" placeholder="2 4-6" disabled={running} />
      </label>
      {running ? (
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      ) : (
        <button type="submit">Read it</button>
      )}
      <button type="button" onClick={() => setService(undefined)}>
        Change the service
      </button>
      {running && <p role="status">{progress(status)}</p>}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </form>
  )
}
