// What the tests of playing in share, from a MIDI instrument or a
// microphone.

import { type Score } from '@gakufu/core'
import type { Page } from 'playwright'
import { libraryListed } from './app.ts'
import {
  EMPTY_MEASURE,
  firstVoice,
  openPanel,
  openPlayIn,
} from './editorPage.ts'

export function openTranspose(page: Page): Promise<void> {
  return openPanel(page, 'Transpose')
}

// The time on the page's audio clock, which a take is played and heard by.
export function audioTime(page: Page): Promise<number> {
  return page.evaluate(() => window.standIn.audio?.currentTime ?? 0)
}

// Waits until the page's audio clock has reached a time.
export async function audioReaches(page: Page, time: number): Promise<void> {
  await page.waitForFunction(
    (reached) => (window.standIn.audio?.currentTime ?? 0) >= reached,
    time,
  )
}

// The MIDI messages for a key going down and coming up, and the keys
// the tests play.
export const KEYS = { on: 0x90, off: 0x80, g5: 79, a5: 81, b5: 83, c6: 84 }

// The steps that a take goes through after it was played.
export function step(page: Page, name: string) {
  return page
    .getByRole('navigation', { name: 'Steps' })
    .getByRole('button', { name })
}

export function press(page: Page, name: string): Promise<void> {
  return page.getByRole('button', { name, exact: true }).click()
}

// Goes on with a take whose notes are right as they are, up to its score.
export async function goToScore(page: Page): Promise<void> {
  await step(page, 'Score').click()
  await page.getByRole('button', { name: 'Put in score' }).waitFor()
}

export async function putInScore(page: Page): Promise<void> {
  await goToScore(page)
  await press(page, 'Put in score')
  await page.locator('.tools-screen').waitFor({ state: 'detached' })
}

export function namesAndLengths(score: Score, measure: number) {
  return firstVoice(score, measure)?.map((event) => [
    event.notes.map((note) => `${note.step}${note.octave}`).join('+'),
    event.duration.base,
  ])
}

// Plays C3 and C5 together on the first beat of a take at 240, up to its score.
export async function playTwoHands(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.standIn.clicks = []
  })
  await page.getByLabel('Tempo, in beats a minute').fill('240')
  await press(page, 'Start')
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  await page.evaluate(({ on, off }) => {
    const { clicks, send } = window.standIn
    const downbeat = (clicks[0]?.time ?? 0) + 1
    for (const key of [48, 72]) {
      send([on, key, 90], downbeat)
      send([off, key, 0], downbeat + 0.24)
    }
  }, KEYS)
  await press(page, 'Stop')
  await goToScore(page)
}

export function isPressed(page: Page, name: string): Promise<string | null> {
  return page.getByRole('button', { name }).getAttribute('aria-pressed')
}

// Stands a tone in for the microphone: an A, with the harmonics a real
// instrument has, sounding from the moment the microphone is opened.
export function tonePlayingA5(): void {
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: async () => {
      const room = new AudioContext()
      await room.resume()
      const tone = new OscillatorNode(room, {
        type: 'sawtooth',
        frequency: 880,
      })
      const quiet = new GainNode(room, { gain: 0.2 })
      const heard = new MediaStreamAudioDestinationNode(room)
      tone.connect(quiet).connect(heard)
      tone.start()
      return heard.stream
    },
  })
}

// Leaves the first asking for the microphone open until the page hears that
// the user refuses it, and every later one open for good.
export function microphoneAskedTwice(): void {
  let isFirst = true
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: () =>
      new Promise((_, reject) => {
        if (!isFirst) {
          document.body.dataset.microphone = 'asked for twice'
          return
        }
        isFirst = false
        window.addEventListener('user-refuses', () =>
          reject(new DOMException('Refused', 'NotAllowedError')),
        )
      }),
  })
}

