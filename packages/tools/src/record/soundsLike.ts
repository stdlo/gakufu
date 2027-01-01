// Tells strings that are struck or plucked from a voice, a whistle, or a wind
// instrument, by two things that hold whatever the music is: strings may sound
// several notes at once, in which one line of notes is hardly found, and a
// string is loudest as it is struck, where whoever blows or sings swells.

import type { Range } from '@gakufu/core'
import { hearLine } from './hearLine.ts'
import { FRAME_SECONDS, loudness } from './loudness.ts'

// What a recording sounds like, where that is plain.
export type Likeness = 'strings' | 'breath' | 'unclear'

// So much from the start of a recording is enough to tell by.
const LISTENED_SECONDS = 30
// From a low voice to a high whistle.
const ANY_LINE: Range = { lowest: 40, highest: 108 }
// Softer than this share of the loudest moments is the room or a note's end.
const SOUNDING_SHARE = 0.1
// A knock is louder than any note, so of the moments this share is left out.
const KNOCKS_SHARE = 0.02
// A microphone in a quiet room hands over less than this.
const ROOM_LOUDNESS = 0.005
// Fewer notes than this, or less sound, tell nothing.
const FEWEST_NOTES = 4
const LEAST_SECONDS = 1
// The shares below are measured in thirty sounds, recorded and made: chords,
// slow lines, and quick ones on guitars and a piano, and whistles, flutes,
// recorders, and voices. One line of notes was found in under half of the time
// that chords sounded, and in over two thirds of the time of a line.
const IN_A_LINE = 0.6
// Where hardly a line is found and half of the moments are louder than this
// share of the loudest, it is a steady noise. Chords had two thirds at most.
const STEADY_SHARE = 0.8
// A note of a string was loudest this soon after it started,
const STRUCK_SECONDS = 0.1
// which more than four in five notes of a string were, and under two in three
// that were blown or sung.
const STRUCK_SHARE = 0.75
const BLOWN_SHARE = 0.65
// A tracker hears a note a little after it has started.
const EARLIER_SECONDS = 0.03
// The pitch and the loudness of a shorter note are too few moments to go by.
const SHORTEST_SECONDS = 0.15

export function soundsLike(
  samples: Float32Array,
  sampleRate: number,
): Likeness {
  const heard = samples.subarray(0, LISTENED_SECONDS * sampleRate)
  const loud = loudness(heard, sampleRate)
  const byLoudness = loud.toSorted()
  const loudnessAt = (share: number) =>
    byLoudness[Math.floor(loud.length * share)] ?? 0
  const loudest = loudnessAt(1 - KNOCKS_SHARE)
  if (loudest < ROOM_LOUDNESS) return 'unclear'
  const notes = hearLine(heard, sampleRate, ANY_LINE)
  const sounding = [...loud.keys()].filter(
    (frame) => (loud[frame] ?? 0) > SOUNDING_SHARE * loudest,
  )
  if (sounding.length * FRAME_SECONDS < LEAST_SECONDS) return 'unclear'
  const inLine = sounding.filter((frame) => {
    const time = frame * FRAME_SECONDS
    return notes.some(({ start, end }) => start <= time && time <= end)
  })
  if (inLine.length < IN_A_LINE * sounding.length) {
    return loudnessAt(0.5) > STEADY_SHARE * loudest ? 'unclear' : 'strings'
  }
  const whole = notes.filter(
    ({ start, end }) => end - start >= SHORTEST_SECONDS,
  )
  if (whole.length < FEWEST_NOTES) return 'unclear'
  const struck = whole.filter(({ start, end }) => {
    const first = Math.max(
      0,
      Math.round((start - EARLIER_SECONDS) / FRAME_SECONDS),
    )
    const note = loud.subarray(first, Math.round(end / FRAME_SECONDS))
    return note.indexOf(Math.max(...note)) * FRAME_SECONDS <= STRUCK_SECONDS
  })
  const share = struck.length / whole.length
  if (share >= STRUCK_SHARE) return 'strings'
  return share <= BLOWN_SHARE ? 'breath' : 'unclear'
}
