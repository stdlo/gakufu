// What the tests of the editor share: opening the app and a score in it,
// and reading the page and what it saved.

import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { type Score } from '@gakufu/core'
import { scoreToLink } from '@gakufu/core/link'
import type { Page } from 'playwright'
import { address, libraryListed, newContext } from './app.ts'
import { savedScore } from './savedScore.ts'

// A fresh browser profile, so each test starts with an empty library.
// `standIn` runs in the page before the app does, to put something in
// the place of a device the test browser doesn't have. What stands in for
// a part of `navigator` is put on its class: WebKit forgets within seconds
// what a script puts on the object itself.
export async function openApp(
  standIn?: () => void,
): Promise<{ page: Page; errors: string[] }> {
  const context = await newContext()
  const page = await context.newPage()
  if (standIn) await page.addInitScript(standIn)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(address)
  await libraryListed(page)
  return { page, errors }
}

// Drops a file with these words in it on the page.
export function dropFile(
  page: Page,
  name: string,
  words: string,
): Promise<void> {
  return page.evaluate(
    ([name, words]) => {
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(new File([words], name))
      document.body.dispatchEvent(
        new DragEvent('drop', {
          bubbles: true,
          cancelable: true,
          dataTransfer,
        }),
      )
    },
    [name, words] as const,
  )
}

export async function newRecorderScore(
  page: Page,
  title: string,
  measures = 2,
): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Instrument').selectOption('recorder')
  await page.getByLabel('Measures').fill(String(measures))
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.locator('.systems svg').first().waitFor()
}

export function firstVoice(score: Score, measure: number) {
  return score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events
}

// Lets the page finish what a press or an event set going in it: every
// promise that follows, and the task after them, by which a notice that
// was coming is on the page.
export function settled(page: Page): Promise<void> {
  return page.evaluate(
    () => new Promise<void>((resolve) => setTimeout(resolve)),
  )
}

// Moves the page's clock on, and stops it there: only the test moves it
// from then on, until it is resumed.
export async function stopClockIn(
  page: Page,
  milliseconds: number,
): Promise<void> {
  const now = await page.evaluate(() => Date.now())
  await page.clock.pauseAt(now + milliseconds)
}

// Opens one of the sample scores an empty library starts with.
export async function openSample(page: Page, title: string): Promise<void> {
  await page.getByRole('link', { name: new RegExp(title) }).click()
  await page.locator('.systems svg').first().waitFor()
}

// What is open over the page: each popover's name, whether it stands right
// under its button.
export function popoversOpen(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('.popover:popover-open')].map((popover) => {
      const under = popover.getAttribute('data-under') ?? popover.id
      const opener = document.querySelector(
        `[popovertarget="${under}"], button#${under}`,
      )
      if (!opener) throw new Error(`Nothing opens ${popover.id}`)
      const box = popover.getBoundingClientRect()
      const button = opener.getBoundingClientRect()
      const gap = box.top - button.bottom
      return {
        name: popover.getAttribute('aria-label'),
        isUnder:
          gap >= 0 &&
          gap < 10 &&
          box.left < button.right &&
          button.left < box.right,
      }
    }),
  )
}

// Presses a button that opens a popover, until the button says it has.
export async function openFrom(page: Page, name: string): Promise<void> {
  const opener = page.getByRole('button', { name, exact: true })
  await opener.click()
  await page
    .getByRole('button', { name, exact: true, expanded: true })
    .waitFor()
}

// Opens a panel that stays open while the score is worked on, from the menu
// that has it.
export async function openPanel(
  page: Page,
  name: 'Transpose' | 'Play in',
): Promise<void> {
  if (name === 'Play in') await chooseIn(page, 'Note', name)
  else {
    await openFrom(page, 'Options')
    await page
      .getByRole('dialog', { name: 'Options' })
      .getByRole('button', { name, exact: true })
      .click()
  }
}

// Opens a menu of pictures from the editing bar and presses one picture after
// another in it: a thing, or a question and then its answer.
export async function chooseIn(
  page: Page,
  menu: string,
  ...names: string[]
): Promise<void> {
  await openFrom(page, menu)
  for (const name of names) {
    await page
      .getByRole('dialog', { name: menu })
      .getByRole('option', { name, exact: true })
      .click()
  }
}

