// The recognition jobs: one runs at a time, the others wait in order, and
// each is forgotten with its files some time after it finishes.

import { randomUUID } from 'node:crypto'
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { JobState, JobStatus } from '@gakufu/omr-client'
import type { FileKind } from './fileKind.ts'
import { Progress } from './progress.ts'
import { RecognitionError } from './recognitionError.ts'
import { recognize, type Recognition } from './recognize.ts'

type Job = {
  id: string
  state: JobState
  progress: Progress
  error?: string
  recognition?: Recognition
  cancellation: AbortController
  // Resolves, and never rejects, once the job no longer uses its files.
  ended: Promise<void>
  expiry?: NodeJS.Timeout
}

type Upload = { content: Uint8Array; kind: FileKind; pages?: string }

type JobsSettings = { engine: string; workDir: string; keepMinutes: number }

// The engine took 9 to 27 seconds on one to four clean pages. At ten times
// that for a dense scan, this is still enough for some 25 pages, and one
// engine that hangs holds up the jobs behind it no longer than this.
const LONGEST_RUN_MINUTES = 30

const UUID = '[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}'
const JOB_FOLDER = new RegExp(`^job-${UUID}$`)

export class Jobs {
  readonly #settings: JobsSettings
  readonly #jobs = new Map<string, Job>()
  // Resolves when every job started so far has ended.
  #lastEnded: Promise<void> = Promise.resolve()

  private constructor(settings: JobsSettings) {
    this.#settings = settings
  }

  // Starts with no jobs, so whatever an earlier run left is deleted.
  static async open(settings: JobsSettings): Promise<Jobs> {
    const workDir = resolve(settings.workDir)
    await mkdir(workDir, { recursive: true })
    const jobs = new Jobs({ ...settings, workDir })
    for (const name of await readdir(workDir)) {
      if (JOB_FOLDER.test(name)) await jobs.#deleteFolder(name)
    }
    return jobs
  }

  async start({ content, kind, pages }: Upload): Promise<string> {
    const id = randomUUID()
    const folder = join(this.#settings.workDir, folderName(id))
    // The file gets a name of its own, so the uploaded one is never kept.
    const input = join(folder, `input.${kind}`)
    await mkdir(folder)
    try {
      await writeFile(input, content)
    } catch (error) {
      await this.#deleteFolder(folderName(id))
      throw error
    }
    const job: Job = {
      id,
      state: 'queued',
      progress: new Progress(),
      cancellation: new AbortController(),
      ended: Promise.resolve(),
    }
    this.#jobs.set(id, job)
    job.ended = this.#lastEnded.then(() => this.#run(job, input, pages))
    this.#lastEnded = job.ended
    return id
  }

  status(id: string): JobStatus | undefined {
    const job = this.#jobs.get(id)
    if (!job) return undefined
    const { pagesDone, pages, log } = job.progress
    return { state: job.state, pagesDone, pages, log, error: job.error }
  }

  // Undefined until the job is done.
  recognition(id: string): Recognition | undefined {
    return this.#jobs.get(id)?.recognition
  }

  // Stops the job if it hasn't finished, and deletes its files.
  async delete(id: string): Promise<void> {
    const job = this.#jobs.get(id)
    if (!job) return
    this.#jobs.delete(id)
    clearTimeout(job.expiry)
    job.cancellation.abort()
    // A job still in the queue has no process to wait for, and would only
    // end when its turn came.
    if (job.state !== 'queued') await job.ended
    await this.#deleteFolder(folderName(id))
  }

  async deleteAll(): Promise<void> {
    await Promise.all([...this.#jobs.keys()].map((id) => this.delete(id)))
  }

  async #run(job: Job, input: string, pages?: string): Promise<void> {
    const cancelled = job.cancellation.signal
    if (cancelled.aborted) return
    const timeLimit = new AbortController()
    const timer = setTimeout(() => {
      timeLimit.abort(
        new RecognitionError(
          `The engine was stopped after ${LONGEST_RUN_MINUTES} minutes. ` +
            'Import fewer pages at a time, or a cleaner scan.',
        ),
      )
    }, LONGEST_RUN_MINUTES * 60_000)
    job.state = 'running'
    const startedAt = performance.now()
    try {
      job.recognition = await recognize({
        engine: this.#settings.engine,
        input,
        pages,
        onLine: (line) => job.progress.readLine(line),
        signal: AbortSignal.any([cancelled, timeLimit.signal]),
      })
      job.state = 'done'
    } catch (error) {
      if (cancelled.aborted) return
      job.state = 'failed'
      job.error = failureSentence(error)
      if (!(error instanceof RecognitionError)) console.error(error)
    } finally {
      clearTimeout(timer)
    }
    const seconds = Math.round((performance.now() - startedAt) / 1000)
    console.log(`Job ${job.id} ${job.state} after ${seconds} s`)
    if (cancelled.aborted) return
    job.expiry = setTimeout(() => {
      this.delete(job.id).catch(console.error)
    }, this.#settings.keepMinutes * 60_000)
  }

  async #deleteFolder(name: string): Promise<void> {
    if (!JOB_FOLDER.test(name)) {
      throw new Error(`"${name}" is not a job's folder`)
    }
    await rm(join(this.#settings.workDir, name), {
      recursive: true,
      force: true,
    })
  }
}

function folderName(id: string): string {
  return `job-${id}`
}

function failureSentence(error: unknown): string {
  return error instanceof RecognitionError
    ? error.message
    : 'The import service could not finish. Its own log says why.'
}
