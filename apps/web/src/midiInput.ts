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
  return [...access.inputs.values()].map((input) => ({
    id: input.id,
    name: input.name ?? 'MIDI instrument',
  }))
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

// Listens to one instrument, or to every one connected with no `id`. The
// browser asks the owner the first time. Rejects when the owner or the
// browser refuses.
export async function listenToMidi(
  id: string | undefined,
  onKey: (key: MidiKey) => void,
): Promise<{ instruments: MidiInstrument[]; stop: () => void }> {
  const access = await navigator.requestMIDIAccess()
  const inputs = [...access.inputs.values()].filter(
    (input) => id === undefined || input.id === id,
  )
  const listening = new AbortController()
  for (const input of inputs) {
    input.addEventListener(
      'midimessage',
      ({ data, timeStamp }) => {
        const [status = 0, midi = 0, velocity = 0] = data ?? []
        const kind = status & 0xf0
        if (kind !== NOTE_ON && kind !== NOTE_OFF) return
        // A key let go is often sent as one pressed with no force.
        const isDown = kind === NOTE_ON && velocity > 0
        onKey({ midi, isDown, time: timeStamp })
      },
      { signal: listening.signal },
    )
    // A port sends nothing until it is open.
    void input.open()
  }
  return {
    instruments: instrumentsOf(access),
    stop: () => listening.abort(),
  }
}
