// Which lines look sung or played and are not, which only the lines around
// them tell: a list of the chords used, the names of the strings, and words
// inside a tab.

import { isListOfStrings } from '../tab/tuning.ts'
import { edgeOfTab, sectionOf } from './facts.ts'
import { hasChord, type SheetLine } from './lines.ts'

const LIST_NAME = /^\s*chords?(?: used)?\s*:\s*$/i

// Whether a line has the names of chords and nothing else, not even the bar
// lines or beats of music.
function isBareChords({ kind, section, chords }: SheetLine): boolean {
  return (
    kind === 'chords' &&
    section === undefined &&
    chords?.marks.every((mark) => mark.kind === 'chord') === true
  )
}

// The lines of chord names right under a line such as "Chords:", among any
// shapes given there, but for names that have words to go over.
function listedChords(lines: SheetLine[]): SheetLine[] {
  return lines.flatMap((line, index) => {
    if (line.kind !== 'fact' || !LIST_NAME.test(line.text)) return []
    const under = lines.slice(index + 1)
    const end = under.findIndex(
      (next) => !isBareChords(next) && next.kind !== 'shape',
    )
    const listed = end === -1 ? under : under.slice(0, end)
    return under[listed.length]?.kind === 'words'
      ? []
      : listed.filter(isBareChords)
  })
}

// The lines between ChordPro's directives for the start and the end of a tab.
// A tab that is never ended has none, so that a whole song is not taken for
// one.
function linesInTabs(lines: SheetLine[]): SheetLine[] {
  const inTabs: SheetLine[] = []
  let start: number | undefined
  for (const [index, line] of lines.entries()) {
    const edge = edgeOfTab(line)
    if (edge === 'start') start = index
    else if (edge === 'end' && start !== undefined) {
      inTabs.push(...lines.slice(start + 1, index))
      start = undefined
    }
  }
  return inTabs
}

// The line that names the strings, where one does before any section or chord.
// Over words the names are chords.
function stringsListed(lines: SheetLine[]): SheetLine[] {
  const first = lines.findIndex(
    (line) => hasChord(line) || sectionOf(line) !== undefined,
  )
  const line = lines[first]
  if (!line || !isListOfStrings(line.text)) return []
  return lines[first + 1]?.kind === 'words' ? [] : [line]
}

// The lines of a text, in the groups its rows of strings part them into, the
// last after the last row, with those told of here marked as what they are.
export function setAside(groups: SheetLine[][]): SheetLine[][] {
  const inTabs = new Set(linesInTabs(groups.flat()))
  const isLast = (index: number) => index === groups.length - 1
  const listed = new Set([
    ...stringsListed(groups.flat()),
    ...groups.flatMap((lines, index) => {
      const chords = listedChords(lines)
      // Names right over the strings are played with them.
      const last = lines.at(-1)
      return !isLast(index) && last && chords.includes(last) ? [] : chords
    }),
  ])
  // In a text with no other music, the list is what there is to play.
  const isAllThereIs =
    groups.length === 1 &&
    !groups.flat().some((line) => hasChord(line) && !listed.has(line))
  return groups.map((lines) =>
    lines.map((line): SheetLine => {
      if (listed.has(line) && !isAllThereIs) {
        return { ...line, kind: 'fact', chords: undefined }
      }
      const isWords = line.kind === 'words' || line.kind === 'inline'
      return isWords && inTabs.has(line) ? { ...line, kind: 'remark' } : line
    }),
  )
}