// Presses what the Note menu lists by name under its pictures.
export async function pressInNote(page: Page, name: string): Promise<void> {
  await openFrom(page, 'Note')
  await page
    .getByRole('dialog', { name: 'Note' })
    .getByRole('button', { name, exact: true })
    .click()
}

// Opens the app's part of Options from an open score.
export async function openOptions(page: Page): Promise<void> {
  await openFrom(page, 'Options')
  await page.getByRole('tab', { name: 'Gakufu' }).click()
}

// Unfolds what the app's part of Options has folded for whoever has keys, as it
// keeps it once it is.
export async function unfoldKeys(page: Page): Promise<void> {
  const folded = page.locator('#options .for-keys:not([open]) > summary')
  if (await folded.isVisible()) await folded.click()
}

// Shows the piano's window, or puts it away.
export async function switchPiano(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Piano', exact: true }).click()
}

// Chooses something in the menu under the dots of the fingering window.
export async function chooseInWindow(page: Page, name: string): Promise<void> {
  const shown = page.getByRole('complementary', { name: 'Fingering' })
  await shown.getByRole('button', { name: 'Settings' }).click()
  await shown
    .getByRole('menu')
    .locator('[role^=menuitem]', { hasText: name })
    .click()
}

// Has the fingering shown on these instruments besides the score's own, and on
// no other.
export async function showAlso(
  page: Page,
  ...instruments: ('guitar' | 'piano' | 'recorder')[]
): Promise<void> {
  const shown = page.getByRole('complementary', { name: 'Fingering' })
  await shown.getByRole('button', { name: 'Settings' }).click()
  for (const item of await shown
    .getByRole('menuitemcheckbox', { name: /^On/ })
    .all()) {
    const name = await item.textContent()
    const isWanted = instruments.some((one) => name === `On ${one} too`)
    const isOn = (await item.getAttribute('aria-checked')) === 'true'
    if (isWanted !== isOn) await item.click()
  }
  await page.keyboard.press('Escape')
}

// Opens “This score” with its sounds unfolded, as it keeps them once they
// have been.
export async function openSounds(page: Page): Promise<void> {
  await openFrom(page, 'Options')
  const folded = page.locator('.sounds:not([open]) > summary')
  if (await folded.isVisible()) await folded.click()
}

// Opens Help at the state of the sound until the recordings it holds are
// those of this sound alone.
export function recordingsReady(page: Page, sound: string): Promise<void> {
  return soundStateSays(page, `recordings: ${sound}`)
}

// Opens Help at the sounds until the state of the sound there has a line.
export async function soundStateSays(page: Page, said: string): Promise<void> {
  const entry = page.locator('#help-sounds')
  const line = entry.getByText(`${said}\n`)
  for (let isSaid = false; !isSaid;) {
    await openFrom(page, 'Help')
    // It stays unfolded from one opening of Help to the next.
    const folded = page.locator('details#help-sounds:not([open]) > summary')
    if ((await folded.count()) > 0) await folded.click()
    await entry.locator('.sound-state').waitFor()
    isSaid = (await line.count()) > 0
    await page.keyboard.press('Escape')
  }
}

// Sets how fast the open score is played, in “This score”.
export async function playAt(page: Page, speed: string): Promise<void> {
  await openFrom(page, 'Options')
  await page.getByRole('slider', { name: 'Speed' }).fill(speed)
  await page.keyboard.press('Escape')
}

// Presses an answer of a joined choice of Options, by the choice's name.
export function answer(
  page: Page,
  choice: string,
  name: string,
): Promise<void> {
  return page
    .getByRole('radiogroup', { name: choice })
    .getByText(name, { exact: true })
    .click()
}

// Opens a row of Options that unfolds where it stands, if it is closed.
export async function unfold(page: Page, name: string): Promise<void> {
  const fold = page
    .locator('#options details')
    .filter({ has: page.locator('summary', { hasText: name }) })
  const isOpen = await fold.evaluate((one: HTMLDetailsElement) => one.open)
  if (isOpen) return
  const summary = fold.locator('> summary')
  // A click where there is a finger would have the app go by a mouse, whose
  // controls are smaller.
  const isTouched = await page.evaluate(() => navigator.maxTouchPoints > 0)
  await (isTouched ? summary.tap() : summary.click())
}

// Opens the script that reads a PDF, from Help's entry on reading one, in the
// library.
export async function openScript(page: Page): Promise<void> {
  await page.keyboard.press('F1')
  await page.locator('#help-pdf > summary').click()
  await page.getByRole('button', { name: 'A script, for lyrics too' }).click()
}

