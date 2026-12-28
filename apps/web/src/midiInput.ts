// Keys pressed on MIDI instruments, by the browser's Web MIDI. Only a
// key going down or coming up is read: the sustain pedal and every other
// message are ignored.

export type MidiKey = {
  midi: number
  isDown: boolean
  // When it happened on the page's clock, in milliseconds.
  time: number
}

export type MidiInstrument = { id: string; name: string }

const NOTE_OFF = 0x80
const NOTE_ON = 0x90

export function hasMidi(): boolean {
  return 'requestMIDIAccess' in navigator
}

function instrumentsOf(access: MIDIAccess): MidiInstrument[] {
  return connectedInputs(access).map((input) => ({
    id: input.id,
    name: input.name ?? 'MIDI instrument',
  }))
}

// A browser may go on listing one that has been unplugged.
function connectedInputs(access: MIDIAccess): MIDIInput[] {
  return [...access.inputs.values()].filter(
    ({ state }) => state !== 'disconnected',
  )
}

// The instruments connected, when the owner has already let the site use
// them: asking the browser then shows no prompt. Otherwise none.
export async function knownInstruments(): Promise<MidiInstrument[]> {
  if (!hasMidi()) return []
  try {
    const { state } = await navigator.permissions.query({ name: 'midi' })
    if (state !== 'granted') return []
    return instrumentsOf(await navigator.requestMIDIAccess())
  } catch {
    // A browser that doesn't know the permission by name says nothing
    // about it without asking the owner.
    return []
  }
}

// Listens to one instrument, or to every one connected with no `id`, until
// the signal is aborted. The browser asks the owner the first time. Rejects
// when the owner or the browser refuses, or when it is allowed too late.
// `on.gone` is called with those still connected when one listened to is
// unplugged. Settles with every instrument connected, and whether any of
// them is listened to.
export async function listenToMidi(
  id: string | undefined,
  on: {
    key: (key: MidiKey) => void
    gone: (left: MidiInstrument[]) => void
  },
  signal: AbortSignal,
): Promise<{ instruments: MidiInstrument[]; isListening: boolean }> {
  const access = await navigator.requestMIDIAccess()
  signal.throwIfAborted()
  const inputs = connectedInputs(access).filter(
    (input) => id === undefined || input.id === id,
  )
  const instruments = instrumentsOf(access)
  if (inputs.length === 0) return { instruments, isListening: false }
  for (const input of inputs) {
    input.addEventListener(
      'midimessage',
      ({ data, timeStamp }) => {
        const [status = 0, midi = 0, velocity = 0] = data ?? []
        const kind = status & 0xf0
        if (kind !== NOTE_ON && kind !== NOTE_OFF) return
        // A key let go is often sent as one pressed with no force.
        const isDown = kind === NOTE_ON && velocity > 0
        on.key({ midi, isDown, time: timeStamp })
      },
      { signal },
    )
    // A port sends nothing until it is open.
    void input.open()
  }
  access.addEventListener(
    'statechange',
    ({ port }) => {
      const isGone =
        port?.state === 'disconnected' &&
        inputs.some((input) => input.id === port.id)
      if (isGone) on.gone(instrumentsOf(access))
    },
    { signal },
  )
  return { instruments, isListening: true }
}
