// What the import service answers, shared by the service and the client so
// the two can't drift apart.

export type Health = { engine: string; version: string }

export type JobState = 'queued' | 'running' | 'done' | 'failed'

export type JobStatus = {
  state: JobState
  pagesDone: number
  // How many pages the job covers, once the engine has opened the file.
  pages?: number
  // The last lines of the engine's output.
  log: string[]
  // When the job failed: one plain sentence for the user.
  error?: string
}

// A measure's place on a page image, in that image's pixels from its top
// left corner.
export type MeasureBox = {
  // The index of the measure in the recognized score, 0 for its first.
  measure: number
  left: number
  top: number
  right: number
  bottom: number
  // How sure the engine was of what it read in the measure, from 0 to 1.
  confidence?: number
}

// At or below this confidence, the engine was unsure enough of a measure
// for the app to show it. On the scores the service was tried with, nearly
// every measure at 0.6 or below was wrong, and about a quarter of those
// above it.
export const UNSURE = 0.6

export type PageLayout = {
  width: number
  height: number
  measures: MeasureBox[]
}

export type Layout = { pages: PageLayout[] }
