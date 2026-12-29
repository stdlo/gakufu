// What the lines of a tab or a chord sheet say besides the music: the title,
// key, time, capo, and tuning of the whole song, the names of its sections,
// and what the score has no place for.

import type { KeySignature, TimeSignature } from '../model.ts'
import type { Reporter } from '../musicxml/report.ts'
import { parsePitchClass, SHARP_ORDER } from '../pitch.ts'
import { TabError } from '../tab/systems.ts'
import { tuningIn } from '../tab/tuning.ts'
import { capoIn, lengthsIn, sectionIn, timeIn, titleIn } from '../tab/words.ts'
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

// The key with a name such as "G", "F#m", or "Bb major", with any remark
// after it in parentheses passed over, as in "A (shapes G)".
function keyNamed(name: string): KeySignature | undefined {
  const [, tonic = '', word = ''] =
    /^\s*([A-G][#b]?)\s*([A-Za-z]*)\s*(?:\([^()]*\)\s*)?$/.exec(name) ?? []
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
// Whether a line is the directive that starts a tab or the one that ends it.
export function edgeOfTab(line: SheetLine): 'start' | 'end' | undefined {
  if (line.kind !== 'directive') return undefined
  const { name } = directiveIn(line.text)
  if (name === 'start_of_tab' || name === 'sot') return 'start'
  return name === 'end_of_tab' || name === 'eot' ? 'end' : undefined
}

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
function reportDirective(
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

// Tells of what a line has besides words and chords.
export function reportAside(
  line: SheetLine,
  measure: number,
  reporter: Reporter,
): void {
  const section = sectionOf(line)
  if (section) reporter.dropped(`Section name “${section}”`, measure)
  if (line.kind === 'directive') reportDirective(line, measure, reporter)
  else if (line.kind === 'remark') {
    reporter.dropped('Lines that are not sung, such as comments', measure)
  } else if (line.kind === 'shape') {
    reporter.dropped('Chord shapes, such as “x02210”', measure)
  }
  const { repeatSigns = 0, strays = 0 } = line.chords ?? {}
  if (repeatSigns > 0) reporter.dropped('Repeat signs', measure, repeatSigns)
  if (strays > 0) {
    reporter.dropped(
      'Words on a line of chords, such as “(hold)”',
      measure,
      strays,
    )
  }
  if (line.repeatCounts > 0) {
    reporter.dropped(
      'Repeat counts, such as “x2”: the music is written once',
      measure,
      line.repeatCounts,
    )
  }
}

// Tells of lines that are neither sung nor played, but for those that gave
// the score something. `what` is what the lines of words among them are.
export function reportUnsung(
  lines: SheetLine[],
  used: Set<SheetLine>,
  what: string,
  measure: number,
  reporter: Reporter,
): void {
  for (const line of lines) {
    if (used.has(line)) continue
    reportAside(line, measure, reporter)
    if (line.kind === 'words' || line.kind === 'fact') {
      reporter.dropped(what, measure)
    }
  }
}

// What is known of a song besides its text, each as a person writes it.
export type KnownFacts = {
  // 0 for none, whatever the text says.
  capo?: number | undefined
  // The strings' names, the lowest first, or a name such as "Drop D".
  tuning?: string | undefined
  key?: string | undefined
}

function knownFacts(known: KnownFacts, strings: number): Partial<Facts> {
  const { capo, tuning, key } = known
  const facts: Partial<Facts> = {
    capo,
    tuning: tuning ? tuningIn(`Tuning: ${tuning}`, strings) : undefined,
    key: key ? keyNamed(key) : undefined,
  }
  if (tuning && !facts.tuning) {
    throw new TabError(
      `The tuning “${tuning}” can’t be read. Write the names of the ` +
        `${strings} strings, the lowest first, such as “D A D G B E” for six, ` +
        'or leave it empty.',
    )
  }
  if (key && !facts.key) {
    throw new TabError(
      `The key “${key}” can’t be read. Write it as “G” or “F#m”, or leave it ` +
        'empty.',
    )
  }
  return facts
}

// Takes the capo, time, key, and tuning a line gives, and says whether it
// gives one. The first line to say a thing is taken.
function readFactsIn(line: string, strings: number, facts: Facts): boolean {
  const capo = capoIn(line)
  const time = timeIn(line)
  const [, keyName] = /^\s*key\b\s*(?:of\b|:)?(.*)$/i.exec(line) ?? []
  const key = keyName === undefined ? undefined : keyNamed(keyName)
  const tuning = tuningIn(line, strings)
  facts.capo ??= capo
  facts.time ??= time
  facts.key ??= key
  facts.tuning ??= tuning
  return Boolean(capo || time || key || tuning)
}

// The facts of the whole song from the lines that are neither sung nor
// played, and which of those lines gave one. The title is looked for in the
// heading, the lines before any music. What is known besides the text comes
// before what the text says.
export function readFacts(
  heading: SheetLine[],
  others: SheetLine[],
  strings: number,
  known: KnownFacts,
): { facts: Facts; used: Set<SheetLine> } {
  const facts: Facts = {
    title: '',
    composer: undefined,
    capo: undefined,
    time: undefined,
    key: undefined,
    tuning: undefined,
    ...knownFacts(known, strings),
  }
  const used = new Set<SheetLine>()
  for (const line of [...heading, ...others]) {
    if (line.kind === 'directive') {
      const { name, value } = directiveIn(line.text)
      FACT_DIRECTIVES.get(name)?.(facts, value)
    } else if (line.kind === 'words' || line.kind === 'fact') {
      if (readFactsIn(line.text, strings, facts)) used.add(line)
    }
  }
  const title = heading.find(
    (line) =>
      line.kind === 'words' &&
      !used.has(line) &&
      !lengthsIn(line.text) &&
      titleIn(line.text),
  )
  if (title && !facts.title) {
    facts.title = titleIn(title.text) ?? ''
    used.add(title)
  }
  return { facts, used }
}
