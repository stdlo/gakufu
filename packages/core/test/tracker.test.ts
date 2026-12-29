import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  attackOf,
  clickDelay,
  withoutGaps,
  hearingRange,
  LineTracker,
  type HeardNote,
  type Hearing,
  type Part,
} from '../src/index.ts'

const RATE = 22050
const C5 = 72
const E5 = 76
const G5 = 79
const A5 = 81

function hertz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12)
}

type Tone = {
  // A MIDI number, or a function of the seconds since the tone began for
  // one whose pitch moves.
  midi: number | ((seconds: number) => number)
  start: number
  end: number
  // How loud each harmonic is, the fundamental first. With none given, a
  // fundamental with a little of the two harmonics over it.
  harmonics?: number[]
  // How loud the tone is over its length, when it is not steady.
  loudness?: (seconds: number) => number
}

// Sound of some seconds holding these tones, each faded in and out over a
// hundredth of a second.
function sound(seconds: number, tones: Tone[]): Float32Array {
  const samples = new Float32Array(Math.round(seconds * RATE))
  for (const tone of tones) {
    const { midi, start, end, harmonics = [1, 0.3, 0.1] } = tone
    let turn = 0
    for (let at = Math.round(start * RATE); at < end * RATE; at += 1) {
      const since = at / RATE - start
      const pitch = typeof midi === 'number' ? midi : midi(since)
      turn += (2 * Math.PI * hertz(pitch)) / RATE
      const fade = Math.min(1, since / 0.01, (end - at / RATE) / 0.01)
      const loudness = (tone.loudness?.(since) ?? 1) * fade * 0.2
      harmonics.forEach((share, index) => {
        samples[at] =
          (samples[at] ?? 0) + loudness * share * Math.sin(turn * (index + 1))
      })
    }
  }
  return samples
}

const SOPRANO: Hearing = {
  sampleRate: RATE,
  lowest: 72,
  highest: 98,
  attack: 'blown',
}
const GUITAR: Hearing = {
  sampleRate: RATE,
  lowest: 40,
  highest: 88,
  attack: 'struck',
}

// What is heard in a sound, by default by the range of a soprano recorder,
// with times to a hundredth of a second.
function heard(
  samples: Float32Array,
  piece = samples.length,
  hearing = SOPRANO,
): HeardNote[] {
  const tracker = new LineTracker(hearing)
  for (let at = 0; at < samples.length; at += piece) {
    tracker.hear(samples.subarray(at, at + piece))
  }
  const rounded = (time: number) => Math.round(time * 100) / 100
  return tracker.notes.map(({ midi, start, end }) => ({
    midi,
    start: rounded(start),
    end: rounded(end),
  }))
}

const THREE_NOTES = sound(2, [
  { midi: C5, start: 0.2, end: 0.6 },
  { midi: E5, start: 0.7, end: 1.1 },
  { midi: G5, start: 1.1, end: 1.6 },
])

