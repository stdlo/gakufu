// The chord symbol of a MuseScore `Harmony`, spelled as Gakufu spells it.

import {
  child,
  childNumber,
  childText,
  type XmlElement,
} from '../musicxml/xml.ts'
import { spellingText } from './values.ts'

// MuseScore keeps a symbol as it was typed, and knows more ways to type one.
// These, one after another, make the usual spelling of each.
const SPELLINGS: [RegExp, string][] = [
  [/[\s()]/g, ''],
  [/^(?:mi(?!n)|-)/, 'm'],
  [/^[jt](?=\d|$)|Maj|Ma|ma(?=\d|$)|\^/, 'maj'],
  [/^maj6/, '6'],
  [/^mmaj7$/, 'm(maj7)'],
  [/^o(?=7|$)/, 'dim'],
  [/^(?:0|h)\/?7?$/, 'm7b5'],
  [/^\+/, 'aug'],
  [/^7\+$/, 'aug7'],
  [/^(\d+)\+$/, '$1#5'],
  [/^(\d+)-(?=\d)/, '$1b'],
  [/^(?=[24]$)/, 'add'],
  [/omit/, 'no'],
]

// `shift` is how many fifths further on it is written.
export function chordSymbol(harmony: XmlElement, shift: number): string {
  // MuseScore 4.6 and later put what the symbol says in a `harmonyInfo`.
  const info = child(harmony, 'harmonyInfo') ?? harmony
  const name = childText(info, 'name') ?? ''
  const root = childNumber(info, 'root')
  const bass = childNumber(info, 'bass') ?? childNumber(info, 'base')
  // Text that names no chord, such as "N.C.", is a symbol of its own.
  if (root === undefined) return name
  const suffix = SPELLINGS.reduce(
    (text, [written, usual]) => text.replace(written, usual),
    name,
  )
  const slash = bass === undefined ? '' : `/${spellingText(bass + shift)}`
  return spellingText(root + shift) + suffix + slash
}