// The words of what the keyboard is on, or of its label, or the name of a
// box that has neither.
export function focusedName(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const focused = document.activeElement
    if (!focused || focused === document.body) return null
    const label = focused.closest('label, fieldset')
    const named = label?.querySelector('span, legend') ?? label ?? focused
    const words = named.textContent
    return words === '' ? (focused.getAttribute('aria-label') ?? '') : words
  })
}

// The rows of the open list, each as its words and its keys.
export function listed(page: Page): Promise<string[]> {
  return page
    .getByRole('option')
    .evaluateAll((rows) =>
      rows.map((row) => (row.textContent ?? '').replace(/\s+/g, ' ')),
    )
}

export function versesBox(page: Page) {
  return page.getByRole('textbox', { name: 'Paste a verse' })
}

// Opens the verses as text from the box of the selected note.
export async function openVersesAsText(page: Page): Promise<void> {
  await page.keyboard.press('w')
  await page.keyboard.press('Shift+Enter')
}

// Puts the caret right after these words of the verses' text, as a click
// there does.
export async function clickAfter(page: Page, words: string): Promise<void> {
  await versesBox(page).evaluate((box: HTMLTextAreaElement, wanted) => {
    const at = box.value.indexOf(wanted) + wanted.length
    box.setSelectionRange(at, at)
    box.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }, words)
}

// A piano note made in the page: its pitch, and when it starts and is over on
// the page's audio clock.
export type PianoNote = { hertz: number; start: number; end: number }

// Notes each piano note the page makes, and its end again when it is cut off.
export function pianoNoted(): void {
  const made: PianoNote[] = []
  window.pianoNotes = made
  const byString = new WeakMap<AudioScheduledSourceNode, PianoNote>()
  const start = OscillatorNode.prototype.start
  OscillatorNode.prototype.start = function startNoted(when = 0) {
    // A piano's string is its one triangle wave.
    if (this.type === 'triangle') {
      const note = { hertz: this.frequency.value, start: when, end: Infinity }
      byString.set(this, note)
      made.push(note)
    }
    start.call(this, when)
  }
  const stop = OscillatorNode.prototype.stop
  OscillatorNode.prototype.stop = function stopNoted(when = 0) {
    const note = byString.get(this)
    if (note) note.end = when
    stop.call(this, when)
  }
}

export function pianoNotes(page: Page): Promise<PianoNote[]> {
  return page.evaluate(() => window.pianoNotes ?? [])
}

// Gives the browser the audio session an iPhone's has, which is for
// whatever the page turns out to play until the page says.
export function audioSession(): void {
  Object.defineProperty(navigator, 'audioSession', {
    value: Object.assign(new EventTarget(), {
      type: 'auto',
      state: 'inactive',
    }),
  })
}

// A browser that has never had Gakufu open, at a link.
export async function openLink(
  link: string,
): Promise<{ page: Page; errors: string[] }> {
  const page = await (await newContext()).newPage()
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(link)
  return { page, errors }
}

// A link to a score on the page the tests are served.
export function linkTo(score: Score): string {
  return scoreToLink(score, address)
}

export const minuetScore = fixture('minuet.mxl')

export const minuetPages = fixture('minuet.omr')

export function fixture(name: string): string {
  return fileURLToPath(
    new URL(
      `../../../../packages/omr-file/test/fixtures/${name}`,
      import.meta.url,
    ),
  )
}

// Resolves once the score is open with the page it was read from.
export async function assertPageShown(page: Page): Promise<void> {
  await page.locator('.systems svg').first().waitFor()
  const original = page.getByRole('img', { name: 'Original page 1' })
  await original.waitFor()
  assert.equal(
    await original.evaluate(async (image: HTMLImageElement) => {
      await image.decode()
      return image.naturalWidth
    }),
    2550,
  )
  assert.equal(await page.locator('.source-page > div').count(), 30)
  assert.equal(await page.locator('.source-page > .unsure').count(), 1)
}