describe('one line of notes is heard in sound', () => {
  test('each note at its pitch, from when it starts to when it stops', () => {
    assert.deepEqual(heard(THREE_NOTES), [
      { midi: C5, start: 0.2, end: 0.62 },
      { midi: E5, start: 0.7, end: 1.1 },
      { midi: G5, start: 1.1, end: 1.61 },
    ])
  })

  test('the same whether the sound comes whole or 128 samples at a time', () => {
    assert.deepEqual(heard(THREE_NOTES, 128), heard(THREE_NOTES))
  })

  test('a note still sounding is the last of the notes so far', () => {
    const cutOff = THREE_NOTES.subarray(0, Math.round(0.95 * RATE))
    assert.deepEqual(heard(cutOff), [
      { midi: C5, start: 0.2, end: 0.62 },
      { midi: E5, start: 0.7, end: 0.92 },
    ])
  })

  test('a pitch played again after a silence is two notes', () => {
    const twice = sound(1.5, [
      { midi: A5, start: 0.2, end: 0.6 },
      { midi: A5, start: 0.7, end: 1.2 },
    ])
    assert.deepEqual(heard(twice), [
      { midi: A5, start: 0.2, end: 0.62 },
      { midi: A5, start: 0.7, end: 1.22 },
    ])
  })

  test('silence and hiss hold no notes', () => {
    const hiss = new Float32Array(RATE)
    let seed = 1
    for (let at = 0; at < hiss.length; at += 1) {
      seed = (seed * 1103515245 + 12345) % 2147483648
      hiss[at] = (seed / 2147483648 - 0.5) * 0.1
    }
    assert.deepEqual(heard(hiss), [])
    assert.deepEqual(heard(new Float32Array(RATE)), [])
  })

  test('a click of noise on every beat, heard from the speakers, holds no notes', () => {
    const clicks = new Float32Array(2 * RATE)
    let seed = 11
    for (let beat = 0; beat < 4; beat += 1) {
      const from = Math.round((0.1 + beat * 0.5) * RATE)
      // A thirtieth of a second of noise that dies away.
      for (let at = 0; at < 0.03 * RATE; at += 1) {
        seed = (seed * 1103515245 + 12345) % 2147483648
        const noise = seed / 1073741824 - 1
        clicks[from + at] = 0.5 * noise * Math.exp(-at / (0.004 * RATE))
      }
    }
    assert.deepEqual(heard(clicks), [])
  })

  test('a note under the range is not taken for one inside it', () => {
    const low = sound(1, [{ midi: C5 - 12, start: 0.2, end: 0.8 }])
    assert.deepEqual(heard(low), [])
  })
})

describe('the faults of a pitch tracker are guarded against', () => {
  test('a soft note whose third harmonic is louder than its fundamental is not heard a twelfth high', () => {
    const soft = sound(1.5, [
      { midi: G5, start: 0.1, end: 0.6 },
      {
        midi: E5,
        start: 0.7,
        end: 1.3,
        harmonics: [0.25, 0.05, 1],
        loudness: () => 0.3,
      },
    ])
    assert.deepEqual(heard(soft), [
      { midi: G5, start: 0.09, end: 0.62 },
      { midi: E5, start: 0.7, end: 1.31 },
    ])
  })

  test('a note attacked sharp on an instrument tuned a third of a semitone sharp is heard at its own pitch', () => {
    // The attack is blown nearly a third of a semitone over the note,
    // which then settles: over A440's half-way line, but not over the
    // instrument's own.
    const attacked = (seconds: number) =>
      A5 + 0.33 + 0.3 * Math.exp(-seconds / 0.1)
    const sharp = sound(2.5, [
      { midi: C5 + 0.33, start: 0.1, end: 0.7 },
      { midi: attacked, start: 0.8, end: 2.2 },
    ])
    assert.deepEqual(heard(sharp), [
      { midi: C5, start: 0.1, end: 0.71 },
      { midi: A5, start: 0.8, end: 2.22 },
    ])
  })

  test('a held note that drifts most of the way to the next semitone and back is one note', () => {
    // Blown harder and then let fall, as a recorder's pitch follows the
    // breath.
    const drift = (seconds: number) =>
      E5 + 0.62 * Math.sin((Math.PI * seconds) / 1.5) ** 2
    const swell = sound(4, [
      { midi: C5, start: 0.1, end: 1 },
      { midi: G5, start: 1, end: 2 },
      { midi: drift, start: 2.1, end: 3.6 },
    ])
    assert.deepEqual(heard(swell), [
      { midi: C5, start: 0.1, end: 1 },
      { midi: G5, start: 1.01, end: 2.01 },
      { midi: E5, start: 2.1, end: 3.61 },
    ])
  })

  test('a semitone played two thirds as wide as it should be is still two notes', () => {
    const narrow = sound(2, [
      { midi: C5, start: 0.1, end: 0.6 },
      { midi: E5, start: 0.6, end: 1.1 },
      { midi: E5 + 0.65, start: 1.1, end: 1.6 },
    ])
    assert.deepEqual(
      heard(narrow).map(({ midi }) => midi),
      [C5, E5, 77],
    )
  })

  test('a wide vibrato is one note, though it says nothing of the tuning', () => {
    const vibrato = (seconds: number) =>
      E5 + 0.4 * Math.sin(2 * Math.PI * 5.5 * seconds)
    const wide = sound(2, [{ midi: vibrato, start: 0.1, end: 1.9 }])
    assert.deepEqual(heard(wide), [{ midi: E5, start: 0.1, end: 1.92 }])
  })

  test('a squeak over the range is no note, and none octaves under it', () => {
    for (const squeak of [99, 100, 103, 108]) {
      const samples = sound(1, [{ midi: squeak, start: 0.2, end: 0.8 }])
      assert.deepEqual(heard(samples), [], `MIDI ${squeak}`)
    }
  })

  test('the lowest and the highest note of the range are heard', () => {
    const ends = sound(1.5, [
      { midi: 72, start: 0.1, end: 0.6 },
      { midi: 98, start: 0.8, end: 1.3 },
    ])
    assert.deepEqual(
      heard(ends).map(({ midi }) => midi),
      [72, 98],
    )
  })

  test('a note the pitch is lost in for a moment is one note', () => {
    let seed = 7
    const held = sound(1.5, [{ midi: A5, start: 0.2, end: 1.2 }])
    // A burst of breath a fiftieth of a second long covers the note.
    for (let at = Math.round(0.7 * RATE); at < 0.72 * RATE; at += 1) {
      seed = (seed * 1103515245 + 12345) % 2147483648
      held[at] = (held[at] ?? 0) + (seed / 2147483648 - 0.5) * 1.5
    }
    assert.deepEqual(heard(held), [{ midi: A5, start: 0.2, end: 1.22 }])
  })
})

