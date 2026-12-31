// Playing music into the open score: a take, from a MIDI instrument or a
// microphone, that is put right before it is written, and notes that are
// written one at a time from a MIDI instrument.

import { measureMetaAt, partAt } from '@gakufu/core'
import { commit, refuse, refuseWhileViewing, type Editor } from './editor.ts'
import { playNote } from './entry.ts'
import { hearKeys, type KeyListener } from './hearKeys.ts'
import { forgetDelays } from './microphone.ts'
import { knownInstruments, type MidiKey } from './midiInput.ts'
import { toggleNotes } from './modes.ts'
import { stopPlayback } from './playback.ts'
import { notHeard, TAKING } from './playInRefusal.ts'
import { setPlayIn } from './playInState.ts'
import { ended, scoreLead } from './playInTake.ts'
import { inWords } from './pointer.ts'
import { getEditor, holdEditor, isHeld, setEditor, update } from './store.ts'
import { takeStart } from './take.ts'
import { PLAYED_IN } from './tools/address.ts'
import {
  getPlayedIn,
  setPlayedIn,
  type PlayedIn,
} from './tools/record/playedIn.ts'
import {
  newTake,
  NOTHING_PLAYED,
  startRecording,
  whyNotRecorded,
  type Recording,
} from './tools/record/recording.ts'
import type { Played, Take } from './tools/record/takes.ts'
import { quartersInBeat } from './tools/record/writing.ts'
import { keepVerseText } from './verseText.ts'

export type PlayInChoices = {
  // 'microphone' for the part's own instrument, 'voice' for whistling or
  // singing, or a MIDI instrument's id, or '' for every MIDI instrument
  // connected.
  source: string
  // As it goes, or one note at a time.
  way: 'time' | 'steps'
  // A click all the way, or only to count in, or none at all.
  beat: 'click' | 'count' | 'none'
  // Quarter notes a minute.
  tempo: number
  // How many measures are counted in.
  countIn: number
  // Whether the take goes to both staves of a piano, or to one.
  hands: PlayedIn['hands']
}

export const MICROPHONE = 'microphone'
export const VOICE = 'voice'

// In steps, a key struck this long after the last one starts a new chord
// even with a key still down, since the message of a key let go can be
// lost.
const CHORD_MILLISECONDS = 2000

const NOT_PUT = 'Not put in the score. The take is kept in “Record”.'

// Why playing in is ended as the tools are opened, where a take does not go on
// to be put right.
const TOOLS_OPENED = 'The tools were opened'

// What is running, from Start being pressed until it ends. Aborting it ends
// it and lets go of all it opened: the microphone, the instrument, and the
// click. What was played is kept as a take. It is nothing again once the score
// is closed, though the last of a take may still be on its way to the device.
let running: AbortController | undefined
let recording: Recording | undefined

// Lists the MIDI instruments when that takes no question to the user.
export async function findInstruments(): Promise<void> {
  setPlayIn({ instruments: await knownInstruments() })
}

// Forgets how late the microphone hears the speakers, so the next take
// measures it again.
export function forgetDelay(): void {
  forgetDelays()
  setPlayIn({ message: undefined, delayMeasured: undefined })
}

// What is recorded now, for drawing its wave.
export function recordingNow(): Recording | undefined {
  return recording
}

// Ends a take or step entry, or keeps one that is starting from starting. A
// take goes on to be put right.
export function stopPlayIn(): void {
  running?.abort()
}

// Ends what is running as the tools are opened over the score. A take is among
// those that Record keeps.
export function leavePlayIn(): void {
  running?.abort(TOOLS_OPENED)
}

function letGo(): void {
  running = undefined
  recording = undefined
  holdEditor(undefined)
  setPlayIn({ phase: 'idle' })
}

// Ends all of it, for when the score is closed.
export function dropPlayIn(): void {
  running?.abort()
  letGo()
  setPlayedIn(undefined)
  setPlayIn({ message: undefined })
}

// Makes the score its own again once the user is back at it from putting a take
// right, and says where a take is that was not put in.
export function backFromTake(): void {
  if (!getPlayedIn()) return
  setPlayedIn(undefined)
  setPlayIn({ phase: 'idle' })
  setEditor(refuse(getEditor(), NOT_PUT))
}

function put(base: Editor, score: Editor['score']): string | undefined {
  const next = commit(base, score, {})
  if (next.score === base.score) return next.notice
  setEditor(next)
  setPlayedIn(undefined)
  setPlayIn({ phase: 'idle' })
  return undefined
}

