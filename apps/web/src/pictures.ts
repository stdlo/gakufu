// The small pictures of what a command puts on the page, as what is drawn: a
// note that is there already is soft, and what the command puts on it is in
// full ink. `Picture.tsx` draws them.

import type { Arpeggio, DurationBase, Hairpin } from '@gakufu/core'

// The size a picture is drawn in. A staff is `STAFF` high, which is also the
// size that the music font is written in to go with it.
export const PICTURE_WIDTH = 56
export const PICTURE_HEIGHT = 40
const STAFF = 20
const MIDDLE = PICTURE_WIDTH / 2

export type Ink =
  // A character of the music font, centred at `x` with its origin at `y`.
  | { glyph: string; x: number; y: number; size?: number; soft?: true }
  // A path, drawn as a line.
  | { line: string; soft?: true; isThick?: true }
  // Words in the font that the page has its words in.
  | { words: string; x: number; y: number; size: number; isUpright?: true }

export type Picture = Ink[]

// Each length's note in the music font.
export const LENGTH_GLYPH: Record<DurationBase, string> = {
  '64th': '\uE1DD',
  '32nd': '\uE1DB',
  '16th': '\uE1D9',
  eighth: '\uE1D7',
  quarter: '\uE1D5',
  half: '\uE1D3',
  whole: '\uE1D2',
}

// The signs of the music font on a button.
export const DOT = '\uE1E7'
export const SHARP = '\uE262'
export const FLAT = '\uE260'
export const REST = '\uE4E5'

const NOTE_UP = '\uE1D5'
const NOTE_DOWN = '\uE1D6'
const HEAD = '\uE0A4'
const SLASH_HEAD = '\uE101'
const NOTE = { size: STAFF, soft: true } as const
// The size of a note that has a small sign, for the sign to be seen well: the
// end of its stem is outside the picture.
const LARGE = 30

// The character of the music font for each mark that is one.
export const SIGN = {
  staccato: '\uE4A2',
  staccatissimo: '\uE4A6',
  tenuto: '\uE4A4',
  accent: '\uE4A0',
  marcato: '\uE4AC',
  fermata: '\uE4C0',
  breath: '\uE4CE',
  caesura: '\uE4D1',
  trill: '\uE566',
  mordent: '\uE56D',
  invertedMordent: '\uE56C',
  turn: '\uE567',
  invertedTurn: '\uE568',
  pedal: '\uE650',
  segno: '\uE047',
  coda: '\uE048',
  flat: '\uE260',
  natural: '\uE261',
  sharp: '\uE262',
} as const

const LETTER_GLYPHS: Record<string, string> = {
  p: '\uE520',
  m: '\uE521',
  f: '\uE522',
  r: '\uE523',
  s: '\uE524',
  z: '\uE525',
}

// A sign over a note, or over what is said to be there.
export function overNote(sign: string, y = 16): Picture {
  return [
    { glyph: NOTE_DOWN, x: MIDDLE, y: 27, size: LARGE, soft: true },
    { glyph: sign, x: MIDDLE, y, size: LARGE },
  ]
}

// A sign after a note, over the staff or through its top line.
export function afterNote(sign: string): Picture {
  return [
    { glyph: NOTE_UP, x: 18, y: 35, size: LARGE, soft: true },
    { glyph: sign, x: 38, y: 20, size: LARGE },
  ]
}

// A sign by itself.
export function signAlone(sign: string, y = 30): Picture {
  return [{ glyph: sign, x: MIDDLE, y, size: 26 }]
}

export function dynamicPicture(letters: string): Picture {
  const glyphs = [...letters].map((letter) => LETTER_GLYPHS[letter]).join('')
  return [{ glyph: glyphs, x: MIDDLE, y: 26, size: 28 }]
}

export function wordsPicture(words: string, isUpright?: true): Picture {
  const size = words.length > 9 ? 10 : words.length > 6 ? 13 : 16
  return [
    {
      words,
      x: MIDDLE,
      y: 25,
      size,
      ...(isUpright && { isUpright }),
    },
  ]
}

export const HAIRPIN_PICTURE: Record<Hairpin, Picture> = {
  crescendo: [{ line: 'M48 13L8 20L48 27' }],
  diminuendo: [{ line: 'M8 13L48 20L8 27' }],
}

export const PARENTHESES_PICTURE: Picture = [
  { glyph: HEAD, x: MIDDLE, y: 20, size: 26, soft: true },
  { glyph: '\uE0F5', x: 19, y: 20, size: 26 },
  { glyph: '\uE0F6', x: 37, y: 20, size: 26 },
]

export const LARGER_HEAD_PICTURE: Picture = [
  { glyph: HEAD, x: 18, y: 24, ...NOTE },
  { glyph: HEAD, x: 36, y: 24, size: 32 },
]

