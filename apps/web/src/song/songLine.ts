// The changes to a song that are asked for by a number: in Find, and in the
// sheet about the song.

import {
  HIGHEST_CAPO,
  transposeSong,
  withCapo,
  withFields,
  type Song,
  type Told,
} from '@gakufu/song'

export type Changed = { song: Song; told: Told[] }

// What a number does to a song, in words, or why it does nothing.
export type Read = { says: string; change?: (song: Song) => Changed }

export type Asked = {
  // The word it is typed by.
  typed: string
  title: string
  // What Find finds it by besides.
  words: string
  ask: string
  read: (answer: string, song: Song) => Read
}

const FURTHEST = 11
const FASTEST = 400

const AS_IT_IS: Read = { says: 'That is how it is already.' }

// A whole number, which “none” and “off” are 0 for.
function numberIn(answer: string): number | undefined {
  const typed = answer.trim().toLowerCase()
  if (typed === 'none' || typed === 'off') return 0
  return /^[+-]?\d+$/.test(typed) ? Number(typed) : undefined
}

export function inSemitones(semitones: number): string {
  const count = Math.abs(semitones)
  const direction = semitones > 0 ? 'up' : 'down'
  return `${direction} ${count === 1 ? 'a semitone' : `${count} semitones`}`
}

export const TRANSPOSE: Asked = {
  typed: 'transpose',
  title: 'Transpose',
  words: 'key semitones half steps',
  ask: 'Semitones, as 2 or -3',
  read(answer) {
    const semitones = numberIn(answer)
    if (semitones === undefined || Math.abs(semitones) > FURTHEST) {
      return {
        says: `Type how many semitones, from -${FURTHEST} to ${FURTHEST}.`,
      }
    }
    if (semitones === 0) return AS_IT_IS
    return {
      says: `Transpose ${inSemitones(semitones)}`,
      change: (song) => transposeSong(song, semitones),
    }
  },
}

export const CAPO: Asked = {
  typed: 'capo',
  title: 'Capo',
  words: 'fret',
  ask: 'Fret, or 0 for none',
  read(answer, { capo: now = 0 }) {
    const fret = numberIn(answer)
    if (fret === undefined || fret < 0 || fret > HIGHEST_CAPO) {
      return { says: `Type a fret from 1 to ${HIGHEST_CAPO}, or 0 for none.` }
    }
    if (fret === now) return AS_IT_IS
    return {
      says:
        fret === 0
          ? 'No capo, in the same key'
          : `Capo ${fret}, in the same key`,
      change: (song) => withCapo(song, fret, 'sound'),
    }
  },
}

export const TEMPO: Asked = {
  typed: 'tempo',
  title: 'Tempo',
  words: 'speed bpm beats',
  ask: 'Beats a minute, or 0 for none',
  read(answer, { tempo: now = 0, strums = [] }) {
    const tempo = numberIn(answer)
    if (tempo === undefined || tempo < 0 || tempo > FASTEST) {
      return { says: `Type beats a minute, up to ${FASTEST}, or 0 for none.` }
    }
    // A pattern from a tab's page may have a tempo of its own, which would be
    // played in place of this one.
    const haveOwn = strums.some((pattern) => pattern.tempo !== undefined)
    if (tempo === now && !haveOwn) return AS_IT_IS
    return {
      says: tempo === 0 ? 'No tempo' : `Tempo ${tempo}`,
      change: (song) => ({
        song: withFields(song, {
          tempo: tempo || undefined,
          strums: song.strums?.map(({ tempo: _, ...pattern }) => pattern),
        }),
        told: [],
      }),
    }
  },
}

export const ASKED = [TRANSPOSE, CAPO, TEMPO]

const ASKS = 'Play, print, “capo 2”, or anything else.'

// What Enter would do with a line typed for a song, and whether the line is a
// change with something after its word, which no command is then found by.
export function readSongLine(
  text: string,
  song: Song,
): Read & { isWhole: boolean } {
  const [word = '', ...answer] = text.trim().split(/\s+/)
  const asked = ASKED.find(({ typed }) => typed === word.toLowerCase())
  if (asked) {
    const isWhole = /\s/.test(text.trimStart())
    return { ...asked.read(answer.join(' '), song), isWhole }
  }
  const says = word ? `Nothing is called “${text.trim()}”.` : ASKS
  return { says, isWhole: false }
}
