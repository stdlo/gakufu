// The keys of the MIDI instruments that are played for a take, or to write
// notes one by one.

import {
  hasMidi,
  listenToMidi,
  type MidiInstrument,
  type MidiKey,
} from './midiInput.ts'
import {
  ANOTHER_INSTRUMENT,
  IN_USE,
  INSTRUMENT_GONE,
  NO_INSTRUMENT,
  NO_MIDI,
  PlayInRefused,
} from './playInRefusal.ts'

export type KeyListener = {
  key: (key: MidiKey) => void
  // What is listened to is unplugged, which `why` says in words.
  gone: (why: string) => void
  // Told which instruments are connected, at the start and as it ends.
  instruments?: (connected: MidiInstrument[]) => void
  // Told the names of those that another program holds, where others are heard.
  unheard?: (names: string[]) => void
}

// Listens to one instrument by its id, or with none to every one connected,
// until the signal is aborted. The browser asks the user the first time.
// Rejects with why where there is none to hear.
export async function hearKeys(
  id: string | undefined,
  on: KeyListener,
  signal: AbortSignal,
): Promise<void> {
  if (!hasMidi()) throw new PlayInRefused(NO_MIDI)
  const gone = (left: MidiInstrument[]) => {
    on.instruments?.(left)
    on.gone(INSTRUMENT_GONE)
  }
  const { instruments, listening, unopened } = await listenToMidi(
    id,
    { key: on.key, gone },
    signal,
  )
  on.instruments?.(instruments)
  if (listening === 0) {
    if (unopened.length > 0) throw new PlayInRefused(IN_USE)
    throw new PlayInRefused(
      instruments.length > 0 ? ANOTHER_INSTRUMENT : NO_INSTRUMENT,
    )
  }
  if (unopened.length > 0) on.unheard?.(unopened)
}
