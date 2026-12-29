// Writes what a MuseScore file has between its notes as the MusicXML
// directions that say the same: lines such as hairpins and the pedal,
// tempo marks, and the signs and words of jumps.

import {
  child,
  childNumber,
  childText,
  descendants,
  element,
  type XmlElement,
} from '../musicxml/xml.ts'
import { otherEnd, type Point, type TimedMeasure } from './timeline.ts'
import { plainText } from './values.ts'

export function writeDirection(
  staff: number,
  ...marks: XmlElement[]
): XmlElement {
  return element('direction', {}, [
    ...marks.map((mark) => element('direction-type', {}, [mark])),
    element('staff', {}, staff),
  ])
}

// The side of the staff a text is on: the one its file gives it, in the words
// of either version, or the one MuseScore gives its kind, which for a text
// in the style of expression is expression's.
export function sideOf(
  mark: XmlElement | undefined,
  name: string,
): 'above' | 'below' {
  const said = childText(mark, 'placement') ?? childText(mark, 'direction')
  if (said === 'above' || said === 'up') return 'above'
  if (said === 'below' || said === 'down') return 'below'
  const kind = childText(mark, 'style') ?? name
  return kind.toLowerCase() === 'expression' ? 'below' : 'above'
}

type Line = {
  // What the file says about the line, which stands at its start.
  body: XmlElement | undefined
  isStart: boolean
  // A name no other line of the staff has, for its two ends to share.
  number: string
}

// The line that a `Spanner` at `here` starts or ends. A line's end says
// only how far back its start is, and what the line is stands there.
function lineAt(
  measures: TimedMeasure[],
  spanner: XmlElement,
  here: Point,
): Line | undefined {
  const type = spanner.attributes['type'] ?? ''
  const isStart = child(spanner, 'next') !== undefined
  const there = otherEnd(spanner, isStart ? 'next' : 'prev', here)
  if (!there) return undefined
  const start = isStart ? here : there
  const tick = Math.round(start.tick)
  const first = isStart
    ? spanner
    : measures[start.measure]?.voices
        .flat()
        .find(
          (placed) =>
            placed.element.name === 'Spanner' &&
            placed.element.attributes['type'] === type &&
            child(placed.element, 'next') !== undefined &&
            Math.round(placed.tick) === tick,
        )?.element
  return {
    body: child(first, type),
    isStart,
    number: `${start.measure} ${tick}`,
  }
}

// MuseScore's numbers for the kinds of hairpin: the two wedges, and the
// two that are a word with a dashed line.
const WEDGES: Record<string, string> = { 0: 'crescendo', 1: 'diminuendo' }
const HAIRPIN_WORDS: Record<string, string> = { 2: 'cresc.', 3: 'dim.' }

// The lines that are read. A hairpin's line may be a word with dashes
// after it, as the last two always are.
const LINES = ['HairPin', 'Pedal', 'Ottava', 'GradualTempoChange', 'TextLine']

// An octave line's kind as MuseScore names it, "8va" or "15mb", in
// MusicXML's words: how many notes of the scale the line moves its notes
// by, and `down` when they are written lower than they sound.
function octaveShift(kind: string): { size: string; type: string } | undefined {
  const [, size, side] = /^(8|15|22)(?:v|m)(a|b)/.exec(kind) ?? []
  return size ? { size, type: side === 'a' ? 'down' : 'up' } : undefined
}

