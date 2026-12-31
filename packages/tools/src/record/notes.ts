// The notes of a take while they are put right by hand. Each change gives new
// notes and leaves the old ones as they were, which is what undo goes back to.
// One that changes nothing gives the very notes it was given.

import type { PlayedNote } from '@gakufu/core'

// A note with a name of its own, which stays with it through every change, so
// that what is selected still is after an undo.
export type TakeNote = PlayedNote & { id: number }

export type Edge = 'start' | 'end'

// The notes of a piano, which are more than any instrument here has.
export const PITCHES = { lowest: 21, highest: 108 }
// A note shorter than this can't be taken hold of, nor heard as a note.
export const SHORTEST_SECONDS = 0.03

function inOrder(notes: TakeNote[]): TakeNote[] {
  return notes.toSorted((a, b) => a.start - b.start || a.midi - b.midi)
}

function lastId(notes: TakeNote[]): number {
  return notes.reduce((last, { id }) => Math.max(last, id), 0)
}

// Heard notes, each given its name.
export function named(notes: PlayedNote[]): TakeNote[] {
  return notes
    .toSorted((a, b) => a.start - b.start || a.midi - b.midi)
    .map((note, index) => ({ ...note, id: index + 1 }))
}

// A note that somebody has put right is no longer a guess.
function sure({ isUnsure: _, ...note }: TakeNote): TakeNote {
  return note
}

// Moves some notes together, in semitones and seconds, as far as the first of
// them can go before it is at an end of the piano or of the take.
export function moved(
  notes: TakeNote[],
  ids: ReadonlySet<number>,
  by: { semitones: number; seconds: number },
): TakeNote[] {
  const chosen = notes.filter(({ id }) => ids.has(id))
  if (chosen.length === 0) return notes
  const pitches = chosen.map(({ midi }) => midi)
  const semitones = Math.min(
    PITCHES.highest - Math.max(...pitches),
    Math.max(PITCHES.lowest - Math.min(...pitches), by.semitones),
  )
  const first = Math.min(...chosen.map(({ start }) => start))
  const seconds = Math.max(-first, by.seconds)
  if (semitones === 0 && seconds === 0) return notes
  return inOrder(
    notes.map((note) =>
      ids.has(note.id)
        ? {
            ...sure(note),
            midi: note.midi + semitones,
            start: note.start + seconds,
            end: note.end + seconds,
          }
        : note,
    ),
  )
}

// The notes with some of them changed, in their order.
function withChanged(
  notes: TakeNote[],
  ids: ReadonlySet<number>,
  change: (note: TakeNote) => TakeNote[],
): TakeNote[] {
  const all = notes.flatMap((note) =>
    ids.has(note.id) ? change(note) : [note],
  )
  const isUnchanged =
    all.length === notes.length && all.every((note, at) => note === notes[at])
  return isUnchanged ? notes : inOrder(all)
}

// Moves one end of some notes, none of which gets shorter than a note can be.
export function stretched(
  notes: TakeNote[],
  ids: ReadonlySet<number>,
  edge: Edge,
  seconds: number,
): TakeNote[] {
  return withChanged(notes, ids, (note) => {
    if (edge === 'end') {
      const end = Math.max(note.start + SHORTEST_SECONDS, note.end + seconds)
      return [end === note.end ? note : { ...sure(note), end }]
    }
    const latest = note.end - SHORTEST_SECONDS
    const start = Math.max(0, Math.min(latest, note.start + seconds))
    return [start === note.start ? note : { ...sure(note), start }]
  })
}

// Cuts some notes in two at a time, or in the middle where the time is not
// inside one. The second half of each is new.
export function split(
  notes: TakeNote[],
  ids: ReadonlySet<number>,
  time: number,
): TakeNote[] {
  let id = lastId(notes)
  return withChanged(notes, ids, (note) => {
    if (note.end - note.start < 2 * SHORTEST_SECONDS) return [note]
    const isInside =
      time >= note.start + SHORTEST_SECONDS &&
      time <= note.end - SHORTEST_SECONDS
    const at = isInside ? time : (note.start + note.end) / 2
    id += 1
    return [
      { ...sure(note), end: at },
      { ...sure(note), start: at, id },
    ]
  })
}

// Makes one note of several, or of one and the next that starts after it, at
// the pitch of the longest.
export function joined(
  notes: TakeNote[],
  ids: ReadonlySet<number>,
): { notes: TakeNote[]; id: number } | undefined {
  const chosen = notes.filter(({ id }) => ids.has(id))
  const [first] = chosen
  if (!first) return undefined
  if (chosen.length === 1) {
    const next = notes.find(({ start }) => start > first.start)
    if (!next) return undefined
    chosen.push(next)
  }
  const longest = chosen.reduce((best, note) =>
    note.end - note.start > best.end - best.start ? note : best,
  )
  const whole = {
    ...sure(first),
    midi: longest.midi,
    end: Math.max(...chosen.map(({ end }) => end)),
  }
  const gone = new Set(chosen.map(({ id }) => id))
  const others = notes.filter(({ id }) => !gone.has(id))
  return { notes: inOrder([...others, whole]), id: whole.id }
}

export function without(
  notes: TakeNote[],
  ids: ReadonlySet<number>,
): TakeNote[] {
  return notes.filter(({ id }) => !ids.has(id))
}

export function withNote(
  notes: TakeNote[],
  note: PlayedNote,
): { notes: TakeNote[]; id: number } {
  const id = lastId(notes) + 1
  return { notes: inOrder([...notes, { ...note, id }]), id }
}

// Says of some notes that they are right as they are.
export function withSure(
  notes: TakeNote[],
  ids: ReadonlySet<number>,
): TakeNote[] {
  return withChanged(notes, ids, (note) => [note.isUnsure ? sure(note) : note])
}