// The wavy line before a chord, and an arrow at its foot where it goes down.
export function arpeggioPicture(way: Arpeggio): Picture {
  const wave =
    'M20 5q-4 2.5 0 5t0 5t0 5t0 5t0 5' +
    (way === 'down' ? 'v4M16.5 31L20 36L23.5 31' : 't0 5')
  return [
    { line: wave },
    { glyph: HEAD, x: 34, y: 11, ...NOTE },
    { glyph: HEAD, x: 34, y: 21, ...NOTE },
    { glyph: HEAD, x: 34, y: 31, ...NOTE },
  ]
}

const WAVE_UP =
  'M17 25q1.5 -3.5 3.5 -2.5t3.5 -2.5t3.5 -2.5t3.5 -2.5t3.5 -2.5t3.5 -2.5'

export function glissandoPicture(kind: 'straight' | 'wavy'): Picture {
  return [
    { glyph: HEAD, x: 10, y: 28, ...NOTE },
    { line: kind === 'straight' ? 'M17 25L39 13' : WAVE_UP },
    { glyph: HEAD, x: 46, y: 11, ...NOTE },
  ]
}

const STROKES = ['', '\uE220', '\uE221', '\uE222']

export function tremoloPicture(strokes: number): Picture {
  return [
    { glyph: NOTE_UP, x: MIDDLE, y: 34, ...NOTE },
    { glyph: STROKES[strokes] ?? '', x: MIDDLE + 2.6, y: 23, size: STAFF },
  ]
}

export function tremoloBetweenPicture(strokes: number): Picture {
  const bars = Array.from({ length: strokes }, (_, index) => {
    const y = 12 + index * 6
    return `M21 ${y + 2}L38 ${y - 2}`
  })
  return [
    { glyph: NOTE_UP, x: 13, y: 36, ...NOTE },
    { glyph: NOTE_UP, x: 43, y: 32, ...NOTE },
    { line: bars.join(''), isThick: true },
  ]
}

// Small notes before a note, each so many steps over it, with a stroke through
// the stem of the first where they are played before the beat.
export function gracePicture(steps: number[], isSlashed: boolean): Picture {
  const y = 28
  const from = MIDDLE + 6 - steps.length * 9
  const small = steps.map((step, index): Ink => ({
    glyph: isSlashed && index === 0 ? '\uE560' : '\uE562',
    x: from + index * 9,
    y: y - step * 2.5,
    size: STAFF * 1.1,
  }))
  return [...small, { glyph: NOTE_UP, x: MIDDLE + 12, y, ...NOTE }]
}

// The wavy line that goes on after a trill.
export const TRILL_LINE_PICTURE: Picture = [
  { glyph: SIGN.trill, x: 12, y: 24, size: 22, soft: true },
  { glyph: '\uEAA4\uEAA4\uEAA4\uEAA4', x: 36, y: 22, size: 22 },
]

// An accidental over the sign of an ornament.
export function ornamentSignPicture(sign: string): Picture {
  return [
    { glyph: SIGN.turn, x: MIDDLE, y: 34, size: 24, soft: true },
    { glyph: sign, x: MIDDLE, y: 16, size: 18 },
  ]
}

const OCTAVE_GLYPH = {
  '8va': '\uE511',
  '8vb': '\uE51C',
  '15ma': '\uE515',
  '15mb': '\uE51D',
}

// An octave line, over its notes or under them.
export function octaveLinePicture(kind: keyof typeof OCTAVE_GLYPH): Picture {
  const isOver = kind === '8va' || kind === '15ma'
  const y = isOver ? 13 : 36
  const at = isOver ? y - 5 : y - 2
  const end = isOver ? `v6` : `v-6`
  return [
    { glyph: OCTAVE_GLYPH[kind], x: 13, y, size: 18 },
    { line: `M25 ${at}h4m3 0h4m3 0h4m3 0h5${end}` },
    { glyph: HEAD, x: 14, y: isOver ? 30 : 12, ...NOTE },
    { glyph: HEAD, x: 30, y: isOver ? 27 : 15, ...NOTE },
    { glyph: HEAD, x: 46, y: isOver ? 24 : 18, ...NOTE },
  ]
}

// A note on lines over its staff, with the arrow of an octave down.
export const FEWER_LEDGERS_PICTURE: Picture = [
  { line: 'M12 13h16M12 19h16M12 25h16', soft: true },
  { line: 'M2 32h36', soft: true },
  { glyph: HEAD, x: 20, y: 13, ...NOTE },
  { line: 'M46 10v20M42 25l4 5l4 -5' },
]

