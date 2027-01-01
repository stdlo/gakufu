// A song in ChordPro, for other programs. It is written as chordpro.org has it,
// and what that has no form for goes in a comment.

import { nameOfKey, sectionIn } from '@gakufu/core/chordText'
import { durationText } from './duration.ts'
import { keyMoved, semitonesAbove, stringNames } from './key.ts'
import { inBrackets } from './read/explicit.ts'
import { hasWord } from './read/line.ts'
import type {
  ChordShape,
  ChordsLine,
  Line,
  Section,
  Song,
  WordsLine,
} from './song.ts'
import type { Stroke, StrumPattern } from './strum.ts'
import { createTeller, type Teller, type Told } from './told.ts'

function directive(name: string, value: string): string {
  return `{${name}: ${value.replaceAll('{', '(').replaceAll('}', ')')}}`
}

// The frets a diagram has room for from its base fret on.
const FRETS_SHOWN = 5

function definition({ name, frets }: ChordShape): string {
  const held = frets.filter((fret) => fret !== null && fret > 0)
  const highest = Math.max(0, ...held.map(Number))
  const base = highest > FRETS_SHOWN ? Math.min(...held.map(Number)) : 1
  const written = frets.map((fret) => {
    if (fret === null) return 'x'
    return fret === 0 ? 0 : fret - base + 1
  })
  return `{define: ${name} base-fret ${base} frets ${written.join(' ')}}`
}

const STROKE_SIGNS: Record<Exclude<Stroke, object>, string> = {
  down: 'D',
  downMuted: 'Dx',
  downAccented: 'D>',
  up: 'U',
  upMuted: 'Ux',
  upAccented: 'U>',
  muted: 'x',
  ring: '-',
  rest: '.',
}

const STEP_NAMES = { 4: 'quarters', 8: 'eighths', 16: 'sixteenths' }

// A pattern in letters: "Strum (Chorus), eighths: D - D U - U D U".
function strumRemark(pattern: StrumPattern): string {
  const { part, tempo, division, triplets, strokes } = pattern
  const steps = [
    `Strum${part && ` (${part})`}`,
    `${STEP_NAMES[division]}${triplets ? ' in triplets' : ''}`,
    ...(tempo === undefined ? [] : [`${tempoText(tempo)} bpm`]),
  ].join(', ')
  const signs = strokes.map((stroke) =>
    typeof stroke === 'string' ? STROKE_SIGNS[stroke] : `(${stroke.code})`,
  )
  return `${steps}: ${signs.join(' ')}`
}

// ChordPro takes every bracket for a chord, and a "#" at the start of a line
// for one that is not to be read.
function chordProWords({ tell }: Teller): (words: string) => string {
  return (words) => {
    if (!/[[\]{}]/.test(words)) return words
    tell('Brackets among the words, written as parentheses')
    return words.replaceAll(/[[{]/g, '(').replaceAll(/[\]}]/g, ')')
  }
}

// A tempo from a score may have any number of decimals.
function tempoText(tempo: number): string {
  return String(Number(tempo.toFixed(2)))
}

function typedLine(line: WordsLine | ChordsLine, teller: Teller): string {
  const ofWords = chordProWords(teller)
  const words =
    line.kind === 'words'
      ? ofWords
      : (between: string) =>
          ofWords(between).replaceAll(/\S+/g, (said) =>
            hasWord(said) ? `[*${said}]` : said,
          )
  const typed = inBrackets(line, words)
  const count = line.times === undefined ? '' : `[*x${line.times}]`
  return typed.replace(/^#/, ' #') + count
}

function writeLine(line: Line, teller: Teller): string[] {
  switch (line.kind) {
    case 'blank':
      return ['']
    case 'remark':
      return [directive('comment', line.text)]
    case 'riff':
      return ['{start_of_tab}', line.text, '{end_of_tab}']
    case 'words':
    case 'chords':
      return [typedLine(line, teller)]
  }
}

// The lines of a section between the directives for its kind, or after a
// comment with its name where ChordPro has none for it.
function writeSection(section: Section, teller: Teller): string[] {
  const { name, times, lines } = section
  const typed = lines.flatMap((line) => writeLine(line, teller))
  if (name === undefined) return typed
  const label = times === undefined ? name : `${name} x${times}`
  const [kind] = /^(?:verse|chorus|bridge)\b/i.exec(name) ?? []
  const environment = kind?.toLowerCase()
  if (environment === 'chorus' && lines.length === 0) {
    return [directive('chorus', label)]
  }
  if (environment && lines.length > 0) {
    return [
      directive(`start_of_${environment}`, label),
      ...typed,
      `{end_of_${environment}}`,
    ]
  }
  const isPlain = times === undefined && sectionIn(name) === name
  return [directive('comment', isPlain ? label : `[${label}]`), ...typed]
}

export function songToChordPro(song: Song): { text: string; told: Told[] } {
  const { title, artist, key, capo, time, tempo, duration, tuning } = song
  const { strums = [], shapes = [] } = song
  const teller = createTeller()
  if (strums.length > 0) teller.tell('Strum patterns, written as comments')
  const head = [
    ...(title ? [directive('title', title)] : []),
    ...(artist ? [directive('artist', artist)] : []),
    // Of the shapes, whatever the capo.
    ...(key
      ? [directive('key', nameOfKey(keyMoved(key, -semitonesAbove(song))))]
      : []),
    ...(capo ? [directive('capo', String(capo))] : []),
    ...(time ? [directive('time', `${time.beats}/${time.beatType}`)] : []),
    ...(tempo === undefined ? [] : [directive('tempo', tempoText(tempo))]),
    ...(duration === undefined
      ? []
      : [directive('duration', durationText(duration))]),
    ...(tuning ? [directive('meta', `tuning ${stringNames(tuning)}`)] : []),
    ...shapes.map(definition),
    ...strums.map((pattern) => directive('comment', strumRemark(pattern))),
  ]
  const blocks = [
    head,
    ...song.sections.map((section) => writeSection(section, teller)),
  ].filter((block) => block.length > 0)
  return {
    text: `${blocks.map((block) => block.join('\n')).join('\n\n')}\n`,
    told: teller.told,
  }
}
