// Where the words of a voice are sung, and how long each syllable is held.

import type { Event, Lyric, StaffMeasure } from './model.ts'
import { midiNumber } from './pitch.ts'

function isTiedOn(event: Event): boolean {
  return event.notes.some(({ tieToNext }) => tieToNext)
}

// Whether every note of an event only goes on sounding from the event
// before, so that nothing new is sung at it.
function isTiedFrom(before: Event | undefined, event: Event): boolean {
  if (!before || event.notes.length === 0) return false
  const tied = before.notes.filter(({ tieToNext }) => tieToNext).map(midiNumber)
  return event.notes.every((note) => tied.includes(midiNumber(note)))
}

// Whether a syllable can be sung at an event, given the one before it in its
// voice: at every note that starts a sound, and at whatever has words
// already, as the rests of a lead sheet without its melody have. A note tied
// from the one before takes none.
export function isSungAt(before: Event | undefined, event: Event): boolean {
  return (
    event.lyrics !== undefined ||
    (event.notes.length > 0 && !isTiedFrom(before, event))
  )
}

// An event of one voice of a staff: its measure, and which of the voice's
// events there it is.
export type VoiceEvent = { measure: number; event: number }

// A place where a syllable can be sung, and whether a slur or tie joins it
// to the note before.
export type SungPlace = VoiceEvent & { isJoined: boolean }

// Where the words of a voice of a staff go, in order.
export function sungIn(measures: StaffMeasure[], voice: number): SungPlace[] {
  const places: SungPlace[] = []
  let before: Event | undefined
  let isInSlur = false
  let carries = false
  measures.forEach(({ voices }, measure) => {
    voices[voice]?.events.forEach((event, index) => {
      if (isSungAt(before, event)) {
        places.push({ measure, event: index, isJoined: carries })
      }
      if (event.slurEnd) isInSlur = false
      if (event.slurStart) isInSlur = true
      carries = event.notes.length > 0 && (isInSlur || isTiedOn(event))
      before = event
    })
  })
  return places
}

// A syllable that is sung on after its own note has sounded.
export type HeldSyllable = {
  lyric: Lyric
  from: VoiceEvent
  // The places after its own that it is held over.
  over: VoiceEvent[]
  // The last note it sounds on: the last it is held over, or one tied on
  // from there.
  to: VoiceEvent
}

function heldIn(measures: StaffMeasure[], voice: number): HeldSyllable[] {
  const held: HeldSyllable[] = []
  // The syllable of each verse that still sounds, and how many more places
  // it is held over.
  const sounding = new Map<number, { syllable: HeldSyllable; left: number }>()
  const end = (verse: number) => {
    const ended = sounding.get(verse)?.syllable
    if (ended && ended.to !== ended.from) held.push(ended)
    sounding.delete(verse)
  }
  let before: Event | undefined
  measures.forEach(({ voices }, measure) => {
    voices[voice]?.events.forEach((event, index) => {
      const at = { measure, event: index }
      if (isSungAt(before, event)) {
        for (const [verse, one] of sounding) {
          const isHeldHere =
            one.left > 0 &&
            !event.lyrics?.some((lyric) => lyric.verse === verse)
          if (!isHeldHere) {
            end(verse)
            continue
          }
          one.left -= 1
          one.syllable.over.push(at)
          one.syllable.to = at
        }
        for (const lyric of event.lyrics ?? []) {
          sounding.set(lyric.verse, {
            syllable: { lyric, from: at, over: [], to: at },
            left: lyric.heldOver ?? 0,
          })
        }
      } else if (event.notes.length === 0) {
        // A rest ends a sound, and a syllable that is held over more notes
        // is held across it.
        for (const [verse, { left }] of sounding) if (left === 0) end(verse)
      } else {
        for (const { syllable } of sounding.values()) syllable.to = at
      }
      before = event
    })
  })
  for (const verse of [...sounding.keys()]) end(verse)
  return held
}

// The held syllables of each voice of a staff's measures as they were last
// worked out. An edit to a staff gives it a new list of measures, so the
// list they were worked out from says whether they still hold.
const worked = new WeakMap<StaffMeasure[], Map<number, HeldSyllable[]>>()

// The syllables of a voice of a staff that are sung on after their own note:
// each held over as many of the places after it as it says and there are
// before the verse's next syllable, and through whatever is tied on.
export function heldSyllables(
  measures: StaffMeasure[],
  voice: number,
): HeldSyllable[] {
  const voices = worked.get(measures) ?? new Map<number, HeldSyllable[]>()
  worked.set(measures, voices)
  const held = voices.get(voice) ?? heldIn(measures, voice)
  voices.set(voice, held)
  return held
}
