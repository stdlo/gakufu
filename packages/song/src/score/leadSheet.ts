// A song as a lead sheet: its words and chord names in measures over rests,
// where a melody is to be written, and slashes under them where the song says
// in what rhythm it is strummed. The measures are a guess, as those of any
// chord sheet are.

import { isNoChord, STANDARD_GUITAR_TUNING } from '@gakufu/core/chordText'
import type { StrumRhythm } from '@gakufu/core/chordTiming'
import { writeLeadSheet, type Step, type Stretch } from '@gakufu/core/leadSheet'
import type { ImportReport, Score } from '@gakufu/core'
import { chordTones, usualShape, type Guitar } from '@gakufu/theory'
import { chordNames } from '../chords.ts'
import { orSongError } from '../refusals.ts'
import { sectionsPlayed } from '../sections.ts'
import { checkSize, rhythmOf, sheetLines } from '../sheetLines.ts'
import type { Song } from '../song.ts'
import {
  strumFor,
  tempoIn,
  timeOf,
  type Stroke,
  type StrumPattern,
} from '../strum.ts'
import { createTeller, type Teller } from '../told.ts'

const STEPS: Record<Exclude<Stroke, object>, Step | 'ringing'> = {
  down: 'struck',
  downAccented: 'accented',
  up: 'struck',
  upAccented: 'accented',
  // The score has no sign for a strum on damped strings.
  downMuted: 'stopped',
  upMuted: 'stopped',
  muted: 'stopped',
  ring: 'ringing',
  rest: 'stopped',
}

function strumRhythm(
  pattern: StrumPattern,
  { tell }: Teller,
): StrumRhythm<Step> {
  return rhythmOf(pattern, (stroke) => {
    if (typeof stroke === 'object') {
      tell('Strokes of the strum pattern that are not known')
      return 'ringing'
    }
    if (/muted/i.test(stroke)) tell('Strums on damped strings, left silent')
    return STEPS[stroke]
  })
}

// Tells of the chords that a slash plays in another way than the song does: in
// their usual shape for one of the song's own, or not at all.
function tellOfShapes(song: Song, guitar: Guitar, { tell }: Teller): void {
  const { shapes = [] } = song
  const names = chordNames(song).filter((name) => !isNoChord(name))
  const usual = new Map(names.map((name) => [name, usualShape(name, guitar)]))
  const others = shapes.filter(({ name, frets }) => {
    const shape = usual.get(name)
    return (
      shape &&
      frets.some((fret, string) => fret !== (shape.frets[string] ?? null))
    )
  })
  if (others.length > 0) {
    const named = others.map(({ name }) => name).join(', ')
    tell(`The song’s own chord shapes, played in the usual ones: ${named}`)
  }
  const silent = names.filter((name) => usual.get(name) === undefined)
  if (silent.length > 0) {
    tell(`Chords with no known shape, silent: ${silent.join(', ')}`)
  }
}

export function leadSheetFromSong(
  song: Song,
  id: string,
): { score: Score; report: ImportReport } {
  const { title, artist, key, capo = 0, sections, strums = [] } = song
  const { tuning = STANDARD_GUITAR_TUNING } = song
  const guitar = { tuning: [...tuning], capo }
  checkSize(song)
  const teller = createTeller()
  const rhythms = new Map(
    strums.map((pattern) => [pattern, strumRhythm(pattern, teller)]),
  )
  if (strums.length > 0) {
    teller.tell('Which way each strum goes, down or up')
    tellOfShapes(song, guitar, teller)
  }
  const played = sectionsPlayed(song)
  const stretches = sections.flatMap((section, index): Stretch[] => {
    const lines = (played[index] ?? section).lines.flatMap((line) =>
      sheetLines(line, teller),
    )
    if (!lines.some(({ kind }) => kind !== 'blank')) {
      const { name } = section
      if (name) teller.tell(`Section “${name}”, which has no words or chords`)
      return []
    }
    const pattern = strumFor(song, section)
    const rhythm = pattern && rhythms.get(pattern)
    // Played again, it is written out again, and named once.
    return Array.from({ length: section.times ?? 1 }, (_, time) => ({
      name: time === 0 ? section.name : undefined,
      lines,
      rhythm,
      tempo: tempoIn(song, pattern),
    }))
  })
  const { score, report } = orSongError(() =>
    writeLeadSheet(
      {
        id,
        title,
        composer: artist,
        key,
        time: timeOf(song),
        guitar,
        stretches,
      },
      chordTones,
    ),
  )
  const left = teller.told.map(({ what, count }) => ({
    what,
    count,
    outcome: 'dropped' as const,
    firstMeasure: 0,
  }))
  return { score, report: { items: [...report.items, ...left] } }
}
