// What a chord sheet says of its song as a whole, in ChordPro directives
// and in the lines before the music: its title, key, time, capo, and
// tuning, and the names of its sections.

import type { KeySignature, TimeSignature } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import { parsePitchClass, SHARP_ORDER } from '../pitch.ts'
import { tuningIn } from '../tab/tuning.ts'
import { capoIn, sectionIn, timeIn, titleIn } from '../tab/words.ts'
import type { SheetLine } from './lines.ts'

// Looked up with words of the text, so these are maps: a plain object
// would also answer to "constructor".
const MODES = new Map<string, KeySignature['mode']>([
  ['', 'major'],
  ['M', 'major'],
  ['maj', 'major'],
  ['major', 'major'],
  ['m', 'minor'],
  ['min', 'minor'],
  ['minor', 'minor'],
])

// The key with a name such as "G", "F#m", or "Bb major".
function keyNamed(name: string): KeySignature | undefined {
  const [, tonic = '', word = ''] =
    /^\s*([A-G][#b]?)\s*([A-Za-z]*)\s*$/.exec(name) ?? []
  const pitch = parsePitchClass(tonic)?.pitch
  const mode = MODES.get(word) ?? MODES.get(word.toLowerCase())
  if (!pitch || !mode) return undefined
  const fifths =
    SHARP_ORDER.indexOf(pitch.step) -
    1 +
    7 * pitch.alter -
    (mode === 'minor' ? 3 : 0)
  return Math.abs(fifths) <= 7 ? { fifths, mode } : undefined
}

export type Facts = {
  title: string
  composer: string | undefined
  capo: number | undefined
  time: TimeSignature | undefined
  key: KeySignature | undefined
  tuning: number[] | undefined
}

// A ChordPro directive, such as "{capo: 2}" or "{start_of_chorus}".
type Directive = { name: string; value: string }

function directiveIn(line: string): Directive {
  const [, name = '', written = ''] =
    /^\s*\{\s*([^\s:}]*)\s*:?([^}]*)\}/.exec(line) ?? []
  const [, label] = /^\s*label=["']([^"']*)["']\s*$/.exec(written) ?? []
  return { name: name.toLowerCase(), value: (label ?? written).trim() }
}

function setTitle(facts: Facts, value: string): void {
  facts.title ||= value
}

// The directives that say something of the whole piece. The first to say
// a thing is taken.
const FACT_DIRECTIVES = new Map<string, (facts: Facts, value: string) => void>([
  ['title', setTitle],
  ['t', setTitle],
  [
    'composer',
    (facts, value) => {
      facts.composer ??= value
    },
  ],
  [
    'capo',
    (facts, value) => {
      facts.capo ??= capoIn(`capo ${value}`)
    },
  ],
  [
    'key',
    (facts, value) => {
      facts.key ??= keyNamed(value)
    },
  ],
  [
    'time',
    (facts, value) => {
      facts.time ??= timeIn(value)
    },
  ],
])

// The sections ChordPro has a directive for.
const SECTION_DIRECTIVES = new Map([
  ['start_of_chorus', 'Chorus'],
  ['soc', 'Chorus'],
  ['chorus', 'Chorus'],
  ['start_of_verse', 'Verse'],
  ['sov', 'Verse'],
  ['start_of_bridge', 'Bridge'],
  ['sob', 'Bridge'],
])
const COMMENT_DIRECTIVES =
  /^(c|ci|cb|comment|comment_italic|comment_box|highlight)$/
// Directives that end a section, or go around a tab or a grid of chords.
const SILENT_DIRECTIVES = /^(end_of_\w+|eo[cvbtg]|start_of_(tab|grid)|so[tg])$/

// The section a line starts: one it names, or one a directive names with a
// label of its own, the section's kind, or a comment such as "Chorus".
export function sectionOf(line: SheetLine): string | undefined {
  if (line.kind !== 'directive') return line.section
  const { name, value } = directiveIn(line.text)
  const kind = SECTION_DIRECTIVES.get(name)
  if (kind) return value || kind
  return COMMENT_DIRECTIVES.test(name) ? sectionIn(value) : undefined
}

// Tells of a directive that gives the score nothing.
export function reportDirective(
  line: SheetLine,
  measure: number,
  reporter: Reporter,
): void {
  const { name } = directiveIn(line.text)
  if (sectionOf(line) || FACT_DIRECTIVES.has(name)) return
  if (COMMENT_DIRECTIVES.test(name)) {
    reporter.dropped('Lines that are not sung, such as comments', measure)
  } else if (!SILENT_DIRECTIVES.test(name)) {
    reporter.dropped('ChordPro directives the score has no place for', measure)
  }
}

// What a line before the music says of the whole piece: its capo, time,
// key, or tuning, or else its title, when it has none yet.
function readHeading(
  { kind, text: line }: SheetLine,
  facts: Facts,
  reporter: Reporter,
): void {
  const capo = capoIn(line)
  const time = timeIn(line)
  const [, keyName] = /^\s*key\b\s*(?:of\b|:)?(.*)$/i.exec(line) ?? []
  const key = keyName === undefined ? undefined : keyNamed(keyName)
  const tuning = tuningIn(line, 6)
  facts.capo ??= capo
  facts.time ??= time
  facts.key ??= key
  facts.tuning ??= tuning
  if (capo || time || key || tuning) return
  const title = facts.title || kind === 'fact' ? undefined : titleIn(line)
  if (title) facts.title = title
  else {
    reporter.dropped('Lines of words before the music, such as the artist', 0)
  }
}

// The facts of the whole piece: every directive that gives one, wherever it
// stands, and the lines of words before the music, of which there are
// `heading`.
export function readFacts(
  lines: SheetLine[],
  heading: number,
  reporter: Reporter,
): Facts {
  const facts: Facts = {
    title: '',
    composer: undefined,
    capo: undefined,
    time: undefined,
    key: undefined,
    tuning: undefined,
  }
  lines.forEach((line, index) => {
    if (line.kind === 'directive') {
      const { name, value } = directiveIn(line.text)
      FACT_DIRECTIVES.get(name)?.(facts, value)
    } else if (
      (line.kind === 'words' || line.kind === 'fact') &&
      index < heading
    ) {
      readHeading(line, facts, reporter)
    }
  })
  return facts
}
