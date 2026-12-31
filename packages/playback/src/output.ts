// Where the page's sound goes. Everything that plays shares one output,
// and so one audio clock: a click, the notes played to it, and what a
// microphone hears can be timed against each other.
//
// An output can die while its page lives on. Safari on an iPhone may leave
// a context "running" with a clock that stands still once the page has been
// in the background, resolve `resume` on it all the same, or never settle
// `resume` at all (WebKit's bugs 276687, 263627, and 291892). So what says
// that the sound is on is the clock, seen to move, and never the context's
// word, and a press that finds a dead output opens another.

import type { ImportedSound, PerformedNote, Sound } from '@gakufu/core'
import { layersFor, loaded, nameOf } from './layers.ts'
import { areFetched, fetchSamples, recordingsHeld } from './samples.ts'
import { noteSound, soundLog } from './soundLog.ts'
import { isImported, isSampled } from './sounds.ts'
import { createMaster } from './voices.ts'

export type Output = { context: AudioContext; master: AudioNode }

let output: Output | undefined

type SessionType = 'playback' | 'play-and-record'

// The Audio Session API, which only Safari has so far, so TypeScript's
// own types leave it out.
declare global {
  interface Navigator {
    readonly audioSession?: EventTarget & {
      type: SessionType | 'auto' | 'transient' | 'transient-solo' | 'ambient'
      readonly state: 'inactive' | 'active' | 'interrupted'
    }
  }
}

let sessionType: SessionType = 'playback'

// Says what the page's sound is for, where the browser asks. An iPhone or
// iPad takes sound from the Web Audio API for sound that goes with
// something else, which the silent switch turns off, unless the page says
// it is what is being listened to. With a microphone open it has to say
// that it both plays and records, or it is given no microphone. The cost
// is the same as for any music app: other apps' sound stops while this
// page plays.
export function setAudioSession(type: SessionType): void {
  sessionType = type
  if (!navigator.audioSession || navigator.audioSession.type === type) return
  navigator.audioSession.type = type
  noteSound(`session set to ${type}`)
}

// Notes what an iPhone does to the page that may cost it its sound.
function noteSurroundings(): void {
  document.addEventListener('visibilitychange', () =>
    noteSound(`page ${document.visibilityState}`),
  )
  const session = navigator.audioSession
  session?.addEventListener('statechange', () =>
    noteSound(`session ${session.state}`),
  )
}

let opened = 0
// When the clock of the output there is now was first seen to move.
let movingFrom: number | undefined

function openOutput(): Output {
  if (opened === 0) noteSurroundings()
  const context = new AudioContext()
  opened += 1
  const name = `output ${opened}`
  noteSound(`${name} opened, ${context.state}`)
  context.addEventListener('statechange', () =>
    noteSound(`${name} ${context.state}`),
  )
  const made = { context, master: createMaster(context) }
  output = made
  movingFrom = undefined
  setAudioSession(sessionType)
  return made
}

// The old output is closed before the new one is opened: WebKit plays all
// of a page's contexts through one shared output, which it starts again
// only once none of them is left on it.
function replaceOutput(old: Output, why: string): Output {
  noteSound(`output ${opened} given up: ${why}`)
  if (old.context.state !== 'closed') {
    old.context.close().catch(() => undefined)
  }
  return openOutput()
}

// What a note says of the sound it is played in.
export type Sounded = Pick<
  PerformedNote,
  'instrument' | 'sound' | 'midi' | 'velocity'
>

// What tells one sound from another, the app's own or an imported one.
export function soundName(sound: Sound | ImportedSound): string {
  return isImported(sound) ? nameOf(sound) : sound
}

// The names of those sounds that some of these notes can't be played in as
// they are, with something to fetch or to read first.
export function notReady(notes: Sounded[]): Set<string> {
  const missing = new Set<string>()
  // Which of a soundfont's recordings a note needs is slow to tell, and a score
  // has the same few notes over and over.
  const seen = new Set<string>()
  for (const note of notes) {
    const { instrument, sound = instrument } = note
    if (!isImported(sound)) {
      if (!areFetched([sound])) missing.add(sound)
      continue
    }
    const name = nameOf(sound)
    const struck = `${name} ${note.midi} ${note.velocity}`
    if (missing.has(name) || seen.has(struck)) continue
    seen.add(struck)
    if (!layersFor(sound, note)) missing.add(name)
  }
  return missing
}

// Whether these notes can be played in their sounds as they are.
export function areReady(notes: Sounded[]): boolean {
  return notReady(notes).size === 0
}

let turningOn: Promise<Output> | undefined

// The output as a press of the user's finds it: another one where the last
// was closed by the browser, or taken for something else and maybe never
// given back. The browser keeps the sound off until `turnOn`.
export function audioOutput(): Output {
  if (!output) return openOutput()
  const { state } = output.context
  const isLost = state === 'closed' || state === 'interrupted'
  // One that is being turned on is given its time first.
  return isLost && !turningOn ? replaceOutput(output, state) : output
}

// What recordings are decoded at where nothing has played yet, which is
// what phones play at.
const USUAL_SAMPLE_RATE = 48_000

// Fetches the recordings of those of these sounds that are played from
// recordings, and settles with the ones whose recordings couldn't be
// fetched, which play as the sounds made here until they can be. Ahead of when
// they are wanted, they are made ready while the page is idle.
export async function fetchSounds(
  sounds: Iterable<Sound>,
  isAhead = false,
): Promise<Sound[]> {
  const sampled = [...new Set(sounds)].filter(isSampled)
  const sampleRate = output?.context.sampleRate ?? USUAL_SAMPLE_RATE
  const fetched = await Promise.allSettled(
    sampled.map((sound) => fetchSamples(sound, sampleRate, isAhead)),
  )
  return sampled.filter((_, index) => fetched[index]?.status === 'rejected')
}

