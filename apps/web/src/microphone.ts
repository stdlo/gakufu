// The microphone's sound, for hearing what is played into it, and how late
// it hears the speakers. The samples are handed on as they come, and none
// is kept here. Those of one line are dropped once they are heard, and
// those of a recorded take once its notes are written; none leaves the
// page.

import {
  clickDelay,
  LONGEST_DELAY_SECONDS,
  withoutGaps,
  type SampleListener,
} from '@gakufu/core'
import { Click, setAudioSession, turnOn, type Output } from '@gakufu/playback'
// The build keeps the worklet a file of its own, which every browser
// loads; a file this small would otherwise be folded into the script.
import captureUrl from './capture.worklet.js?url&no-inline'
import { PlayInRefused } from './playInRefusal.ts'

const NOT_LOADED = 'The listener didn’t load. Reload the page, then try again.'

export type Microphone = {
  // The microphone and the speakers in use, by the browser's names for
  // them.
  devices: string
  // Whose clock its samples are timed on.
  output: Output
  // Hands the samples to a listener from now on, in place of the last, with
  // silence for those the device never handed over.
  hearWith: (listener: SampleListener) => void
}

export function hasMicrophone(): boolean {
  return 'mediaDevices' in navigator && 'audioWorklet' in AudioContext.prototype
}

// Until when the microphone that was last asked for is wanted.
let lastWanted: AbortSignal | undefined

// Opens the microphone, which the browser asks the user about, until the
// signal is aborted. Rejects when the user or the browser refuses, or when
// it is opened too late. `onGone` is called when it is unplugged.
export async function openMicrophone(
  onGone: () => void,
  signal: AbortSignal,
): Promise<Microphone> {
  // An iPhone gives a microphone only to a page that says it records as
  // well as plays, and it says so until the microphone is let go.
  setAudioSession('play-and-record')
  lastWanted = signal
  // One that is let go, or refused, after another was asked for leaves the
  // page recording for that one.
  const closeSession = () => {
    if (lastWanted === signal) setAudioSession('playback')
  }
  // The browser's own clean-up is made for speech, and bends or gates
  // the sound of an instrument.
  const stream = await navigator.mediaDevices
    .getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    })
    .catch((error: unknown) => {
      closeSession()
      throw error
    })
  const release = () => {
    for (const track of stream.getTracks()) track.stop()
    closeSession()
  }
  signal.addEventListener('abort', release)
  if (signal.aborted) release()
  signal.throwIfAborted()
  for (const track of stream.getTracks()) {
    track.addEventListener('ended', onGone, { signal })
  }

  const devices = await devicesInUse(stream)
  // Recording as well as playing may have cost the page the output it had.
  const output = await turnOn()
  const { context } = output
  try {
    await context.audioWorklet.addModule(captureUrl)
  } catch (error) {
    throw new PlayInRefused(NOT_LOADED, { cause: error })
  }
  signal.throwIfAborted()
  const source = new MediaStreamAudioSourceNode(context, {
    mediaStream: stream,
  })
  const capture = new AudioWorkletNode(context, 'capture', {
    numberOfOutputs: 0,
    channelCount: 1,
    channelCountMode: 'explicit',
  })
  source.connect(capture)
  signal.addEventListener('abort', () => {
    source.disconnect()
    capture.port.onmessage = null
    capture.port.postMessage('end')
  })
  return {
    devices,
    output,
    hearWith: (listener) => {
      const hear = withoutGaps(listener, context.sampleRate)
      capture.port.onmessage = ({
        data,
      }: MessageEvent<{ samples: Float32Array; time: number }>) =>
        hear(data.samples, data.time)
    },
  }
}

const DEFAULT = 'default'

// The speakers and the microphone in use. Where the browser lists the
// system's own choice as a device of its own, that one's label ends with
// the label of the device it stands for. One the browser doesn't tell of
// is the default.
async function devicesInUse(stream: MediaStream): Promise<string> {
  const devices = await navigator.mediaDevices.enumerateDevices()
  const chosenBySystem = (kind: MediaDeviceKind) => {
    const ofKind = devices.filter((device) => device.kind === kind)
    const listed = ofKind.find(({ deviceId }) => deviceId === DEFAULT)
    const real = ofKind.find(
      ({ deviceId, label }) =>
        deviceId !== DEFAULT && label !== '' && listed?.label.endsWith(label),
    )
    return real?.deviceId ?? DEFAULT
  }
  const [track] = stream.getAudioTracks()
  const opened = track?.getSettings().deviceId ?? DEFAULT
  const microphone = opened === DEFAULT ? chosenBySystem('audioinput') : opened
  return `${chosenBySystem('audiooutput')} ${microphone}`
}