describe('the same pitch sounded again is another note', () => {
  // The same pitch four times, half a second apart.
  function fourTimes(tone: Omit<Tone, 'start' | 'end'>, gap: number) {
    return sound(
      2.3,
      [0.1, 0.6, 1.1, 1.6].map((start) => ({
        ...tone,
        start,
        end: start + 0.5 - gap,
      })),
    )
  }

  for (const gap of [0, 20, 40, 80]) {
    test(`when tongued with a gap of ${gap} milliseconds`, () => {
      const notes = heard(fourTimes({ midi: G5 }, gap / 1000))
      assert.deepEqual(
        notes.map(({ midi }) => midi),
        [G5, G5, G5, G5],
      )
      // Each starts within a frame or two of when it was tongued.
      notes.forEach(({ start }, index) => {
        assert.ok(Math.abs(start - (0.1 + index * 0.5)) <= 0.02, `${start}`)
      })
    })
  }

  test('when plucked while the string still rings', () => {
    const A3 = 57
    const plucked = fourTimes(
      {
        midi: A3,
        harmonics: [1, 0.6, 0.5, 0.3, 0.2],
        loudness: (seconds) => Math.exp(-seconds / 0.6),
      },
      0,
    )
    assert.deepEqual(
      heard(plucked, plucked.length, GUITAR).map(({ midi }) => midi),
      [A3, A3, A3, A3],
    )
  })

  test('but not when it is held and swells slowly', () => {
    const swell = sound(4, [
      {
        midi: G5,
        start: 0.1,
        end: 3.9,
        loudness: (seconds) =>
          0.15 + 0.85 * Math.sin((Math.PI * seconds) / 1.9) ** 2,
      },
    ])
    assert.deepEqual(
      heard(swell).map(({ midi }) => midi),
      [G5],
    )
  })

  test('nor when its vibrato takes the loudness down by half', () => {
    const wave = (seconds: number) => Math.sin(2 * Math.PI * 5.5 * seconds)
    const vibrato = sound(3, [
      {
        midi: (seconds) => G5 + 0.2 * wave(seconds),
        start: 0.1,
        end: 2.9,
        loudness: (seconds) => 0.75 + 0.25 * wave(seconds),
      },
    ])
    assert.deepEqual(
      heard(vibrato).map(({ midi }) => midi),
      [G5],
    )
  })
})

