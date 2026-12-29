// What the report of an import from text says of what was guessed, and of what
// is assumed because the text does not say.

import type { TimeSignature } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import type { TabMusic } from '../tab/music.ts'
import type { Facts } from './facts.ts'
import type { Sheet } from './music.ts'

// Tells how many measures were added to hold a chord that is written once for
// two, and that no other was.
export function reportHeld(sheets: Sheet[], reporter: Reporter): void {
  const added = sheets.flatMap(({ first, held }) =>
    held.map((measure) => first + measure),
  )
  const [firstAdded] = added
  if (firstAdded === undefined) return
  const all = sheets.reduce((sum, { measures }) => sum + measures.length, 0)
  const written = all - added.length
  reporter.guessed(
    `${added.length} ${added.length === 1 ? 'measure' : 'measures'} added to ` +
      `${written}: a line’s third chord is held for two`,
    firstAdded,
    added.length,
  )
}

// What is said of a chord sheet's measures and rhythm.
function guessAtMeasures(hasBars: boolean, isStrummed: boolean): string {
  if (!hasBars) {
    return (
      'Measures and rhythm, a guess: a measure for each chord, ' +
      (isStrummed ? 'strummed once' : 'its words spread evenly')
    )
  }
  return (
    'Rhythm, a guess: ' +
    (isStrummed
      ? 'each chord strummed once and held'
      : 'the words spread evenly over each measure') +
    '. A line with no bar lines: a measure for each chord'
  )
}

// Tells of what is a guess, the measures and the rhythm first, and of what
// is assumed because the text does not say.
export function reportGuesses(
  { tabs, sheets }: { tabs: TabMusic[]; sheets: Sheet[] },
  facts: Facts,
  time: TimeSignature,
  strings: number,
  isStrummed: boolean,
  reporter: Reporter,
): void {
  const [sheet] = sheets
  if (sheet) {
    const hasBars = sheets.some((one) => one.hasBars)
    reporter.changed(guessAtMeasures(hasBars, isStrummed), sheet.first)
    if (!isStrummed) {
      reporter.changed('Melody: a chord sheet has none, so rests', sheet.first)
    }
  }
  for (const { first, guessed } of tabs) {
    if (guessed > 0) {
      reporter.changed(
        'Rhythm: a guess from how the tab is spaced',
        first,
        guessed,
      )
    }
  }
  const runningOn = tabs.find(({ isRunningOn }) => isRunningOn)
  if (runningOn) {
    reporter.changed(
      `Bar lines: the tab has none, so measures of ${time.beats}/${time.beatType}`,
      runningOn.first,
    )
  }
  if (!facts.time) {
    reporter.changed(
      'Time signature: the text gives none, so ' +
        `${time.beats}/${time.beatType}`,
      0,
    )
  }
  if (!facts.key) {
    const fitted = tabs.length > 0 ? 'notes and the chords' : 'chords'
    reporter.changed(
      sheets.length > 0
        ? `Key signature: the text gives none, so the best fit for the ${fitted}`
        : 'Key signature: a tab has none, so the best fit for the notes',
      0,
    )
  }
  if (strings !== 6) {
    reporter.changed(
      `Instrument: ${strings} strings, so a guitar part in that tuning`,
      0,
    )
  }
}