declare global {
  interface Window {
    // What a test put in the place of the devices.
    standIn: {
      // What the page asked the browser for, in order.
      asked: string[]
      // The page's audio clock, and each click given to it: the speed
      // its sound is played at, and its time.
      audio: AudioContext | undefined
      clicks: { rate: number; time: number }[]
      // Sends a MIDI message from the keyboard. With a time, on the
      // audio clock, it is stamped as sent when that sound was heard.
      send: (bytes: number[], time?: number) => void
      // Sends one stamped as sent so many milliseconds from now.
      sendLater: (bytes: number[], milliseconds: number) => void
      // Unplugs the keyboard, or another by its name.
      unplug: (name?: string) => void
      // Plugs in another, which is silent. One in use elsewhere can't be
      // opened.
      plug: (name: string, isInUse?: boolean) => void
      // The microphone: lets the page have it, when the browser is still
      // asking the user; plays a tone in the room between two times on the
      // page's audio clock, blown or struck; the sound opened for the page;
      // and the name of the speakers the system plays through.
      allow: () => void
      play: (hertz: number, from: number, to: number) => void
      strike: (hertz: number, from: number, to: number) => void
      // Whether a take that is to be transcribed never is.
      holdsTranscribing: boolean
      tracks: MediaStreamTrack[]
      speakers: string
    }
    // How many notes the page has started from recordings, and how many
    // it has made itself, where a test counts them.
    started?: { recorded: number; made: number }
    // The piano notes the page has made, where a test notes them.
    pianoNotes?: PianoNote[]
  }
}

export async function openPlayIn(page: Page): Promise<void> {
  const mode = await page.locator('.editor').getAttribute('data-mode')
  if (mode === 'view') await page.keyboard.press('e')
  await openPanel(page, 'Play in')
  await page.getByRole('heading', { name: 'Play in' }).waitFor()
}

// Stands in for a microphone in a quiet room, beside the speakers: it hears
// what the app plays. The browser asks the user first, until the test
// lets the page have it.
export function microphoneByTheSpeakers(): void {
  let userAllows = (): void => undefined
  const isAllowed = new Promise<void>((resolve) => {
    userAllows = resolve
  })
  const rooms = new Map<BaseAudioContext, MediaStreamAudioDestinationNode>()
  const standIn: Window['standIn'] = {
    asked: [],
    audio: undefined,
    clicks: [],
    send: () => undefined,
    sendLater: () => undefined,
    unplug: () => undefined,
    plug: () => undefined,
    allow: () => userAllows(),
    play(hertz, from, to) {
      const { audio } = standIn
      const room = audio && rooms.get(audio)
      if (!room) return
      const tone = new OscillatorNode(audio, {
        type: 'sawtooth',
        frequency: hertz,
      })
      // Blown in and let go over a hundredth of a second.
      const breath = new GainNode(audio, { gain: 0 })
      breath.gain.setValueAtTime(0, from)
      breath.gain.linearRampToValueAtTime(0.2, from + 0.01)
      breath.gain.setValueAtTime(0.2, to - 0.01)
      breath.gain.linearRampToValueAtTime(0, to)
      tone.connect(breath).connect(room)
      tone.start(from)
      tone.stop(to)
    },
    strike(hertz, from, to) {
      const { audio } = standIn
      const room = audio && rooms.get(audio)
      if (!room) return
      // A struck string: three harmonics, the higher ones weaker and
      // sooner gone.
      for (const [harmonic, level] of [
        [1, 0.2],
        [2, 0.035],
        [3, 0.013],
      ] as const) {
        const tone = new OscillatorNode(audio, { frequency: hertz * harmonic })
        const string = new GainNode(audio, { gain: 0 })
        string.gain.setValueAtTime(0, from)
        string.gain.linearRampToValueAtTime(level, from + 0.005)
        string.gain.setTargetAtTime(0, from + 0.005, 1 / harmonic)
        string.gain.setValueAtTime(
          level * Math.exp(-(to - from) * harmonic),
          to - 0.02,
        )
        string.gain.linearRampToValueAtTime(0, to)
        tone.connect(string).connect(room)
        tone.start(from)
        tone.stop(to)
      }
    },
    tracks: [],
    speakers: 'Desk speakers',
    holdsTranscribing: false,
  }
  window.standIn = standIn
  const post: (
    this: Worker,
    message: unknown,
    transfer: Transferable[],
  ) => void = Worker.prototype.postMessage
  Object.defineProperty(Worker.prototype, 'postMessage', {
    value(this: Worker, message: { kind?: string }, transfer: Transferable[]) {
      const isHeld = standIn.holdsTranscribing && message.kind === 'transcribe'
      if (!isHeld) post.call(this, message, transfer)
    },
  })
  window.AudioContext = class extends AudioContext {
    constructor(options?: AudioContextOptions) {
      super(options)
      standIn.audio = this
      rooms.set(this, new MediaStreamAudioDestinationNode(this))
    }
  }
  const connect: (this: AudioNode, to: AudioNode) => AudioNode =
    AudioNode.prototype.connect
  Object.defineProperty(AudioNode.prototype, 'connect', {
    value(this: AudioNode, to: AudioNode) {
      const room = rooms.get(this.context)
      if (to instanceof AudioDestinationNode && room) connect.call(this, room)
      return connect.call(this, to)
    },
  })
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function startNoted(when = 0) {
    standIn.clicks.push({ rate: this.playbackRate.value, time: when })
    start.call(this, when)
  }
  Object.defineProperty(MediaDevices.prototype, 'getUserMedia', {
    value: async () => {
      standIn.asked.push('microphone')
      await isAllowed
      const [heard] = standIn.audio
        ? (rooms.get(standIn.audio)?.stream.getAudioTracks() ?? [])
        : []
      if (!heard) throw new Error('The page has no sound to hear')
      const track = heard.clone()
      track.getSettings = () => ({ deviceId: 'desk-microphone' })
      // Firefox hands an event a script makes on a track to no listener,
      // so this one listens, and is told, through a target that does.
      const told = new EventTarget()
      Object.defineProperties(track, {
        addEventListener: { value: told.addEventListener.bind(told) },
        dispatchEvent: { value: told.dispatchEvent.bind(told) },
      })
      standIn.tracks.push(track)
      return new MediaStream([track])
    },
  })
  Object.defineProperty(MediaDevices.prototype, 'enumerateDevices', {
    value: () =>
      Promise.resolve(
        [
          ['default', `Default - ${standIn.speakers}`],
          ['speakers', 'Desk speakers'],
          ['headphones', 'Headphones'],
        ].map(([deviceId, label]) => ({
          kind: 'audiooutput',
          deviceId,
          label,
        })),
      ),
  })
}