// Opens the take where it is put right, over the score it was played into.
function putRight(
  take: Take,
  why: string | undefined,
  { hands }: PlayInChoices,
): void {
  const base = getEditor()
  setPlayIn({ phase: 'correcting' })
  setPlayedIn({
    take,
    why,
    score: base.score,
    at: takeStart(base),
    hands,
    put: (score) => put(base, score),
  })
  location.hash = PLAYED_IN
}

// Starts what the panel has chosen, and settles when it has ended. It is
// called from Start being pressed, which is when the browser asks the user
// for the instrument or the microphone.
export async function startPlayIn(choices: PlayInChoices): Promise<void> {
  if (running) return
  // The open score is about to be another device's.
  if (isHeld()) {
    update((editor) => editor)
    return
  }
  if (getEditor().mode.name === 'view') {
    update(refuseWhileViewing)
    return
  }
  const controller = new AbortController()
  const { signal } = controller
  running = controller
  setPlayIn({ phase: 'starting', message: undefined })
  // A take is written into the score as it is now, so the words of an open
  // text are in it first.
  update(keepVerseText)
  stopPlayback()
  holdEditor(inWords(TAKING))
  let why: string | undefined
  let take: Take | undefined
  let isClosed = false
  const end = (said: string) => {
    why = said
    controller.abort()
  }
  try {
    // The user may stop it while the browser is still asking, which
    // nothing can call off. Whatever is opened after that sees the signal
    // and lets go at once.
    await Promise.race([begin(choices, end, signal), ended(signal)])
    await ended(signal)
    take = await recording?.finish()
    if (recording && !take) why ??= NOTHING_PLAYED
  } catch (error) {
    why = whyNotRecorded(error)
  } finally {
    controller.abort()
    isClosed = running !== controller
    if (!isClosed) letGo()
  }
  if (isClosed) return
  if (!take) {
    if (why) setPlayIn({ message: why })
  } else if (signal.reason === TOOLS_OPENED) {
    setEditor(refuse(getEditor(), NOT_PUT))
  } else putRight(take, why, choices)
}

function begin(
  choices: PlayInChoices,
  end: (why: string) => void,
  signal: AbortSignal,
): Promise<void> {
  const isMidi = choices.source !== MICROPHONE && choices.source !== VOICE
  return isMidi && choices.way === 'steps'
    ? writeInSteps(choices, end, signal)
    : recordTake(choices, end, signal)
}

const ON_KEYS: Pick<KeyListener, 'instruments' | 'unheard'> = {
  instruments: (instruments) => setPlayIn({ instruments }),
  unheard: (names) => setPlayIn({ message: notHeard(names) }),
}

async function writeInSteps(
  { source }: PlayInChoices,
  gone: (why: string) => void,
  signal: AbortSignal,
): Promise<void> {
  const held = new Set<number>()
  let struck = 0
  const key = ({ midi, isDown, time }: MidiKey) => {
    held.delete(midi)
    if (!isDown) return
    if (time - struck > CHORD_MILLISECONDS) held.clear()
    // A key struck while another is down is part of its chord.
    update((editor) => playNote(editor, midi, held.size > 0))
    held.add(midi)
    struck = time
  }
  await hearKeys(source || undefined, { ...ON_KEYS, key, gone }, signal)
  // The score is written with the keys and the editing bar as well.
  holdEditor(undefined)
  update((editor) =>
    editor.mode.name === 'notes' ? editor : toggleNotes(editor),
  )
  setPlayIn({ phase: 'steps' })
}

// Records what is played, to the score's own beats unless it is played freely.
// What the score says of its music where the take starts is the take's too.
async function recordTake(
  choices: PlayInChoices,
  end: (why: string) => void,
  signal: AbortSignal,
): Promise<void> {
  const base = getEditor()
  const { score } = base
  const at = takeStart(base)
  const { instrument } = partAt(score, at.part)
  const { time, key } = measureMetaAt(score, at.measure)
  const { source, beat, tempo } = choices
  const played: Played =
    source === MICROPHONE ? instrument : source === VOICE ? 'voice' : 'midi'
  const take = newTake(played, {
    title: score.title,
    time,
    key,
    instrument,
    pace: tempo / quartersInBeat(time),
  })
  const lead = beat === 'none' ? undefined : scoreLead(base, choices)
  const started = await startRecording(
    {
      take,
      lead,
      instrument: played === 'midi' ? source || undefined : undefined,
    },
    { ...ON_KEYS, end },
    signal,
  )
  if (signal.aborted) return
  recording = started
  if (!lead) setPlayIn({ phase: 'playing' })
}