// The ways out of a take, each leaving the page where a take that went on
// would be seen.
export const WAYS_OUT: [string, (page: Page) => Promise<void>][] = [
  ['Stop', (page) => page.getByRole('button', { name: 'Stop' }).click()],
  ['Escape', (page) => page.keyboard.press('Escape')],
  ['Close', (page) => page.getByRole('button', { name: 'Close' }).click()],
  [
    'leaving the score',
    async (page) => {
      await page.getByRole('link', { name: 'Back to the library' }).click()
      await libraryListed(page)
    },
  ],
]

// Starts a take at 120 on a piano, with the click silent after the count, and
// plays two measures into the microphone:
// C4 and E4 together, G4, A4, then D4 and F4 together, and B3. Gives the
// time of their first beat on the page's audio clock; they last 4 seconds.
export async function recordTwoMeasures(page: Page): Promise<number> {
  await page.evaluate(() => window.standIn.allow())
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  await page.getByLabel('Tempo, in beats a minute').fill('120')
  await page.getByText('Only to count in').click()
  await page.getByRole('button', { name: 'Start' }).click()
  // Four clicks measure the delay, and the fifth starts the count.
  await page.waitForFunction(() => window.standIn.clicks.length >= 5)
  const downbeat = await page.evaluate(() => {
    const { clicks, strike } = window.standIn
    const first = (clicks[4]?.time ?? 0) + 2
    const notes = [
      [261.63, 0, 1],
      [329.63, 0, 1],
      [392, 1, 1.5],
      [440, 1.5, 2],
      [293.66, 2, 3],
      [349.23, 2, 3],
      [246.94, 3, 4],
    ] as const
    for (const [hertz, from, to] of notes) {
      strike(hertz, first + from, first + to - 0.04)
    }
    return first
  })
  await page.getByRole('dialog').getByText('Playing in. Stop').waitFor()
  return downbeat
}

// Puts it in the score on both staves.
export async function putOnBothStaves(page: Page): Promise<void> {
  await goToScore(page)
  await press(page, 'Both, split at middle C')
  await putInScore(page)
}

// The two measures it plays, as they are written.
export const TWO_MEASURES = [
  [
    [
      ['C4+E4', 'half'],
      ['G4', 'quarter'],
      ['A4', 'quarter'],
    ],
    [
      ['D4+F4', 'half'],
      ['', 'half'],
    ],
  ],
  [
    EMPTY_MEASURE,
    [
      ['', 'half'],
      ['B3', 'half'],
    ],
  ],
]

// The ways to leave a take, each before anything of it is in the score.
export const WAYS_TO_LEAVE: [string, (page: Page) => Promise<void>][] = [
  [
    'leaving the score while a take is recorded',
    async (page) => {
      await page.getByRole('link', { name: 'Back to the library' }).click()
      await libraryListed(page)
    },
  ],
  [
    'opening the tools while a take is recorded',
    (page) =>
      page.evaluate(() => {
        location.hash = '#/tools/tuner'
      }),
  ],
  [
    'going back while a take is listened to',
    async (page) => {
      await page.evaluate(() => {
        window.standIn.holdsTranscribing = true
      })
      const [worker] = await Promise.all([
        page.waitForEvent('worker'),
        press(page, 'Stop'),
      ])
      await page.getByRole('progressbar', { name: 'Listening' }).waitFor()
      await Promise.all([
        worker.waitForEvent('close'),
        page.getByRole('link', { name: 'Back', exact: true }).click(),
      ])
      await page
        .locator('.status')
        .getByText('Not put in the score. The take is kept in “Record”.')
        .waitFor()
      await page.evaluate(() => {
        window.standIn.holdsTranscribing = false
      })
    },
  ],
  [
    'going back from its notes',
    async (page) => {
      await press(page, 'Stop')
      await page.locator('.timeline').waitFor()
      await page.getByRole('link', { name: 'Back', exact: true }).click()
      await page.locator('.tools-screen').waitFor({ state: 'detached' })
    },
  ],
]
