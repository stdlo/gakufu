// A score as it comes in from a program that reads pages, from notes written
// by hand. The notes of a voice are a line of letters: w, h, q, e, and s for a
// whole note, a half, a quarter, an eighth, and a sixteenth, with r before one
// for a rest and a dot after one that is dotted. Those in parentheses are
// under one beam, one with an apostrophe is on the other staff, and x is a
// sixteenth of empty time, which the file only counts.

import {
  importMusicXml,
  staffMeasureAt,
  type Event,
  type Score,
} from '../src/index.ts'

export type ReadMeasure = {
  // The time signature printed at its start, such as '3/4'.
  time?: string
  right: string
  // A voice under that of the right hand, on its staff.
  under?: string
  left?: string
  // What else the file has at its start.
  before?: string
}

const NAMES = [
  { letter: 'w', type: 'whole', sixteenths: 16 },
  { letter: 'h', type: 'half', sixteenths: 8 },
  { letter: 'q', type: 'quarter', sixteenths: 4 },
  { letter: 'e', type: 'eighth', sixteenths: 2 },
  { letter: 's', type: '16th', sixteenths: 1 },
]
const DIVISIONS = 8

function lastsOf(token: string): number {
  if (token === 'x') return DIVISIONS / 4
  const name = NAMES.find(({ letter }) => token.includes(letter))
  const plain = ((name?.sixteenths ?? 0) * DIVISIONS) / 4
  return token.includes('.') ? plain * 1.5 : plain
}

function voiceXml(line: string, voice: number, staff: number): string {
  const tokens: string[] = line.match(/[()x]|r?[whqes]\.?'?/g) ?? []
  let written = 0
  return tokens
    .map((token, index) => {
      if (token === '(' || token === ')') return ''
      const duration = `<duration>${lastsOf(token)}</duration>`
      if (token === 'x') return `<forward>${duration}</forward>`
      const step = 'CDEFGAB'[written % 7]
      written += 1
      const pitch = `<step>${step}</step><octave>${staff === 1 ? 5 : 3}</octave>`
      const type = NAMES.find(({ letter }) => token.includes(letter))?.type
      const isUnderBeam =
        tokens.lastIndexOf('(', index) > tokens.lastIndexOf(')', index)
      const beam =
        tokens[index - 1] === '('
          ? 'begin'
          : tokens[index + 1] === ')'
            ? 'end'
            : 'continue'
      return (
        `<note>${token.startsWith('r') ? '<rest/>' : `<pitch>${pitch}</pitch>`}` +
        `${duration}<voice>${voice}</voice><type>${type}</type>` +
        (token.includes('.') ? '<dot/>' : '') +
        `<staff>${token.endsWith("'") ? 3 - staff : staff}</staff>` +
        (isUnderBeam ? `<beam number="1">${beam}</beam>` : '') +
        '</note>'
      )
    })
    .join('')
}

function lengthOf(line: string): number {
  return (line.match(/x|r?[whqes]\.?/g) ?? []).reduce(
    (sum, token) => sum + lastsOf(token),
    0,
  )
}

function measureXml(
  { time, right, under, left, before = '' }: ReadMeasure,
  index: number,
): string {
  const [beats, beatType] = time?.split('/') ?? []
  const attributes =
    (index === 0
      ? `<divisions>${DIVISIONS}</divisions><key><fifths>0</fifths></key>`
      : '') +
    (time
      ? `<time><beats>${beats}</beats><beat-type>${beatType}</beat-type></time>`
      : '') +
    (index === 0
      ? '<staves>2</staves>' +
        '<clef number="1"><sign>G</sign><line>2</line></clef>' +
        '<clef number="2"><sign>F</sign><line>4</line></clef>'
      : '')
  const back = (line: string) =>
    `<backup><duration>${lengthOf(line)}</duration></backup>`
  return (
    `<measure number="${index + 1}">` +
    (attributes ? `<attributes>${attributes}</attributes>` : '') +
    before +
    voiceXml(right, 1, 1) +
    (under ? back(right) + voiceXml(under, 2, 1) : '') +
    (left ? back(under ?? right) + voiceXml(left, 5, 2) : '') +
    '</measure>'
  )
}

// The page's measures as the file of a piano score.
export function pageXml(...measures: ReadMeasure[]): string {
  return (
    '<score-partwise version="4.0"><part-list><score-part id="P1">' +
    '<part-name>Piano</part-name></score-part></part-list><part id="P1">' +
    `${measures.map(measureXml).join('')}</part></score-partwise>`
  )
}

export function pageAsRead(...measures: ReadMeasure[]): Score {
  return importMusicXml(pageXml(...measures), 'page').score
}

function letterOf({ duration, notes, hidden }: Event): string {
  const letter = duration.base === '16th' ? 's' : duration.base[0]
  return (
    (hidden ? 'x' : notes.length === 0 ? 'r' : '') +
    letter +
    '.'.repeat(duration.dots) +
    (duration.tuplet?.actual ?? '')
  )
}

// The voices of a measure in the same letters, from the upper staff down. A
// note of a group has how many the group is of after it, and notes alike in a
// row are counted, as in 'rq 6×s6 q'. A rest that is not printed has an x.
export function writtenIn(score: Score, measure: number): string[] {
  return [0, 1].flatMap((staff) =>
    staffMeasureAt(score, { part: 0, staff, measure }).voices.map(
      ({ events }) => {
        const runs: { letter: string; count: number }[] = []
        for (const event of events) {
          const letter = letterOf(event)
          const last = runs.at(-1)
          if (last?.letter === letter) last.count += 1
          else runs.push({ letter, count: 1 })
        }
        return runs
          .map(({ letter, count }) =>
            count > 1 ? `${count}×${letter}` : letter,
          )
          .join(' ')
      },
    ),
  )
}