// A hairpin, a pedal line, an octave line, or words with a line after them,
// written as MusicXML has it. Undefined for any other line.
export function writeLine(
  measures: TimedMeasure[],
  staff: number,
  spanner: XmlElement,
  here: Point,
): XmlElement[] | undefined {
  const type = spanner.attributes['type'] ?? ''
  if (!LINES.includes(type)) return undefined
  const line = lineAt(measures, spanner, here)
  if (!line) return []
  const { body, isStart, number } = line
  // One that isn't shown is there only for how MuseScore plays it.
  if (childText(body, 'visible') === '0') return []
  const ofType = isStart ? 'start' : 'stop'
  if (type === 'Pedal') {
    return [writeDirection(staff, element('pedal', { type: ofType }))]
  }
  const kind = childText(body, 'subtype') ?? '0'
  const shift = type === 'Ottava' ? octaveShift(kind) : undefined
  if (shift) {
    const { size } = shift
    const shiftType = isStart ? shift.type : 'stop'
    return [
      writeDirection(staff, element('octave-shift', { type: shiftType, size })),
    ]
  }
  const wedge = type === 'HairPin' ? WEDGES[kind] : undefined
  if (wedge) {
    const wedgeType = isStart ? wedge : 'stop'
    return [
      writeDirection(staff, element('wedge', { type: wedgeType, number })),
    ]
  }
  const words =
    childText(body, 'beginText') ??
    (type === 'HairPin' ? HAIRPIN_WORDS[kind] : undefined)
  const hasLine = childText(body, 'lineVisible') !== '0'
  const marks = [
    ...(isStart && words ? [element('words', {}, words)] : []),
    ...(hasLine ? [element('dashes', { type: ofType, number })] : []),
  ]
  if (marks.length === 0) return []
  const direction = writeDirection(staff, ...marks)
  // The words of a hairpin are under the staff, as the hairpin would be.
  const placement = sideOf(body, type === 'HairPin' ? 'Expression' : type)
  return [words ? { ...direction, attributes: { placement } } : direction]
}

// The notes a metronome mark counts in, by their names in the music font.
const BEAT_UNITS: Record<string, string> = {
  metNoteWhole: 'whole',
  metNoteHalfUp: 'half',
  metNoteQuarterUp: 'quarter',
  metNote8thUp: 'eighth',
  metNote16thUp: '16th',
}

const METRONOME = /\(?\s*=\s*(\d+(?:\.\d+)?)\s*\)?/

// The file gives a tempo in quarter notes a second. Its text is a metronome
// mark, which says the same again, or words, or both. One that isn't shown
// is there only for how MuseScore plays it.
export function writeTempo(tempo: XmlElement, staff: number): XmlElement[] {
  const beats = (childNumber(tempo, 'tempo') ?? 0) * 60
  const sound = element('sound', {
    tempo: String(Math.round(beats * 100) / 100),
  })
  const text = child(tempo, 'text')
  if (!text || childText(tempo, 'visible') === '0') return [sound]
  const plain = plainText(text)
  const number = METRONOME.exec(plain)?.[1]
  const signs = descendants(text, 'sym').map((sym) => sym.text.trim())
  const unit = signs.map((sign) => BEAT_UNITS[sign]).find(Boolean)
  const words = plain.replace(METRONOME, ' ').trim()
  const marks = [
    ...(words ? [element('words', {}, words)] : []),
    ...(number && unit
      ? [
          element('metronome', {}, [
            element('beat-unit', {}, unit),
            ...(signs.includes('metAugmentationDot')
              ? [element('beat-unit-dot')]
              : []),
            element('per-minute', {}, number),
          ]),
        ]
      : []),
  ]
  if (marks.length === 0) return [sound]
  const direction = writeDirection(staff, ...marks)
  return [{ ...direction, children: [...direction.children, sound] }]
}

// A jump says where it goes back to, and its words say the rest. A marker
// is a sign, or the words a jump is played to.
export function writeJump(mark: XmlElement): XmlElement[] {
  const words = plainText(child(mark, 'text')).trim()
  const said = (sound: Record<string, string>, ...marks: XmlElement[]) => {
    const all = words ? [...marks, element('words', {}, words)] : marks
    const direction = writeDirection(1, ...all)
    const children = [...direction.children, element('sound', sound)]
    return [{ ...direction, children }]
  }
  if (mark.name === 'Jump') {
    return childText(mark, 'jumpTo') === 'start'
      ? said({ dacapo: 'yes' })
      : said({ dalsegno: 'segno' })
  }
  if (mark.name !== 'Marker') return []
  const label = childText(mark, 'label') ?? ''
  if (label.includes('segno')) return said({ segno: 'segno' }, element('segno'))
  if (/codab|varcoda|codetta/.test(label)) {
    return said({ coda: 'coda' }, element('coda'))
  }
  // `coda` alone is the place to jump from, which says "To Coda".
  return label === 'coda' ? said({ tocoda: 'coda' }) : said({ fine: 'yes' })
}
