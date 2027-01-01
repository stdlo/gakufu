// A song as it is played from first to last: when each of its chords is on, and
// what is struck in them. The measures are a guess, the same that a lead sheet
// of the song is written in.

import { isStringOfTab, withPlainSigns } from '@gakufu/core/chordText'
import {
  struckIn,
  strumsOver,
  timeSheet,
  type StrumRhythm,
} from '@gakufu/core/chordTiming'
import {
  beatOf,
  DEFAULT_TEMPO,
  durationTicks,
  measureTicks,
  TICKS_PER_QUARTER,
  ticksPerSecond,
  type ClickBeat,
} from '@gakufu/core'
import { LEAST, MOST } from './checked.ts'
import { chordsOf } from './chords.ts'
import { sectionsPlayed } from './sections.ts'
import { checkSize, rhythmOf, sheetLines } from './sheetLines.ts'
import {
  SongError,
  type ChordPlace,
  type Line,
  type Section,
  type Song,
} from './song.ts'
import {
  quarterTempoIn,
  strumFor,
  timeOf,
  type Stroke,
  type StrumPattern,
} from './strum.ts'
import { createTeller } from './told.ts'

// Every time is in seconds from the start of the song, at its own tempo.
export type PlayedChord = {
  // Where it is written, and the section it is played in, which is another one
  // where that is only named again.
  place: ChordPlace
  section: number
  name: string
  start: number
  end: number
}

// What is struck: any stroke but one that rings on and one that stops.
export type Struck = Exclude<Stroke, object | 'ring' | 'rest'>

export type PlayedStroke = {
  stroke: Struck
  // The chord it is struck in, by its number among those played.
  chord: number
  start: number
  end: number
}

export type PlayedSong = {
  chords: PlayedChord[]
  strokes: PlayedStroke[]
  length: number
}

// More measures than this are over an hour of music. One longer than 4/4 counts
// as the more of those it lasts.
const MOST_MEASURES = 2000
const WHOLE_NOTE = 4 * TICKS_PER_QUARTER

function perSecondIn(song: Song, pattern: StrumPattern | undefined): number {
  return ticksPerSecond(quarterTempoIn(song, pattern) ?? DEFAULT_TEMPO)
}

// The places of a line's chords as they are played.
function placesIn(line: Line, section: number, index: number): ChordPlace[] {
  const places = chordsOf(line).map((_, chord) => ({
    section,
    line: index,
    chord,
  }))
  const times = 'times' in line ? (line.times ?? 1) : 1
  return Array.from({ length: times }, () => places).flat()
}

// The chords of a section, once through, and its length, in ticks.
function timedSection(
  song: Song,
  played: Section,
): {
  chords: { start: number; name: string; place: ChordPlace }[]
  ticks: number
} {
  const written = song.sections.indexOf(played)
  const { chords, ticks } = timeSheet(
    // Whoever plays it is not told of what isn't played.
    played.lines.flatMap((line) => sheetLines(line, createTeller())),
    timeOf(song),
  )
  const places = played.lines.flatMap((line, index) =>
    placesIn(line, written, index),
  )
  return {
    ticks,
    chords: chords.flatMap(({ start, name, number }) => {
      const place = places[number]
      return place ? [{ start, name, place }] : []
    }),
  }
}

function strumRhythm(pattern: StrumPattern): StrumRhythm<Struck | 'rest'> {
  return rhythmOf(pattern, (stroke) =>
    // What is not known to be struck is let ring.
    typeof stroke === 'object' || stroke === 'ring' ? 'ringing' : stroke,
  )
}

// A section, once through, from one tick of the song to another.
type Stretch = {
  rhythm: StrumRhythm<Struck | 'rest'> | undefined
  start: number
  end: number
  secondsAt: (tick: number) => number
}

// When everything of a song is played, or a `SongError` for one whose repeats
// make it longer than anybody plays.
export function playSong(song: Song): PlayedSong {
  checkSize(song)
  const time = timeOf(song)
  const most = MOST_MEASURES * Math.min(measureTicks(time), WHOLE_NOTE)
  const stretches: Stretch[] = []
  const ticked: { start: number; index: number }[] = []
  const chords: PlayedChord[] = []
  let ticks = 0
  let length = 0
  const played = sectionsPlayed(song)
  for (const [index, section] of song.sections.entries()) {
    const timed = timedSection(song, played[index] ?? section)
    // However often nothing is played, it takes no time.
    if (timed.ticks === 0) continue
    const { times = 1 } = section
    if (ticks + timed.ticks * times > most) {
      throw new SongError('This song is too long to play.')
    }
    const pattern = strumFor(song, section)
    const perSecond = perSecondIn(song, pattern)
    const rhythm = pattern && strumRhythm(pattern)
    for (let round = 0; round < times; round += 1) {
      const [start, startsAt] = [ticks, length]
      const secondsAt = (tick: number) => startsAt + (tick - start) / perSecond
      ticks += timed.ticks
      length = secondsAt(ticks)
      stretches.push({ rhythm, start, end: ticks, secondsAt })
      for (const { start: at, name, place } of timed.chords) {
        const on = secondsAt(start + at)
        const before = chords.at(-1)
        if (before) before.end = on
        ticked.push({ start: start + at, index: chords.length })
        chords.push({ place, section: index, name, start: on, end: length })
      }
    }
  }
  const last = chords.at(-1)
  if (last) last.end = length

  const isStrummed = (song.strums ?? []).length > 0
  const strokes = stretches.flatMap(
    ({ rhythm, start, end, secondsAt }): PlayedStroke[] => {
      if (!rhythm) return []
      return strumsOver(rhythm, { start, end }, time).flatMap((strum) => {
        const { step: stroke } = strum
        if (stroke === 'rest') return []
        return struckIn(strum, ticked).map((struck) => ({
          stroke,
          chord: struck.chord.index,
          start: secondsAt(struck.start),
          end: secondsAt(struck.end),
        }))
      })
    },
  )
  return {
    chords,
    // Without a pattern each chord is struck once, as it comes on.
    strokes: isStrummed
      ? strokes
      : chords.map(({ start, end }, chord) => ({
          stroke: 'down',
          chord,
          start,
          end,
        })),
    length,
  }
}

