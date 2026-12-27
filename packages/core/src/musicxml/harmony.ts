// Chord symbols: "Am7/G" in the model, a `harmony` element in MusicXML.

import type { Pitch } from '../model.ts'
import { ACCIDENTAL_TEXT, parsePitchClass } from '../pitch.ts'
import {
  child,
  childNumber,
  childrenNamed,
  childText,
  element,
  type XmlElement,
} from './xml.ts'

// Each way of writing a chord's kind, the usual one of a kind first.
const KINDS: { suffix: string; kind: string }[] = [
  { suffix: '', kind: 'major' },
  { suffix: 'maj', kind: 'major' },
  { suffix: 'M', kind: 'major' },
  { suffix: 'm', kind: 'minor' },
  { suffix: 'min', kind: 'minor' },
  { suffix: '-', kind: 'minor' },
  { suffix: 'aug', kind: 'augmented' },
  { suffix: '+', kind: 'augmented' },
  { suffix: 'dim', kind: 'diminished' },
  { suffix: '°', kind: 'diminished' },
  { suffix: '7', kind: 'dominant' },
  { suffix: 'maj7', kind: 'major-seventh' },
  { suffix: 'M7', kind: 'major-seventh' },
  { suffix: 'm7', kind: 'minor-seventh' },
  { suffix: 'min7', kind: 'minor-seventh' },
  { suffix: '-7', kind: 'minor-seventh' },
  { suffix: 'dim7', kind: 'diminished-seventh' },
  { suffix: '°7', kind: 'diminished-seventh' },
  { suffix: 'aug7', kind: 'augmented-seventh' },
  { suffix: '+7', kind: 'augmented-seventh' },
  { suffix: 'm7b5', kind: 'half-diminished' },
  { suffix: 'ø', kind: 'half-diminished' },
  { suffix: 'ø7', kind: 'half-diminished' },
  { suffix: 'm(maj7)', kind: 'major-minor' },
  { suffix: 'mM7', kind: 'major-minor' },
  { suffix: '6', kind: 'major-sixth' },
  { suffix: 'm6', kind: 'minor-sixth' },
  { suffix: '9', kind: 'dominant-ninth' },
  { suffix: 'maj9', kind: 'major-ninth' },
  { suffix: 'm9', kind: 'minor-ninth' },
  { suffix: '11', kind: 'dominant-11th' },
  { suffix: 'maj11', kind: 'major-11th' },
  { suffix: 'm11', kind: 'minor-11th' },
  { suffix: '13', kind: 'dominant-13th' },
  { suffix: 'maj13', kind: 'major-13th' },
  { suffix: 'm13', kind: 'minor-13th' },
  { suffix: 'sus4', kind: 'suspended-fourth' },
  { suffix: 'sus', kind: 'suspended-fourth' },
  { suffix: 'sus2', kind: 'suspended-second' },
  { suffix: '5', kind: 'power' },
]

const LONGEST_SUFFIX_FIRST = KINDS.toSorted(
  (a, b) => b.suffix.length - a.suffix.length,
)