export async function startFromMicrophone(page: Page): Promise<void> {
  await openPlayIn(page)
  await page.getByLabel('From').selectOption('microphone')
  await page.getByRole('button', { name: 'Start' }).click()
}

// The notes of each staff's measures, with their lengths.
export function staffMeasures(score: Score) {
  return score.parts[0]?.staves.map((staff) =>
    staff.measures.map((measure) =>
      measure.voices[0]?.events.map((event) => [
        event.notes.map((note) => `${note.step}${note.octave}`).join('+'),
        event.duration.base,
      ]),
    ),
  )
}

export async function newPianoScore(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.getByLabel('Title').fill(title)
  await page.getByLabel('Instrument').selectOption('piano')
  await page.getByLabel('Measures').fill('2')
  await page.getByRole('button', { name: 'Make a score' }).click()
  await page.locator('.systems svg').first().waitFor()
}

export const EMPTY_MEASURE = [['', 'whole']]

export const EMPTY_STAVES = [
  [EMPTY_MEASURE, EMPTY_MEASURE],
  [EMPTY_MEASURE, EMPTY_MEASURE],
]

// The middle of each notehead of the first line of Ode to Joy, from left to
// right and top to bottom: the melody's, and the left hand's under them.
export function firstLine(page: Page) {
  return page.evaluate(() => {
    const [upper, lower] = [
      ...document.querySelectorAll('.systems .vf-stave'),
    ].map((staff) => staff.getBoundingClientRect())
    const heads = [...document.querySelectorAll('.systems .vf-notehead')]
      .map((head) => {
        const box = head.getBoundingClientRect()
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      })
      .toSorted((a, b) => a.x - b.x || a.y - b.y)
    const on = (staff?: DOMRect) =>
      heads.filter(
        ({ y }) => staff && y > staff.top - 10 && y < staff.bottom + 10,
      )
    return { melody: on(upper), leftHand: on(lower) }
  })
}

// The first voice's notes of a measure of Ode to Joy, as saved.
export async function melodyIn(page: Page, measure: number): Promise<string[]> {
  const score = await savedScore(page, 'Ode to Joy')
  return (firstVoice(score, measure) ?? []).map(({ notes }) =>
    notes.map((note) => `${note.step}${note.octave}`).join(),
  )
}