// How often a pattern that is heard by itself is played, so that its end is
// heard to lead to its start.
const ROUNDS = 2

export type PlayedPattern = {
  strokes: Omit<PlayedStroke, 'chord'>[]
  beats: ClickBeat[]
  secondsInStep: number
  length: number
}

// A strum pattern by itself, at the tempo the song is played in with it, and
// the beats it is played to.
export function playPattern(song: Song, pattern: StrumPattern): PlayedPattern {
  const time = timeOf(song)
  const perSecond = perSecondIn(song, pattern)
  const { steps, ticks } = strumRhythm(pattern)
  const secondsInStep = ticks / perSecond
  const round = secondsInStep * steps.length
  const length = round * ROUNDS
  const done = Array.from({ length: ROUNDS }, () => steps)
    .flat()
    .flatMap((step, index) =>
      step === 'ringing' ? [] : [{ step, start: index * secondsInStep }],
    )
  const strokes = done.flatMap(({ step: stroke, start }, index) =>
    stroke === 'rest'
      ? []
      : [{ stroke, start, end: done[index + 1]?.start ?? length }],
  )
  const beat = durationTicks(beatOf(time))
  const beatsInMeasure = measureTicks(time) / beat
  const inRound = Array.from(
    { length: Math.ceil((steps.length * ticks) / beat) },
    (_, index) => index,
  )
  const beats = Array.from({ length: ROUNDS }, (_, number) =>
    inRound.map((index) => ({
      time: number * round + (index * beat) / perSecond,
      isDownbeat: index % beatsInMeasure === 0,
    })),
  ).flat()
  return { strokes, beats, secondsInStep, length }
}

// A measure of beats before a section, for whoever plays along to come in
// after. They are below zero, which is where the section starts.
export function countIn(song: Song, section: number): ClickBeat[] {
  const time = timeOf(song)
  const perSecond = perSecondIn(
    song,
    strumFor(song, song.sections[section] ?? {}),
  )
  const whole = measureTicks(time)
  const beat = durationTicks(beatOf(time))
  return Array.from({ length: whole / beat }, (_, index) => ({
    time: (index * beat - whole) / perSecond,
    isDownbeat: index === 0,
  }))
}

// How many measures a riff of tab takes that has no chords over it: one between
// two bar lines of its first strings, and one for a row with none.
function measuresOfRiff(text: string): number {
  const rows = text
    .split('\n')
    .map((line) => withPlainSigns(line))
    .filter(
      (line, index, lines) =>
        isStringOfTab(line) && !isStringOfTab(lines[index - 1] ?? ''),
    )
  return rows.reduce((sum, row) => {
    const cells = row.split('|').filter((cell) => /--/.test(cell))
    return sum + Math.max(1, cells.length)
  }, 0)
}

function secondsOfRiffs(song: Song): number {
  const whole = measureTicks(timeOf(song))
  const played = sectionsPlayed(song)
  return song.sections.reduce((sum, section, index) => {
    const measures = (played[index] ?? section).lines
      .filter((line) => line.kind === 'riff')
      .filter((riff) => chordsOf(riff).length === 0)
      .reduce((count, { text }) => count + measuresOfRiff(text), 0)
    if (measures === 0) return sum
    const perSecond = perSecondIn(song, strumFor(song, section))
    return sum + ((measures * whole) / perSecond) * (section.times ?? 1)
  }, 0)
}

// How many seconds a song takes to play: what it says, or else a guess from its
// tempo and its measures, its riffs among them.
export function secondsToPlay(song: Song): number {
  if (song.duration !== undefined) return song.duration
  try {
    const seconds = Math.round(playSong(song).length + secondsOfRiffs(song))
    return Math.min(Math.max(seconds, LEAST.duration), MOST.duration)
  } catch (error) {
    if (error instanceof SongError) return MOST.duration
    throw error
  }
}
