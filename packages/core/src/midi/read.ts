// What a Standard MIDI File says, in its own ticks: the notes of each of its
// lines, and the tempos, time signatures, and keys they are played in.

import type { KeySignature, TimeSignature } from '../model.ts'

// Thrown when a file can't be imported. Its message is for the person who
// chose the file.
export class MidiError extends Error {}

export type MidiNote = { start: number; end: number; midi: number }

// A stretch of ticks that the sustain pedal is down for.
export type MidiPedal = { down: number; up: number }

// The notes of one channel in one track: as near as MIDI comes to an
// instrument, or a hand.
export type MidiLine = {
  // Which track it is in, and the name of that track.
  track: number
  name?: string
  channel: number
  // The General MIDI program, counted from 0.
  program?: number
  notes: MidiNote[]
  // Where its sustain pedal is down, if it ever is, in the order it goes
  // down.
  pedals?: MidiPedal[]
}

export type At<T> = T & { tick: number }

// Something found in the file that the notes below don't say, and how often.
export type Remark = {
  what: string
  outcome: 'dropped' | 'changed'
  count: number
  // Where it is first found.
  tick: number
}

export type MidiFile = {
  title?: string
  ticksPerQuarter: number
  lines: MidiLine[]
  tempos: At<{ microseconds: number }>[]
  times: At<TimeSignature>[]
  keys: At<KeySignature>[]
  remarks: Remark[]
}

// More than any real piece has: the longest piano works have some tens of
// thousands of notes.
const MOST_NOTES = 500_000

const DAMAGED = 'The MIDI file is damaged.'
const CUT_OFF = 'The MIDI file stops too early. It may have been cut off.'

class ByteReader {
  readonly #bytes: Uint8Array
  #at = 0

  constructor(bytes: Uint8Array) {
    this.#bytes = bytes
  }

  get isAtEnd(): boolean {
    return this.#at >= this.#bytes.length
  }

  peek(): number {
    const byte = this.#bytes[this.#at]
    if (byte === undefined) throw new MidiError(CUT_OFF)
    return byte
  }

  byte(): number {
    const byte = this.peek()
    this.#at += 1
    return byte
  }

  // A data byte of a channel's message, whose high bit is never set.
  dataByte(): number {
    const byte = this.byte()
    if (byte >= 0x80) throw new MidiError(DAMAGED)
    return byte
  }

  bytes(length: number): Uint8Array {
    if (length > this.#bytes.length - this.#at) throw new MidiError(CUT_OFF)
    this.#at += length
    return this.#bytes.subarray(this.#at - length, this.#at)
  }

  // A variable-length quantity: seven bits to a byte, the high bit set on
  // every byte but the last, and at most four bytes.
  quantity(): number {
    let value = 0
    for (let count = 0; count < 4; count += 1) {
      const byte = this.byte()
      value = value * 128 + (byte % 128)
      if (byte < 0x80) return value
    }
    throw new MidiError(DAMAGED)
  }
}

function toNumber(bytes: Uint8Array): number {
  return bytes.reduce((value, byte) => value * 256 + byte, 0)
}

// MIDI does not say how text is written. Most files hold UTF-8 or the older
// Windows encoding of Western Europe, and text in that is rarely valid UTF-8.
function toText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).trim()
  } catch {
    return new TextDecoder('windows-1252').decode(bytes).trim()
  }
}

type Header = { format: number; tracks: number; ticksPerQuarter: number }

function readHeader(bytes: Uint8Array): Header {
  const reader = new ByteReader(bytes)
  const format = toNumber(reader.bytes(2))
  const tracks = toNumber(reader.bytes(2))
  const division = toNumber(reader.bytes(2))
  if (format === 2) {
    throw new MidiError(
      'This MIDI file holds separate patterns (format 2) and not one piece. ' +
        'Save it as format 0 or 1 in the program it comes from.',
    )
  }
  if (division >= 0x8000) {
    throw new MidiError(
      'This MIDI file counts time in film frames (SMPTE) and not in beats, ' +
        'so its notes have no place in a measure.',
    )
  }
  if (format > 2 || division === 0) throw new MidiError(DAMAGED)
  return { format, tracks, ticksPerQuarter: division }
}

