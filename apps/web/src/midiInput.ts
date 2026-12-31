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
    name: nameOf(input),
  }))
}

function nameOf(input: MIDIInput): string {
  return input.name ?? 'MIDI instrument'
}

// A browser may go on listing one that has been unplugged.
function connectedInputs(access: MIDIAccess): MIDIInput[] {
  return [...access.inputs.values()].filter(
    ({ state }) => state !== 'disconnected',
  )
}

// The key that a message says went down or came up, if it says that.
function keyIn({ data, timeStamp }: MIDIMessageEvent): MidiKey | undefined {
  const [status = 0, midi = 0, velocity = 0] = data ?? []
  const kind = status & 0xf0
  if (kind !== NOTE_ON && kind !== NOTE_OFF) return undefined
  // A key let go is often sent as one pressed with no force.
  return { midi, isDown: kind === NOTE_ON && velocity > 0, time: timeStamp }
}

// Whether the user has let the site use MIDI, so that asking the browser shows
// no prompt.
export async function isMidiAllowed(): Promise<boolean> {
  if (!hasMidi()) return false
  try {
    const { state } = await navigator.permissions.query({ name: 'midi' })
    return state === 'granted'
  } catch {
    // A browser that doesn't know the permission by name says nothing
    // about it without asking the user.
    return false
  }
}

// The instruments connected, when the user has already let the site use them.
// Otherwise none.
export async function knownInstruments(): Promise<MidiInstrument[]> {
  if (!(await isMidiAllowed())) return []
  try {
    return instrumentsOf(await navigator.requestMIDIAccess())
  } catch {
    // It was allowed, and the system has no MIDI to give.
    return []
  }
}

// Listens to every instrument connected and to each that is plugged in later,
// until the signal is aborted. `on.key` hears each key with the id of its
// instrument, `on.gone` the id of one that is unplugged, and `on.instruments`
// which are connected, at once and as they change. The browser asks the user the
// first time, and this rejects when either refuses.
export async function followInstruments(
  on: {
    key: (key: MidiKey, from: string) => void
    gone: (id: string) => void
    instruments: (instruments: MidiInstrument[]) => void
  },
  signal: AbortSignal,
): Promise<void> {
  const access = await navigator.requestMIDIAccess()
  if (signal.aborted) return
  const followed = new Set<MIDIInput>()
  const follow = () => {
    for (const input of connectedInputs(access)) {
      if (followed.has(input)) continue
      followed.add(input)
      input.addEventListener(
        'midimessage',
        (message) => {
          const key = keyIn(message)
          if (key) on.key(key, input.id)
        },
        { signal },
      )
      // One that another program holds stays shut, and is heard no worse for
      // being asked.
      input.open().catch(() => undefined)
    }
    on.instruments(instrumentsOf(access))
  }
  access.addEventListener(
    'statechange',
    ({ port }) => {
      if (port?.state === 'disconnected') on.gone(port.id)
      follow()
    },
    { signal },
  )
  follow()
}

// Listens to one instrument, or to every one connected with no `id`, until
// the signal is aborted. The browser asks the user the first time. Rejects
// when the user or the browser refuses, or when it is allowed too late.
// `on.gone` is called with those still connected when the last one listened
// to is unplugged, or the one that was played last. Settles with every
// instrument connected, how many of them are listened to, and the names of
// those that could not be opened.
export async function listenToMidi(
  id: string | undefined,
  on: {
    key: (key: MidiKey) => void
    gone: (left: MidiInstrument[]) => void
  },
  signal: AbortSignal,
): Promise<{
  instruments: MidiInstrument[]
  listening: number
  unopened: string[]
}> {
  const access = await navigator.requestMIDIAccess()
  signal.throwIfAborted()
  const inputs = connectedInputs(access).filter(
    (input) => id === undefined || input.id === id,
  )
  const instruments = instrumentsOf(access)
  if (inputs.length === 0) return { instruments, listening: 0, unopened: [] }
  const listening = new Set(inputs.map(({ id: input }) => input))
  let playedLast: string | undefined
  for (const input of inputs) {
    input.addEventListener(
      'midimessage',
      (message) => {
        const key = keyIn(message)
        if (!key) return
        playedLast = input.id
        on.key(key)
      },
      { signal },
    )
  }
  access.addEventListener(
    'statechange',
    ({ port }) => {
      if (port?.state !== 'disconnected' || !listening.delete(port.id)) return
      if (listening.size === 0 || port.id === playedLast) {
        on.gone(instrumentsOf(access))
      }
    },
    { signal },
  )
  // A port sends nothing until it is open, and one that another program holds
  // may not open.
  const opened = await Promise.allSettled(inputs.map((input) => input.open()))
  signal.throwIfAborted()
  const shut = inputs.filter((_, i) => opened[i]?.status === 'rejected')
  for (const { id: input } of shut) listening.delete(input)
  return {
    instruments,
    listening: listening.size,
    unopened: shut.map(nameOf),
  }
}