// Said of a sound that the browser neither starts nor refuses.
export class SoundOff extends Error {
  // Whether a call, or another app, has the sound.
  readonly isInterrupted: boolean

  constructor(state: AudioContextState) {
    super(`The audio clock stands still, and the context is ${state}`)
    this.isInterrupted = state === 'interrupted'
  }
}

const LOOK_MILLISECONDS = 20

// How long an output has to move its clock: from when it says it runs, and
// from when it was asked to.
type Patience = { running: number; starting: number }

// One that has been on for a while moves its clock within a tenth of a
// second of saying that it runs, and says so within half a second on most
// devices.
const AWAKE: Patience = { running: 300, starting: 700 }
// The device behind an output may take up to two seconds to wake, as
// headphones without a wire do, and the clock may stand still again
// meanwhile.
const WAKING: Patience = { running: 2000, starting: 2000 }
const WAKING_MILLISECONDS = 3000

// How long to wait for the output there is now. A microphone that opens may
// have the device start again.
function patienceNow(): Patience {
  const isAwake =
    movingFrom !== undefined &&
    performance.now() - movingFrom >= WAKING_MILLISECONDS
  return isAwake && sessionType === 'playback' ? AWAKE : WAKING
}

// Asks an output to run, and settles with whether its clock moved in time.
// Rejects when the browser refuses.
async function startsMoving(context: AudioContext): Promise<boolean> {
  const patience = patienceNow()
  const { promise, resolve, reject } = Promise.withResolvers<boolean>()
  const stoodAt = context.currentTime
  const asked = performance.now()
  let runningFrom: number | undefined
  context.resume().catch(reject)
  const looking = setInterval(() => {
    const now = performance.now()
    if (context.currentTime > stoodAt) {
      movingFrom ??= now
      resolve(true)
    } else if (context.state === 'running') {
      runningFrom ??= now
      if (now - runningFrom >= patience.running) resolve(false)
    } else if (now - asked >= patience.starting) resolve(false)
  }, LOOK_MILLISECONDS)
  try {
    return await promise
  } finally {
    clearInterval(looking)
  }
}

function isForbidden(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotAllowedError'
}

async function liveOutput(first: Output): Promise<Output> {
  let why = 'its clock stood still'
  try {
    if (await startsMoving(first.context)) return first
  } catch (error) {
    // Another output would be refused too.
    if (isForbidden(error)) throw error
    why = String(error)
  }
  const { state } = first.context
  // It was not when it was found, so whatever took it has it still.
  if (state === 'interrupted') throw new SoundOff(state)
  const second = replaceOutput(first, `${state}, ${why}`)
  try {
    if (await startsMoving(second.context)) return second
  } catch (error) {
    if (isForbidden(error)) throw error
  }
  throw new SoundOff(second.context.state)
}

// Turns the sound on, and settles with the output whose clock moves, which
// is another one than `first` where that was dead. It has to be called from
// a click or a key press the first time, or the browser keeps the sound
// off. Rejects with a `SoundOff`, or with the browser's own refusal.
export async function turnOn(first = audioOutput()): Promise<Output> {
  if (turningOn) {
    // This press may be allowed to start what an earlier one was not.
    output?.context.resume().catch(() => undefined)
    return turningOn
  }
  turningOn = liveOutput(first)
  try {
    return await turningOn
  } catch (error) {
    noteSound(`no sound: ${String(error)}`)
    throw error
  } finally {
    turningOn = undefined
  }
}

// Asks the browser for sound now, for what will be played once its
// recordings have come: a browser lets only a click or a key press turn
// its sound on, and by then the press is over. Whether the sound came on
// is for `Player.play` to say.
export function expectSound(): void {
  turnOn().catch(() => undefined)
}

const WATCH_MILLISECONDS = 100
// Three seconds: an output may stand still for up to two just after it has
// started, while the device behind it wakes.
const STILL_LOOKS = 30

// Calls back once an output that was on has stood still for three seconds,
// unless the signal is aborted first. What is counted is looks at the clock
// and not time, so that a page the phone had put to sleep finds its sound
// where it left it.
export function whenStill(
  { context }: Output,
  callback: () => void,
  signal: AbortSignal,
): void {
  let stoodAt = context.currentTime
  let looks = 0
  const watching = setInterval(() => {
    looks = context.currentTime === stoodAt ? looks + 1 : 0
    stoodAt = context.currentTime
    if (looks < STILL_LOOKS) return
    clearInterval(watching)
    noteSound(`output ${opened} stood still while playing, ${context.state}`)
    callback()
  }, WATCH_MILLISECONDS)
  signal.addEventListener('abort', () => clearInterval(watching))
}

const MEASURED_MILLISECONDS = 300

async function outputInWords(): Promise<string[]> {
  if (!output) return ['no output yet']
  const { context } = output
  const before = context.currentTime
  await new Promise((resolve) => setTimeout(resolve, MEASURED_MILLISECONDS))
  const moved = (context.currentTime - before).toFixed(2)
  return [
    `output ${opened}: ${context.state}, ${context.sampleRate} Hz`,
    `clock: ${context.currentTime.toFixed(2)} s, ` +
      `moved ${moved} s in ${MEASURED_MILLISECONDS / 1000} s`,
  ]
}

// The state of the page's sound, a line for each thing, and what happened
// to it lately, the newest last.
export async function soundState(): Promise<string[]> {
  const session = navigator.audioSession
  return [
    ...(await outputInWords()),
    `session: ${session ? `${session.type}, ${session.state}` : 'none here'}`,
    `recordings: ${recordingsHeld().join(', ') || 'none'}`,
    `imported sounds: ${loaded.size}`,
    ...soundLog(),
  ]
}