// The chunks of the file, each with its four-letter kind.
function readChunks(bytes: Uint8Array): { kind: string; data: Uint8Array }[] {
  const reader = new ByteReader(bytes)
  const chunks: ReturnType<typeof readChunks> = []
  while (!reader.isAtEnd) {
    const kind = String.fromCharCode(...reader.bytes(4))
    chunks.push({ kind, data: reader.bytes(toNumber(reader.bytes(4))) })
  }
  return chunks
}

export function isMidi(bytes: Uint8Array): boolean {
  return String.fromCharCode(...bytes.subarray(0, 4)) === 'MThd'
}

export function readMidi(bytes: Uint8Array): MidiFile {
  if (!isMidi(bytes)) throw new MidiError('This is not a MIDI file.')
  const [first, ...others] = readChunks(bytes)
  const header = readHeader(first?.data ?? new Uint8Array())
  // Chunks of other kinds are allowed, and mean nothing to us.
  const chunks = others.filter(({ kind }) => kind === 'MTrk')
  if (chunks.length < header.tracks) throw new MidiError(CUT_OFF)

  const file: MidiFile = {
    ticksPerQuarter: header.ticksPerQuarter,
    lines: [],
    tempos: [],
    times: [],
    keys: [],
    remarks: [],
  }
  // A channel keeps its program from one track to the next.
  const programs = new Map<number, number>()
  let notes = 0
  chunks.forEach(({ data }, index) => {
    const track = new TrackReader(file, programs, MOST_NOTES - notes)
    const { name, lines } = track.read(data)
    for (const line of lines) notes += line.notes.length
    // The first track's name is the piece's when no line goes by it.
    if (index === 0 && name && (header.format === 0 || lines.length === 0)) {
      file.title = name
    }
    const naming = name && header.format !== 0 ? { name } : {}
    for (const line of lines) {
      file.lines.push({ track: index, ...naming, ...line })
    }
  })
  for (const said of [file.tempos, file.times, file.keys]) {
    said.sort((a, b) => a.tick - b.tick)
  }
  return file
}

// The controller that is the sustain pedal, which is down from the middle
// of its range up.
const SUSTAIN_PEDAL = 64
const PEDAL_DOWN = 64

const META = {
  trackName: 0x03,
  lyric: 0x05,
  endOfTrack: 0x2f,
  tempo: 0x51,
  timeSignature: 0x58,
  keySignature: 0x59,
}

type TrackLine = Omit<MidiLine, 'track' | 'name'>

// Reads one track, adding what it says about the whole piece to the file.
class TrackReader {
  readonly #file: MidiFile
  readonly #programs: Map<number, number>
  readonly #lines = new Map<number, TrackLine>()
  // The notes still sounding, by channel and key, first struck first.
  readonly #sounding = new Map<number, MidiNote[]>()
  // Each channel's pedals, the last still down where its `up` is undefined.
  readonly #pedals = new Map<number, { down: number; up?: number }[]>()
  readonly #mostNotes: number
  #notes = 0
  #name: string | undefined
  #tick = 0

  constructor(
    file: MidiFile,
    programs: Map<number, number>,
    mostNotes: number,
  ) {
    this.#file = file
    this.#programs = programs
    this.#mostNotes = mostNotes
  }

