// Writes soundfont files for the tests, from what each is to hold.

// What a zone sets: pairs of a generator's number, as the specification lists
// them, and its value. An instrument's zone ends with the sample it plays and
// a preset's with the instrument.
export type Zone = [generator: number, value: number][]

export type WrittenSample = {
  // The samples, or for an .sf3 the Ogg Vorbis file they were made into.
  data: Int16Array | Uint8Array
  loop?: { from: number; to: number }
  rate?: number
  key?: number
  correction?: number
  isInRom?: boolean
}

export type WrittenSoundfont = {
  name?: string
  presets: { name: string; bank?: number; program: number; zones: Zone[] }[]
  instruments: Zone[][]
  samples: WrittenSample[]
}

// A range of keys, or of how hard they are struck, as a zone gives it.
export function range(from: number, to: number): number {
  return from | (to << 8)
}

function joined(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const all = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}

function text(words: string, length = words.length): Uint8Array {
  const bytes = new Uint8Array(length)
  bytes.set(new TextEncoder().encode(words).subarray(0, length))
  return bytes
}

// Numbers of one, two, or four bytes, the lowest byte first.
function numbers(size: 1 | 2 | 4, ...values: number[]): Uint8Array {
  const view = new DataView(new ArrayBuffer(size * values.length))
  values.forEach((value, index) => {
    if (size === 1) view.setUint8(index, value)
    else if (size === 2) view.setUint16(index * size, value, true)
    else view.setUint32(index * size, value, true)
  })
  return new Uint8Array(view.buffer)
}

export function chunk(name: string, ...parts: Uint8Array[]): Uint8Array {
  const data = joined(parts)
  return joined([
    text(name),
    numbers(4, data.length),
    data,
    new Uint8Array(data.length % 2),
  ])
}

// The two tables of a list of zones, and which zone each owner's start at.
function zoneTables(owners: Zone[][]) {
  const bags: Uint8Array[] = []
  const generators: Uint8Array[] = []
  const starts = owners.map((zones) => {
    const start = bags.length
    for (const zone of zones) {
      bags.push(numbers(2, generators.length, 0))
      for (const pair of zone) generators.push(numbers(2, ...pair))
    }
    return start
  })
  starts.push(bags.length)
  bags.push(numbers(2, generators.length, 0))
  generators.push(numbers(2, 0, 0))
  return { starts, bags, generators }
}

// Forty-six samples of silence follow each recording, as the specification
// asks.
const SILENCE = 46

function sampleTables(samples: WrittenSample[]) {
  const data: Uint8Array[] = []
  const headers: Uint8Array[] = []
  let at = 0
  samples.forEach((sample, index) => {
    const { rate = 22050, key = 60, correction = 0, isInRom = false } = sample
    const isCompressed = sample.data instanceof Uint8Array
    const { length } = sample.data
    const loop = sample.loop ?? { from: 0, to: 0 }
    // An .sf3 counts a loop from the start of its own recording.
    const base = isCompressed ? 0 : at
    headers.push(
      text(`Sample ${index + 1}`, 20),
      numbers(4, at, at + length, base + loop.from, base + loop.to, rate),
      numbers(1, key, correction),
      numbers(2, 0, 1 | (isCompressed ? 0x10 : 0) | (isInRom ? 0x8000 : 0)),
    )
    if (sample.data instanceof Uint8Array) {
      data.push(sample.data)
      at += length
    } else {
      data.push(numbers(2, ...sample.data), new Uint8Array(SILENCE * 2))
      at += length + SILENCE
    }
  })
  headers.push(text('EOS', 46))
  return { data, headers }
}

// The bytes of a soundfont file.
export function soundfontBytes(
  written: WrittenSoundfont,
): Uint8Array<ArrayBuffer> {
  const { name = '', presets, instruments, samples } = written
  const presetZones = zoneTables(presets.map(({ zones }) => zones))
  const instrumentZones = zoneTables(instruments)
  const { data, headers } = sampleTables(samples)
  const isCompressed = samples.some(({ data }) => data instanceof Uint8Array)
  const presetHeaders = [...presets, { name: 'EOP', bank: 0, program: 0 }].map(
    ({ name, bank = 0, program }, index) =>
      joined([
        text(name, 20),
        numbers(2, program, bank, presetZones.starts[index] ?? 0),
        new Uint8Array(12),
      ]),
  )
  const instrumentHeaders = instrumentZones.starts.map((start, index) =>
    joined([text(`Instrument ${index + 1}`, 20), numbers(2, start)]),
  )
  return joined([
    chunk(
      'RIFF',
      text('sfbk'),
      chunk(
        'LIST',
        text('INFO'),
        chunk('ifil', numbers(2, isCompressed ? 3 : 2, 4)),
        // A name ends with a zero, or with two to make its length even.
        ...(name
          ? [chunk('INAM', text(name, name.length + 2 - (name.length % 2)))]
          : []),
      ),
      chunk('LIST', text('sdta'), chunk('smpl', ...data)),
      chunk(
        'LIST',
        text('pdta'),
        chunk('phdr', ...presetHeaders),
        chunk('pbag', ...presetZones.bags),
        chunk('pmod', new Uint8Array(10)),
        chunk('pgen', ...presetZones.generators),
        chunk('inst', ...instrumentHeaders),
        chunk('ibag', ...instrumentZones.bags),
        chunk('imod', new Uint8Array(10)),
        chunk('igen', ...instrumentZones.generators),
        chunk('shdr', ...headers),
      ),
    ),
  ])
}