// The slashes that stand for a rhythm the player makes up, and those that have
// stems for one that is written.
export const SLASHES_PICTURE: Picture = [10, 22, 34, 46].map((x) => ({
  glyph: SLASH_HEAD,
  x,
  y: 21,
  size: STAFF,
}))

export const RHYTHM_SLASHES_PICTURE: Picture = [
  ...[12, 26, 42].map((x) => ({ glyph: SLASH_HEAD, x, y: 28, size: STAFF })),
  { line: 'M16 25V9M30 25V9M46 25V9' },
  { line: 'M16 9.5H30', isThick: true },
]

const FINGER_GLYPHS: Record<string, string> = {
  '0': '\uED10',
  '1': '\uED11',
  '2': '\uED12',
  '3': '\uED13',
  '4': '\uED14',
  '5': '\uED15',
  p: '\uED17',
  i: '\uED19',
  m: '\uED1A',
  a: '\uED1B',
}

export function fingerPicture(finger: string): Picture {
  return overNote(FINGER_GLYPHS[finger] ?? '', 17)
}

export const CIRCLED_FINGER_PICTURE: Picture = [
  ...fingerPicture('3').map((ink) =>
    'glyph' in ink && !ink.soft ? { ...ink, y: 13, size: 17 } : ink,
  ),
  { line: 'M28 2.5a7 7 0 1 0 .01 0z' },
]

// Words by a note, over it or under it.
export function wordsAtNotePicture(words: string, side: 'above' | 'below') {
  const isOver = side === 'above'
  const picture: Picture = [
    {
      words,
      x: MIDDLE,
      y: isOver ? 11 : 37,
      size: 13,
      ...(isOver && { isUpright: true }),
    },
    { glyph: HEAD, x: 16, y: isOver ? 28 : 14, ...NOTE },
    { glyph: HEAD, x: 40, y: isOver ? 24 : 18, ...NOTE },
  ]
  return picture
}

// The marks of a guitarist's hand are drawn between the numbers of frets.
function frets(from: string, to: string, ...inks: Ink[]): Picture {
  return [
    { words: from, x: 12, y: 32, size: 15, isUpright: true },
    ...(to === ''
      ? []
      : [
          {
            words: to,
            x: 44,
            y: 32,
            size: 15,
            isUpright: true,
          } as const,
        ]),
    ...inks,
  ]
}

export const HAMMER_PICTURE = frets('5', '7', {
  line: 'M13 16q15 -12 30 0',
})
export const PULL_PICTURE = frets('7', '5', { line: 'M13 16q15 -12 30 0' })
export const SLIDE_PICTURE = frets('5', '7', { line: 'M20 31L36 23' })

// A slide into a note from no other, or off it to none.
export function slideAlonePicture(
  end: 'slideIn' | 'slideOut',
  way: 'up' | 'down',
): Picture {
  const line = way === 'up' ? 'l14 -9' : 'l14 9'
  const y = way === 'up' ? 31 : 22
  return end === 'slideIn'
    ? [
        { line: `M12 ${y}${line}` },
        { words: '7', x: 36, y: 32, size: 15, isUpright: true },
      ]
    : [
        { words: '7', x: 20, y: 32, size: 15, isUpright: true },
        { line: `M28 ${y}${line}` },
      ]
}

// A bend: an arrow up from its fret, down again where the string is let go,
// and straight where it is bent before it is struck.
export function bendPicture(
  amount: string,
  how?: 'released' | 'before',
): Picture {
  const up = how === 'before' ? 'M20 28V14' : 'M20 28q12 0 12 -14'
  const top = how === 'before' ? 20 : 32
  const down = how === 'released' ? `M${top} 14q8 0 10 14` : ''
  return [
    { words: '7', x: 12, y: 32, size: 15, isUpright: true },
    { line: `${up}${down}M${top - 3} 18l3 -4l3 4` },
    { words: amount, x: top, y: 10, size: 10, isUpright: true },
  ]
}

const LINES = 'M4 10H52M4 15H52M4 20H52M4 25H52M4 30H52'
const STAFF_LINES: Ink = { line: LINES, soft: true }

// The places of a treble staff that sharps and flats are written on, in lines
// and spaces down from the top line.
const SHARP_PLACES = [0, 3, -1, 2, 5, 1, 4]
const FLAT_PLACES = [4, 1, 5, 2, 6, 3, 7]

export function keyPicture(fifths: number): Picture {
  const places = fifths < 0 ? FLAT_PLACES : SHARP_PLACES
  const glyph = fifths < 0 ? SIGN.flat : SIGN.sharp
  const count = Math.abs(fifths)
  const from = MIDDLE - (count - 1) * 3
  const signs = places.slice(0, count).map((place, index) => ({
    glyph,
    x: from + index * 6,
    y: 10 + place * 2.5,
    size: STAFF,
  }))
  return [STAFF_LINES, ...signs]
}