  read(data: Uint8Array): { name: string | undefined; lines: TrackLine[] } {
    const reader = new ByteReader(data)
    let status = 0
    // A track with no end-of-track event ends where its data does.
    while (!reader.isAtEnd) {
      this.#tick += reader.quantity()
      const next = reader.peek()
      if (next === 0xff) {
        reader.byte()
        const kind = reader.byte()
        if (kind === META.endOfTrack) break
        this.#meta(kind, reader.bytes(reader.quantity()))
      } else if (next === 0xf0 || next === 0xf7) {
        // A message for one make of instrument.
        reader.byte()
        reader.bytes(reader.quantity())
      } else {
        // With running status, a message of the same kind as the one before
        // leaves its first byte out.
        if (next >= 0x80) status = reader.byte()
        if (status < 0x80 || status >= 0xf0) throw new MidiError(DAMAGED)
        this.#message(status, reader)
      }
    }
    this.#endUnended()
    const lines = [...this.#lines.values()].map((line) => {
      // A pedal the file never lifts is down to the end of its track.
      const pedals = (this.#pedals.get(line.channel) ?? [])
        .map(({ down, up = this.#tick }) => ({ down, up }))
        .filter(({ down, up }) => up > down)
      return {
        ...line,
        notes: line.notes.filter(({ start, end }) => end > start),
        ...(pedals.length > 0 && { pedals }),
      }
    })
    return { name: this.#name, lines }
  }

  #remark(what: string, outcome: Remark['outcome'], tick: number): void {
    const { remarks } = this.#file
    const known = remarks.find((remark) => remark.what === what)
    if (known) {
      known.count += 1
      known.tick = Math.min(known.tick, tick)
    } else {
      remarks.push({ what, outcome, count: 1, tick })
    }
  }

  #meta(kind: number, data: Uint8Array): void {
    const tick = this.#tick
    const [first = 0, second = 0] = data
    if (kind === META.trackName) {
      this.#name ??= toText(data) || undefined
    } else if (kind === META.lyric) {
      this.#remark('Lyrics', 'dropped', tick)
    } else if (kind === META.tempo) {
      this.#file.tempos.push({ tick, microseconds: toNumber(data) })
    } else if (kind === META.timeSignature) {
      this.#file.times.push({ tick, beats: first, beatType: 2 ** second })
    } else if (kind === META.keySignature) {
      // A signed byte: flats are negative.
      const fifths = first < 0x80 ? first : first - 0x100
      const mode = second === 1 ? 'minor' : 'major'
      this.#file.keys.push({ tick, fifths, mode })
    }
  }

  #message(status: number, reader: ByteReader): void {
    const channel = status % 16
    const kind = status - channel
    const first = reader.dataByte()
    if (kind === 0xc0) {
      this.#programs.set(channel, first)
      return
    }
    // The pressure on a channel, the other message of one byte.
    if (kind === 0xd0) return
    const second = reader.dataByte()
    const key = channel * 128 + first
    if (kind === 0x90 && second > 0) {
      this.#strike(channel, first)
    } else if (kind === 0x80 || kind === 0x90) {
      // Striking a key at no speed is letting it go.
      const note = this.#sounding.get(key)?.shift()
      if (!note) return
      note.end = this.#tick
      // MuseScore writes a note so when another staff sounds it too.
      if (note.end === note.start) {
        this.#remark('Notes with no length', 'dropped', note.start)
      }
    } else if (kind === 0xe0) {
      this.#remark('Pitch bends', 'dropped', this.#tick)
    } else if (kind === 0xb0 && first === SUSTAIN_PEDAL) {
      this.#pedal(channel, second >= PEDAL_DOWN)
    }
  }

  #pedal(channel: number, isDown: boolean): void {
    const pedals = this.#pedals.get(channel) ?? []
    this.#pedals.set(channel, pedals)
    const last = pedals.at(-1)
    const isHeld = last !== undefined && last.up === undefined
    if (isDown && !isHeld) pedals.push({ down: this.#tick })
    else if (!isDown && isHeld) last.up = this.#tick
  }

  #strike(channel: number, midi: number): void {
    this.#notes += 1
    if (this.#notes > this.#mostNotes) {
      throw new MidiError('The MIDI file has too many notes to import.')
    }
    const note = { start: this.#tick, end: this.#tick, midi }
    const line = this.#lines.get(channel)
    if (line) {
      line.notes.push(note)
    } else {
      const program = this.#programs.get(channel)
      this.#lines.set(channel, {
        channel,
        ...(program === undefined ? {} : { program }),
        notes: [note],
      })
    }
    const key = channel * 128 + midi
    const sounding = this.#sounding.get(key)
    if (sounding) sounding.push(note)
    else this.#sounding.set(key, [note])
  }

  #endUnended(): void {
    for (const note of [...this.#sounding.values()].flat()) {
      note.end = note.start + this.#file.ticksPerQuarter
      this.#remark(
        'Notes the file never ends, now a quarter note long',
        'changed',
        note.start,
      )
    }
  }
}
