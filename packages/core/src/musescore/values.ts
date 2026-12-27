// The small values of a MuseScore file, written as the MusicXML that says
// the same.

import type { Step } from '../model.ts'
import { child, childText, element, type XmlElement } from '../musicxml/xml.ts'
import { ACCIDENTAL_TEXT, SHARP_ORDER } from '../pitch.ts'

// MuseScore numbers spellings along the circle of fifths: 13 is F, 14 C,
// 15 G, and seven further on is the same letter, sharpened.
export function readSpelling(tpc: number): { step: Step; alter: number } {
  const place = Math.round(tpc) + 1
  const step = SHARP_ORDER[((place % 7) + 7) % 7] ?? 'C'
  return { step, alter: Math.floor(place / 7) - 2 }
}

// A note's letter and accidental as text, such as "Bb".
export function spellingText(tpc: number): string {
  const { step, alter } = readSpelling(tpc)
  const known = ([-2, -1, 0, 1, 2] as const).find((value) => value === alter)
  return step + (known === undefined ? '' : ACCIDENTAL_TEXT[known])
}

export function writePitch(midi: number, tpc: number): XmlElement {
  const { step, alter } = readSpelling(tpc)
  return element('pitch', {}, [
    element('step', {}, step),
    element('alter', {}, alter),
    element('octave', {}, Math.floor((midi - alter) / 12) - 1),
  ])
}

const CLEF = /^([GFC])(?:([1-5])(?!\d))?_?(?:(8|15|22)[vm]([ab])(?!p))?/i
const CLEF_LINES: Record<string, number> = { G: 2, F: 4, C: 3 }

// A clef from MuseScore's name for it, such as "G8vb" or "C4".
export function writeClef(name: string, staff: number): XmlElement {
  const attributes = { number: String(staff) }
  if (/^TAB/i.test(name)) {
    return element('clef', attributes, [element('sign', {}, 'TAB')])
  }
  const [, sign, line, octave, direction] = CLEF.exec(name) ?? []
  if (!sign) {
    return element('clef', attributes, [element('sign', {}, 'percussion')])
  }
  const letter = sign.toUpperCase()
  const octaves = octave ? Math.round(Number(octave) / 7.5) : 0
  return element('clef', attributes, [
    element('sign', {}, letter),
    element('line', {}, line ?? CLEF_LINES[letter] ?? 2),
    element(
      'clef-octave-change',
      {},
      direction?.toLowerCase() === 'b' ? -octaves : octaves,
    ),
  ])
}

export function writeKey(
  keySig: XmlElement | undefined,
  fifths: number | undefined,
): XmlElement {
  const mode = childText(keySig, 'mode')
  const isCustom = child(keySig, 'custom') !== undefined
  return element('key', {}, [
    ...(fifths === undefined || isCustom
      ? []
      : [element('fifths', {}, fifths)]),
    ...(mode ? [element('mode', {}, mode)] : []),
  ])
}

// One made of several, such as 3+2/8, says so only in the text it shows.
export function writeTime(timeSig: XmlElement): XmlElement {
  const shown = childText(timeSig, 'textN') ?? ''
  const beats = childText(timeSig, 'sigN') ?? ''
  return element('time', {}, [
    element('beats', {}, /^\d+(\+\d+)+$/.test(shown) ? shown : beats),
    element('beat-type', {}, childText(timeSig, 'sigD') ?? ''),
  ])
}

const BARLINES: Record<string, string> = {
  double: 'light-light',
  dashed: 'dashed',
  dotted: 'dotted',
  heavy: 'heavy',
  'double-heavy': 'heavy-heavy',
  'reverse-end': 'heavy-light',
  end: 'light-heavy',
}

// The style of a barline, where it is not a plain one or a repeat's.
export function barStyle(barLine: XmlElement): string | undefined {
  return BARLINES[childText(barLine, 'subtype') ?? '']
}

// The words of a text, without its fonts and musical symbols.
export function plainText(text: XmlElement | undefined): string {
  if (!text) return ''
  let words = ''
  let read = 0
  for (const inside of text.children) {
    words += text.text.slice(read, inside.textBefore)
    read = inside.textBefore
    if (inside.name === 'br') words += '\n'
    else if (inside.name !== 'sym') words += plainText(inside)
  }
  return words + text.text.slice(read)
}