describe('the delay between the speakers and the microphone', () => {
  // A recording of three seconds at 48,000 samples a second, with a quiet
  // room and a burst of a hundredth of a second for each click heard.
  function recording(heardAt: number[]): Float32Array {
    const samples = new Float32Array(3 * 48000)
    let seed = 3
    for (let at = 0; at < samples.length; at += 1) {
      seed = (seed * 1103515245 + 12345) % 2147483648
      samples[at] = (seed / 2147483648 - 0.5) * 0.004
    }
    for (const time of heardAt) {
      for (
        let at = Math.round(time * 48000);
        at < (time + 0.01) * 48000;
        at += 1
      ) {
        samples[at] = 0.3 * Math.sin((2 * Math.PI * 1000 * at) / 48000 + 1)
      }
    }
    return samples
  }
  const PLAYED = [0.5, 1, 1.5, 2]

  test('is how long after each click was played it is heard', () => {
    const heardLate = recording([0.585, 1.085, 1.585, 2.085])
    const delay = clickDelay(heardLate, 48000, PLAYED)
    assert.ok(delay !== undefined)
    assert.equal(Math.round(delay * 1000), 85)
  })

  test('is the middle one when a click is heard at another time', () => {
    const oneOff = recording([0.585, 1.21, 1.585, 2.085])
    const delay = clickDelay(oneOff, 48000, PLAYED)
    assert.ok(delay !== undefined)
    assert.equal(Math.round(delay * 1000), 85)
  })

  test('is the same when a busy device hands over no samples for a while, since those count as silence', () => {
    const whole = recording([0.585, 1.085, 1.585, 2.085])
    const heard: Float32Array[] = []
    const hear = withoutGaps((samples) => heard.push(samples), 48000)
    for (let at = 0; at < whole.length; at += 128) {
      // A tenth of a second before the first click is never handed over.
      if (at >= 0.2 * 48000 && at < 0.3 * 48000) continue
      hear(whole.subarray(at, at + 128), at / 48000)
    }
    const counted = new Float32Array(whole.length)
    let filled = 0
    for (const samples of heard) {
      counted.set(samples, filled)
      filled += samples.length
    }
    assert.equal(filled, whole.length)
    const delay = clickDelay(counted, 48000, PLAYED)
    assert.ok(delay !== undefined)
    assert.equal(Math.round(delay * 1000), 85)
  })

  test('has no silence added between lots that follow each other, when whoever listens hands each on to a worker', () => {
    const lengths: number[] = []
    const hear = withoutGaps(({ length, buffer }) => {
      lengths.push(length)
      // Handing a lot to a worker leaves an empty one behind.
      assert.ok(buffer instanceof ArrayBuffer)
      buffer.transfer()
    }, 48000)
    hear(new Float32Array(128), 0)
    hear(new Float32Array(128), 128 / 48000)
    hear(new Float32Array(128), 256 / 48000)
    assert.deepEqual(lengths, [128, 128, 128])
  })

  test('is not known when the clicks are not heard, as with headphones on', () => {
    assert.equal(clickDelay(recording([]), 48000, PLAYED), undefined)
    assert.equal(clickDelay(recording([0.585]), 48000, PLAYED), undefined)
  })
})

describe('the notes a microphone listens for', () => {
  test("are those of the part's instrument", () => {
    const recorder: Part = { instrument: 'recorder', staves: [] }
    const alto: Part = {
      ...recorder,
      recorder: { size: 'alto', system: 'baroque' },
    }
    const guitar: Part = { instrument: 'guitar', staves: [] }
    const piano: Part = { instrument: 'piano', staves: [] }
    assert.deepEqual(hearingRange(recorder), { lowest: 72, highest: 98 })
    assert.deepEqual(hearingRange(alto), { lowest: 65, highest: 91 })
    assert.deepEqual(hearingRange(guitar), { lowest: 40, highest: 88 })
    assert.deepEqual(hearingRange({ ...guitar, capo: 2 }), {
      lowest: 42,
      highest: 88,
    })
    assert.deepEqual(hearingRange(piano), { lowest: 36, highest: 96 })
    assert.equal(attackOf(recorder), 'blown')
    assert.equal(attackOf(guitar), 'struck')
    assert.equal(attackOf(piano), 'struck')
  })
})