function digits(number: number): string {
  return [...String(number)]
    .map((digit) => String.fromCodePoint(0xe080 + Number(digit)))
    .join('')
}

export function timePicture(beats: number, beatType: number): Picture {
  return [
    STAFF_LINES,
    { glyph: digits(beats), x: MIDDLE, y: 15, size: STAFF },
    { glyph: digits(beatType), x: MIDDLE, y: 25, size: STAFF },
  ]
}

// A clef and the line of the staff it stands on.
export function clefPicture(glyph: string, y: number): Picture {
  return [STAFF_LINES, { glyph, x: MIDDLE, y, size: STAFF }]
}

export function tempoPicture(beats: string): Picture {
  return [
    { glyph: NOTE_UP, x: 12, y: 28, size: STAFF * 0.9 },
    { words: `= ${beats}`, x: 34, y: 27, size: 14, isUpright: true },
  ]
}

export function boxedPicture(letter: string): Picture {
  return [
    { words: letter, x: MIDDLE, y: 26, size: 17, isUpright: true },
    { line: 'M18 9H38V31H18Z' },
  ]
}

const BAR = 'M8 10H48M8 15H48M8 20H48M8 25H48M8 30H48M8 10V30M48 10V30'
const PLUS = 'v8m-4 -4h8'

// A measure, and one that is added on a side of it.
export function addedMeasurePicture(side: 'before' | 'after'): Picture {
  const [own, added] = side === 'after' ? [4, 32] : [32, 4]
  const measure = (x: number) =>
    [12, 17, 22, 27].map((y) => `M${x} ${y}h20`).join('') +
    `M${x} 12v15M${x + 20} 12v15`
  return [
    { line: measure(own), soft: true },
    { line: `M${added} 12h20v15h-20z` },
    { line: `M${added + 10} 15.5${PLUS}` },
  ]
}

export const DELETED_MEASURE_PICTURE: Picture = [
  { line: BAR, soft: true },
  { line: 'M20 12L36 28M36 12L20 28' },
]

export const PICKUP_PICTURE: Picture = [
  { line: 'M24 10H52M24 15H52M24 20H52M24 25H52M24 30H52', soft: true },
  { line: 'M24 10V30', soft: true },
  { glyph: NOTE_UP, x: 14, y: 28, size: STAFF },
]

export const LINE_BREAK_PICTURE: Picture = [
  { line: 'M6 12H44M6 17H44', soft: true },
  { line: 'M46 8V24H16M21 19l-5 5l5 5' },
]

export const REPEATS_PICTURE: Picture = [
  STAFF_LINES,
  { glyph: '\uE040', x: 10, y: 30, size: STAFF },
  { glyph: '\uE041', x: 46, y: 30, size: STAFF },
]

export function endingPicture(number: 1 | 2): Picture {
  return [
    { line: 'M8 21V9H48' + (number === 1 ? 'V21' : '') },
    { words: `${number}.`, x: 18, y: 22, size: 13, isUpright: true },
    { line: 'M4 27H52M4 32H52M4 37H52', soft: true },
  ]
}

export function lengthPicture(base: DurationBase): Picture {
  return [{ glyph: LENGTH_GLYPH[base], x: MIDDLE, y: 33, size: 24 }]
}

export const TRIPLET_PICTURE: Picture = [
  { glyph: HEAD, x: 14, y: 34, ...NOTE },
  { glyph: HEAD, x: 26, y: 34, ...NOTE },
  { glyph: HEAD, x: 38, y: 34, ...NOTE },
  { line: 'M16.5 33V17M28.5 33V17M40.5 33V17', soft: true },
  { line: 'M16.5 18H40.5', isThick: true, soft: true },
  { glyph: '\uE883', x: MIDDLE, y: 13, size: 24 },
]

// Two notes on one stem's place, with the voice's own in full ink.
export function voicePicture(voice: 1 | 2): Picture {
  const upper: Ink = { glyph: NOTE_UP, x: MIDDLE, y: 20, size: STAFF }
  const lower: Ink = { glyph: NOTE_DOWN, x: MIDDLE - 5, y: 26, size: STAFF }
  return voice === 1
    ? [upper, { ...lower, soft: true }]
    : [{ ...upper, soft: true }, lower]
}

export const PLAY_IN_PICTURE: Picture = [
  { line: 'M10 8H46V32H10ZM22 8V32M34 8V32' },
  { line: 'M20 9V22M24 9V22M32 9V22M36 9V22', isThick: true },
]

export const ERASE_PICTURE: Picture = [
  { line: 'M22 11H42V29H22L14 20ZM27 16L35 24M35 16L27 24' },
]