// The clicks of the delay test, in seconds from its start.
const TEST_CLICKS = [0.5, 1, 1.5, 2]
// The test should be over in two and a half seconds. A device that has not
// handed over that much sound in this long is not measured.
const TEST_GIVEN_UP_MILLISECONDS = 8000

// Plays four clicks and listens for them: the seconds between the audio
// clock playing a sound and the microphone's samples holding it, or
// nothing when they aren't heard. It listens until the samples reach the
// time the last click could be heard at, by the audio clock: a busy device
// falls behind the time of day, and its samples come later still.
export async function measureDelay(
  microphone: Microphone,
  signal: AbortSignal,
): Promise<number | undefined> {
  const { output } = microphone
  let from: number | undefined
  let until = Infinity
  const pieces: Float32Array[] = []
  const heard = Promise.withResolvers<void>()
  microphone.hearWith((samples, time) => {
    from ??= time
    pieces.push(samples)
    if (time >= until) heard.resolve()
  })
  const click = new Click()
  const started = click.start(
    output,
    (after, before) =>
      TEST_CLICKS.filter((time) => time >= after && time < before).map(
        (time) => ({ time, isDownbeat: false }),
      ),
    0,
    signal,
  )
  until = started + (TEST_CLICKS.at(-1) ?? 0) + LONGEST_DELAY_SECONDS
  const over = AbortSignal.any([
    signal,
    AbortSignal.timeout(TEST_GIVEN_UP_MILLISECONDS),
  ])
  over.addEventListener('abort', () => heard.resolve(), { once: true })
  if (!over.aborted) await heard.promise
  signal.throwIfAborted()
  click.stop()

  const length = pieces.reduce((sum, piece) => sum + piece.length, 0)
  const recorded = new Float32Array(length)
  let filled = 0
  for (const piece of pieces) {
    recorded.set(piece, filled)
    filled += piece.length
  }
  const start = from ?? started
  return clickDelay(
    recorded,
    output.context.sampleRate,
    TEST_CLICKS.map((time) => started + time - start),
  )
}

// A delay as it is stored, with when it was measured.
type StoredDelay = { seconds: number; measured: string }

const DELAYS_KEY = 'gakufu.microphoneDelays'

// The delays known this visit, by the devices in use: those measured, and
// for devices whose clicks weren't heard, the browser's own figure.
const delays = new Map<string, number>()

function isStoredDelay(value: unknown): value is StoredDelay {
  return (
    typeof value === 'object' &&
    value !== null &&
    'seconds' in value &&
    Number.isFinite(value.seconds) &&
    'measured' in value &&
    typeof value.measured === 'string'
  )
}

function storedDelays(): Record<string, StoredDelay> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(DELAYS_KEY) ?? '{}')
    return Object.fromEntries(
      Object.entries(stored ?? {}).filter(
        (entry): entry is [string, StoredDelay] => isStoredDelay(entry[1]),
      ),
    )
  } catch {
    // Storage that is blocked or holds something else has none.
    return {}
  }
}

// The seconds between these speakers playing a sound and this microphone
// hearing it, once known.
export function delayOf(devices: string): number | undefined {
  return delays.get(devices) ?? storedDelays()[devices]?.seconds
}

// Goes by a delay that wasn't measured, until the page is closed.
export function assumeDelay(devices: string, seconds: number): void {
  delays.set(devices, seconds)
}

// Keeps a measured delay on this device.
export function keepDelay(devices: string, seconds: number): void {
  delays.set(devices, seconds)
  const measured = new Date().toISOString()
  const kept = { ...storedDelays(), [devices]: { seconds, measured } }
  try {
    localStorage.setItem(DELAYS_KEY, JSON.stringify(kept))
  } catch {
    // A browser that blocks a site's data measures again next time.
  }
}

export function forgetDelays(): void {
  delays.clear()
  try {
    localStorage.removeItem(DELAYS_KEY)
  } catch {
    // Nothing is stored in a browser that blocks a site's data.
  }
}

// When a delay was last measured, if one is kept.
export function lastMeasured(): Date | undefined {
  const latest = Object.values(storedDelays())
    .map(({ measured }) => measured)
    .toSorted()
    .at(-1)
  return latest === undefined ? undefined : new Date(latest)
}