const DEGREE = /(add|no|#|b)(\d+)/g
const ONLY_DEGREES = /^(?:(?:add|no|#|b)\d+)*$/

function accidentalText(alter: number): string {
  const known = ([-2, -1, 0, 1, 2] as const).find((value) => value === alter)
  return known === undefined ? '' : ACCIDENTAL_TEXT[known]
}

function readPitchClass(
  parent: XmlElement | undefined,
  prefix: 'root' | 'bass',
): string | undefined {
  const step = childText(parent, `${prefix}-step`)
  if (!step) return undefined
  return step + accidentalText(childNumber(parent, `${prefix}-alter`) ?? 0)
}

function readDegree(degree: XmlElement): string {
  const value = childText(degree, 'degree-value') ?? ''
  if (childText(degree, 'degree-type') === 'subtract') return `no${value}`
  const accidental = accidentalText(childNumber(degree, 'degree-alter') ?? 0)
  return (accidental || 'add') + value
}

function readKind(harmony: XmlElement): string | undefined {
  const kind = child(harmony, 'kind')
  const name = kind?.text.trim()
  const text = kind?.attributes['text']
  const degrees = childrenNamed(harmony, 'degree').map(readDegree).join('')
  const spellings = KINDS.filter((candidate) => candidate.kind === name)
  const usual = spellings[0]
  if (!usual) return text
  // The file's own spelling is kept when it is one that is known to mean
  // this kind. Any other may already have the degrees in it.
  const own = spellings.find((candidate) => candidate.suffix === text)
  return (own ?? usual).suffix + degrees
}

// The chord symbol a `harmony` element stands for, or undefined when it
// is a kind of harmony with no such symbol.
export function readHarmony(harmony: XmlElement): string | undefined {
  const rootStep = child(child(harmony, 'root'), 'root-step')
  const kind = child(harmony, 'kind')
  const kindText = kind?.attributes['text']
  if (kind?.text.trim() === 'none') return kindText || 'N.C.'
  // A root that prints as nothing: the kind's text is the whole symbol.
  if (rootStep?.attributes['text'] === '' && kindText) return kindText
  const root = readPitchClass(child(harmony, 'root'), 'root')
  const suffix = readKind(harmony)
  if (!root || suffix === undefined) return undefined
  const bass = readPitchClass(child(harmony, 'bass'), 'bass')
  return bass ? `${root}${suffix}/${bass}` : root + suffix
}

function pitchClass(prefix: 'root' | 'bass', pitch: Pitch): XmlElement {
  const parts = [element(`${prefix}-step`, {}, pitch.step)]
  if (pitch.alter !== 0) {
    parts.push(element(`${prefix}-alter`, {}, pitch.alter))
  }
  return element(prefix, {}, parts)
}

function degree(sign: string, value: string): XmlElement {
  const alter = sign === '#' ? 1 : sign === 'b' ? -1 : 0
  let type = 'add'
  if (sign === 'no') type = 'subtract'
  // Only the fifth is in every chord to be raised or lowered.
  else if (alter !== 0 && value === '5') type = 'alter'
  return element('degree', {}, [
    element('degree-value', {}, value),
    element('degree-alter', {}, alter),
    element('degree-type', {}, type),
  ])
}

function kindAndDegrees(suffix: string): {
  kind: XmlElement
  degrees: XmlElement[]
} {
  const known = LONGEST_SUFFIX_FIRST.find(
    (candidate) =>
      suffix.startsWith(candidate.suffix) &&
      ONLY_DEGREES.test(suffix.slice(candidate.suffix.length)),
  )
  if (!known) {
    return { kind: element('kind', { text: suffix }, 'other'), degrees: [] }
  }
  const attributes: Record<string, string> = known.suffix
    ? { text: known.suffix }
    : {}
  return {
    kind: element('kind', attributes, known.kind),
    degrees: Array.from(
      suffix.slice(known.suffix.length).matchAll(DEGREE),
      ([, sign = '', value = '']) => degree(sign, value),
    ),
  }
}

export function writeHarmony(symbol: string, staff: number): XmlElement {
  const staffElement = element('staff', {}, staff)
  const root = parsePitchClass(symbol)
  if (!root) {
    // MusicXML has no harmony without a root, so text that names no
    // chord, such as "N.C.", gets one that prints as nothing.
    return element('harmony', {}, [
      element('root', {}, [element('root-step', { text: '' }, 'C')]),
      element('kind', { text: symbol }, 'none'),
      staffElement,
    ])
  }
  const [, suffix = '', bassText] =
    /^(.*?)(?:\/([A-G](?:##|bb|#|b)?))?$/s.exec(symbol.slice(root.length)) ?? []
  const bass = bassText ? parsePitchClass(bassText) : undefined
  const { kind, degrees } = kindAndDegrees(suffix)
  return element('harmony', {}, [
    pitchClass('root', root.pitch),
    kind,
    ...(bass ? [pitchClass('bass', bass.pitch)] : []),
    ...degrees,
    staffElement,
  ])
}
