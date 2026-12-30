// One riff of a song as a score for guitar, read as any tab is.

import {
  isStringOfTab,
  nameOfKey,
  STANDARD_GUITAR_TUNING,
  withPlainSigns,
} from '@gakufu/core/chordText'
import type { ImportReport, Score } from '@gakufu/core'
import { importGuitarText } from '@gakufu/core/guitarText'
import { chordTones } from '@gakufu/theory'
import { stringNames } from '../key.ts'
import { orSongError } from '../refusals.ts'
import { SongError, type Song } from '../song.ts'

// The rows of strings in a tab, each as the numbers of its first line and of
// the one after its last.
function rowsOf(lines: string[]): { from: number; to: number }[] {
  const areStrings = lines.map((line) => isStringOfTab(withPlainSigns(line)))
  return areStrings.flatMap((isString, from) => {
    if (!isString || areStrings[from - 1]) return []
    const end = areStrings.indexOf(false, from)
    return [{ from, to: end === -1 ? lines.length : end }]
  })
}

// A tab is read from this many strings on.
const FEWEST_STRINGS = 4

const NAME = /^(\s*)([A-Ga-g][#b]?)/

// A few strings of a row with the others of the guitar above and under them,
// which are not played. A riff often shows only those it is on, by their names.
function withAllStrings(strings: string[], names: string[]): string[] {
  const [first = ''] = strings
  const named = strings.map((line) => NAME.exec(line)?.[2] ?? '')
  const isAt = (over: number) =>
    named.every((name, at) => name.toUpperCase() === names[over + at])
  const places = names.map((_, over) => over).filter(isAt)
  // An “E” alone is the low string, and an “e” the high one.
  const over = named.join() === 'E' ? places.at(-1) : places[0]
  if (over === undefined) {
    throw new SongError(
      'This riff has too few strings, and no names that say which.',
    )
  }
  const silent = (name: string) =>
    name + first.replace(NAME, '').replaceAll(/[^|\s]/g, '-')
  return [
    ...names.slice(0, over).map(silent),
    ...strings,
    ...names.slice(over + strings.length).map(silent),
  ]
}

// The tab of a riff with enough strings in every row to be read.
function tabOf(text: string, tuning: number[]): string {
  const lines = text.split('\n')
  const names = stringNames(tuning).split(' ').toReversed()
  let end = 0
  const whole = rowsOf(lines).flatMap(({ from, to }) => {
    const strings = lines.slice(from, to)
    const before = lines.slice(end, from)
    end = to
    return strings.length < FEWEST_STRINGS
      ? [...before, ...withAllStrings(strings, names)]
      : [...before, ...strings]
  })
  return [...whole, ...lines.slice(end)].join('\n')
}

// How many strings the first row of a tab has.
function stringsIn(text: string): number {
  const [first] = rowsOf(text.split('\n'))
  return first ? first.to - first.from : 0
}

// The riff at a line of a section, tuned and with the capo as the song has it.
export function scoreFromRiff(
  song: Song,
  place: { section: number; line: number },
  id: string,
): { score: Score; report: ImportReport } {
  const section = song.sections[place.section]
  const line = section?.lines[place.line]
  if (line?.kind !== 'riff') {
    throw new SongError('No riff of tab at this place of the song.')
  }
  const { capo = 0, key, title, artist } = song
  const { tuning = STANDARD_GUITAR_TUNING } = song
  const tab = tabOf(line.text, tuning)
  const isOfAllStrings = stringsIn(tab) === tuning.length
  const { score, report } = orSongError(() =>
    importGuitarText(tab, id, chordTones, {
      capo,
      key: key && nameOfKey(key),
      tuning: isOfAllStrings ? stringNames(tuning) : undefined,
    }),
  )
  return {
    score: {
      ...score,
      title: [title, section?.name].filter(Boolean).join(': '),
      ...(artist && { composer: artist }),
    },
    report,
  }
}
