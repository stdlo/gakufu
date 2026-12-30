// Writes a chord or rest of a MuseScore file as MusicXML notes.

import type { Reporter } from '../musicxml/report.ts'
import {
  child,
  childNumber,
  childrenNamed,
  childText,
  element,
  type XmlElement,
} from '../musicxml/xml.ts'
import {
  fifthsFromStart,
  octaveLineShift,
  startingTransposition,
  type MuseScorePart,
  type PartStaff,
} from './part.ts'
import { isGraceAfter, otherEnd, type Placed, type Point } from './timeline.ts'
import { plainText, writePitch } from './values.ts'

// Where a chord is, and what it belongs to.
export type ChordPlace = {
  part: MuseScorePart
  staff: PartStaff
  // Its voice on its staff, from 0.
  voice: number
  // Whether its staff has more than one voice in the measure.
  isAmongVoices: boolean
  measure: number
  reporter: Reporter
  // The arpeggio sign of a chord in a voice over this one that is drawn
  // down past a chord here.
  arpeggioFromAbove?: XmlElement | undefined
  // The `Breath` that stands after the chord: a breath mark or a caesura.
  breath?: XmlElement | undefined
  // The chord or rest after it in its voice.
  next?: XmlElement | undefined
}

// The words an articulation's name is made of, such as those of
// "articAccentStaccatoAbove".
const ARTICULATIONS: Record<string, string> = {
  Staccatissimo: 'staccatissimo',
  Staccato: 'staccato',
  Tenuto: 'tenuto',
  Accent: 'accent',
  Marcato: 'strong-accent',
}

// The text styles a `Fingering` may have other than a plain finger's, by
// MuseScore 4's name for each and MuseScore 3's.
const PLUCKING_FINGER = ['guitar_fingering_rh', 'RH Guitar Fingering']
const STRING_NUMBER = ['string_number', 'String Number']

// The two signs of the music font that MuseScore puts round a head.
const PARENTHESES = ['noteheadParenthesisLeft', 'noteheadParenthesisRight']

const ORNAMENTS: Record<string, string> = {
  ornamentTrill: 'trill-mark',
  ornamentTurn: 'turn',
  ornamentTurnInverted: 'inverted-turn',
  ornamentMordent: 'mordent',
  ornamentShortTrill: 'inverted-mordent',
}

// The accidentals over or under an ornament, by MusicXML's name for each.
const ACCIDENTAL_MARKS: Record<string, string> = {
  accidentalDoubleFlat: 'flat-flat',
  accidentalFlat: 'flat',
  accidentalNatural: 'natural',
  accidentalSharp: 'sharp',
  accidentalDoubleSharp: 'double-sharp',
}

// Marks on a chord or a note that the model has no place for, by the
// MusicXML name the report knows them under.
const DROPPED: Record<string, string> = {
  ArpeggioBracket: 'non-arpeggiate',
  Symbol: 'symbol',
  LaissezVib: 'let-ring',
}

// A tremolo's subtype says the notes it is played in: `r8` is one stroke
// through a stem, and `c8` one between two chords.
const TREMOLO_STROKES: Record<string, number> = { 8: 1, 16: 2, 32: 3, 64: 4 }

// The direction each subtype of an arpeggio sign that spreads its chord
// says: the plain sign says none.
const ARPEGGIO_DIRECTIONS: Record<string, string | undefined> = {
  '0': undefined,
  '1': 'up',
  '2': 'down',
}

// What says how a chord is drawn, or is read elsewhere.
const READ_ELSEWHERE = [
  'Arpeggio',
  'Bend',
  'ChordLine',
  'Tremolo',
  'TremoloSingleChord',
  'TremoloTwoChord',
  'Lyrics',
  'Note',
  'BeamMode',
  'StemDirection',
  'Stem',
  'StemSlash',
  'Hook',
  'NoteDot',
  'Accidental',
  'Events',
]

// `fermata` is the `Fermata` that stands before the chord in its voice, and
// `trill` the `Trill` of a trill's line that starts there.
export function writeChord(
  place: ChordPlace,
  placed: Placed,
  fermata?: XmlElement,
  trill?: XmlElement,
): XmlElement[] {
  const { element: chord, tick } = placed
  const { part, staff } = place
  if (isGraceAfter(chord)) {
    place.reporter.dropped(
      'Grace notes with no note after them in their measure',
      place.measure,
      childrenNamed(chord, 'Note').length,
    )
    return []
  }
  // Only an acciaccatura has the stroke through its stem.
  const isSlashed = child(chord, 'acciaccatura') !== undefined
  const lead =
    placed.grace === undefined
      ? []
      : [element('grace', isSlashed ? { slash: 'yes' } : {})]
  const marks = writeMarks(place, placed, fermata, trill)
  if (chord.name !== 'Chord') {
    const fillsMeasure = placed.value === undefined
    const rest = element('rest', fillsMeasure ? { measure: 'yes' } : {})
    const isHidden = childText(chord, 'visible') === '0'
    return [
      element('note', isHidden ? { 'print-object': 'no' } : {}, [
        ...lead,
        rest,
        ...writeLength(place, placed, 'full'),
        ...marks,
      ]),
    ]
  }
  const point = { measure: place.measure, tick }
  const shift =
    octaveLineShift(staff, point) - startingTransposition(part).chromatic
  return childrenNamed(chord, 'Note').map((note, index) => {
    const spelling = childNumber(note, 'tpc2') ?? childNumber(note, 'tpc')
    const isSmall = [chord, note].some(
      (sized) => childText(sized, 'small') === '1',
    )
    // A slash is never played, small or not.
    const isSlash = childText(note, 'head') === 'slash'
    const isCue = isSmall && !isSlash && childText(note, 'play') === '0'
    return element('note', {}, [
      ...lead,
      ...(isCue ? [element('cue')] : []),
      ...(index > 0 ? [element('chord')] : []),
      part.isDrums
        ? element('unpitched')
        : writePitch(
            (childNumber(note, 'pitch') ?? 0) + shift,
            (spelling ?? 14) + fifthsFromStart(part, point),
          ),
      ...writeLength(place, placed, isSmall ? 'cue' : 'full'),
      ...(isInParentheses(note)
        ? [element('notehead', { parentheses: 'yes' }, 'normal')]
        : []),
      ...(isSlash ? [element('notehead', {}, 'slash')] : []),
      ...writeNoteMarks(place, note),
      ...writeChordLines(chord),
      ...(index === 0 ? marks : []),
    ])
  })
}

function isInParentheses(note: XmlElement): boolean {
  const signs = childrenNamed(note, 'Symbol').map((sign) =>
    childText(sign, 'name'),
  )
  return PARENTHESES.every((side) => signs.includes(side))
}

function writeLength(
  place: ChordPlace,
  { element: chord, ticks, value, tuplet, grace }: Placed,
  size: 'full' | 'cue',
): XmlElement[] {
  const { staff, voice } = place
  // A rest is kept on its voice's own staff, wherever it is drawn.
  const isMoved = chord.name === 'Chord'
  const move = isMoved ? (childNumber(chord, 'staffMove') ?? 0) : 0
  return [
    ...(grace === undefined ? [element('duration', {}, ticks)] : []),
    // MuseScore gives a staff four voices.
    element('voice', {}, (staff.number - 1) * 4 + voice + 1),
    ...(value
      ? [
          // The two chords of a tremolo between them have the length of
          // both as their type, which is how MusicXML writes them too.
          element(
            'type',
            size === 'cue' ? { size } : {},
            isInTremoloPair(chord)
              ? (childText(chord, 'durationType') ?? value.type)
              : value.type,
          ),
          ...Array.from({ length: value.dots }, () => element('dot')),
        ]
      : []),
    ...(tuplet
      ? [
          element('time-modification', {}, [
            element('actual-notes', {}, tuplet.actual),
            element('normal-notes', {}, tuplet.normal),
          ]),
        ]
      : []),
    ...(isMoved ? writeStem(place, chord, move) : []),
    element('staff', {}, staff.number + move),
  ]
}

// The two chords of a tremolo between them each have, beside the type they
// are drawn with, a length of their own.
function isInTremoloPair(chord: XmlElement): boolean {
  return chord.name === 'Chord' && child(chord, 'duration') !== undefined
}

// Which way a stem points, as MuseScore draws it: none, the way it was turned, or
// with several voices on the staff by the voice, or from a chord on the other
// staff towards its own. Otherwise it goes by the height of the notes, which
// tells voices apart no more than they do.
function writeStem(
  { voice, isAmongVoices }: ChordPlace,
  chord: XmlElement,
  move: number,
): XmlElement[] {
  if (childText(chord, 'noStem') === '1') return [element('stem', {}, 'none')]
  const turned = childText(chord, 'StemDirection')
  if (turned === 'up' || turned === 'down') {
    return [element('stem', {}, turned)]
  }
  if (isAmongVoices) {
    return [element('stem', {}, voice % 2 === 0 ? 'up' : 'down')]
  }
  return move === 0 ? [] : [element('stem', {}, move > 0 ? 'up' : 'down')]
}

function writeNoteMarks(place: ChordPlace, note: XmlElement): XmlElement[] {
  const isTied = childrenNamed(note, 'Spanner').some(
    (spanner) => child(spanner, 'Tie') && child(spanner, 'next'),
  )
  const fret = childNumber(note, 'fret')
  const string = childNumber(note, 'string')
  // MuseScore works out a string and fret for every note of a stringed
  // instrument. Only a tablature staff shows them.
  const hasPosition =
    place.staff.isTablature && fret !== undefined && string !== undefined
  const technical = [
    ...(hasPosition
      ? [element('string', {}, string + 1), element('fret', {}, fret)]
      : []),
    ...childrenNamed(note, 'Fingering').flatMap((mark) =>
      writeFingering(place, mark),
    ),
    ...childrenNamed(note, 'Bend').flatMap(writeBend),
    ...childrenNamed(note, 'Spanner').flatMap((spanner) =>
      writeBendTo(place, note, spanner),
    ),
  ]
  return [
    ...(isTied ? [element('tie', { type: 'start' })] : []),
    element('notations', {}, [
      ...(technical.length > 0 ? [element('technical', {}, technical)] : []),
      ...droppedMarks(place, note),
    ]),
  ]
}

function bendElement(halfSteps: number, kind?: string): XmlElement {
  return element('bend', {}, [
    element('bend-alter', {}, halfSteps),
    ...(kind ? [element(kind)] : []),
  ])
}

// A `Bend` is a curve of points through its note, each with a pitch in
// hundredths of a whole tone: up to its highest from the first of them, or
// there already, and back where its last is lower.
function writeBend(bend: XmlElement): XmlElement[] {
  const pitches = childrenNamed(bend, 'point').map(
    ({ attributes }) => Number(attributes['pitch']) / 50,
  )
  const highest = Math.max(0, ...pitches)
  if (!highest) return []
  const isBefore = pitches[0] === highest
  const isReleased = (pitches.at(-1) ?? highest) < highest
  return [
    bendElement(highest, isBefore ? 'pre-bend' : undefined),
    ...(isReleased ? [bendElement(-highest, 'release')] : []),
  ]
}

// The kinds of MuseScore's `GuitarBend`, which goes from one note to another:
// up to the next, whose pitch says how far, and by a quarter tone to none.
const BEND_TO_NEXT = '0'
const SLIGHT_BEND = '3'

// A bend that starts on a note. The note it goes up to stays a note of its
// own, and so is plucked again.
function writeBendTo(
  { reporter, measure, next }: ChordPlace,
  note: XmlElement,
  spanner: XmlElement,
): XmlElement[] {
  if (spanner.attributes['type'] !== 'GuitarBend') return []
  const bend = child(spanner, 'GuitarBend')
  if (!bend) return []
  const kind = childText(bend, 'guitarBendType')
  if (kind === SLIGHT_BEND) return [bendElement(0.5)]
  const pitchOf = (of: XmlElement | undefined) => childNumber(of, 'pitch') ?? 0
  const reached = next && childrenNamed(next, 'Note').map(pitchOf)
  const rise = Math.max(...(reached ?? [])) - pitchOf(note)
  if (kind !== BEND_TO_NEXT || !(rise > 0) || !Number.isFinite(rise)) {
    reporter.dropped(
      'Bends from a small note, down to a note, and by a bar',
      measure,
    )
    return []
  }
  reporter.changed('Notes that a bend goes up to, now plucked again', measure)
  return [bendElement(rise)]
}

// A finger is written as MuseScore exports it: a plucking finger by its
// style, or by its letter under the plain style.
function writeFingering(
  { reporter, measure, part }: ChordPlace,
  mark: XmlElement,
): XmlElement[] {
  const style = childText(mark, 'style') ?? ''
  const text = plainText(child(mark, 'text'))
  const placement = childText(mark, 'placement')
  const attributes: Record<string, string> = placement ? { placement } : {}
  if (STRING_NUMBER.includes(style)) {
    // A piano has no strings to name, so the number is of a finger.
    const instrument = childText(part.instrument, 'instrumentId')
    if (instrument?.startsWith('keyboard')) {
      return [element('string', attributes, text)]
    }
    reporter.dropped('String numbers', measure)
    return []
  }
  const isPlucking =
    PLUCKING_FINGER.includes(style) ||
    (style === '' && ['p', 'i', 'm', 'a', 'c'].includes(text))
  return [element(isPlucking ? 'pluck' : 'fingering', attributes, text)]
}

// A fermata is under its note where the file says so, and where it says
// nothing under a second or fourth voice, as MuseScore draws it.
function writeFermata({ voice }: ChordPlace, fermata: XmlElement): XmlElement {
  const placement =
    childText(fermata, 'placement') ?? (voice % 2 === 1 ? 'below' : 'above')
  const type = placement === 'below' ? 'inverted' : 'upright'
  const shape = childText(fermata, 'subtype') ?? ''
  // Any shape but the plain one is one the model has not: the MusicXML
  // reader makes it a plain one and reports it, whatever its name.
  const isPlain = /^fermata(Above|Below)$/.test(shape)
  return element('fermata', { type }, isPlain ? '' : shape)
}

function writeMarks(
  place: ChordPlace,
  placed: Placed,
  fermata: XmlElement | undefined,
  trill: XmlElement | undefined,
): XmlElement[] {
  const chord = placed.element
  return [
    element('notations', {}, [
      ...(fermata ? [writeFermata(place, fermata)] : []),
      ...(trill ? [writeTrillLine(trill)] : []),
      ...childrenNamed(chord, 'Spanner').flatMap((spanner) =>
        writeSlur(place, placed, spanner),
      ),
      ...childrenNamed(chord, 'Articulation').flatMap((mark) =>
        writeArticulation(place, mark),
      ),
      ...writeTremolos(chord),
      ...writeArpeggio(place, chord),
      ...(place.breath ? [writeBreath(place.breath)] : []),
      ...droppedMarks(place, chord),
    ]),
    ...childrenNamed(chord, 'Lyrics').map(writeLyric),
  ]
}

// A chord's tremolo: strokes through its stem, or to the chord after it.
// MuseScore 3 called both `Tremolo`. The second chord of a tremolo between
// two has none of its own, and says in MusicXML where the tremolo stops.
function writeTremolos(chord: XmlElement): XmlElement[] {
  const marks = ['Tremolo', 'TremoloSingleChord', 'TremoloTwoChord'].flatMap(
    (name) => childrenNamed(chord, name),
  )
  const written = marks.map((mark) => {
    const [, kind, notes] =
      /^([rc])(\d+)$/.exec(childText(mark, 'subtype') ?? '') ?? []
    const type = kind === 'c' ? 'start' : 'single'
    return element('tremolo', { type }, TREMOLO_STROKES[notes ?? ''] ?? 0)
  })
  if (isInTremoloPair(chord) && marks.length === 0) {
    written.push(element('tremolo', { type: 'stop' }))
  }
  return written.length > 0 ? [element('ornaments', {}, written)] : []
}

// Every shape of caesura is the model's caesura, and every other breath
// sign its comma.
function writeBreath(breath: XmlElement): XmlElement {
  const isCaesura = (childText(breath, 'symbol') ?? '').startsWith('caesura')
  return element('articulations', {}, [
    element(isCaesura ? 'caesura' : 'breath-mark'),
  ])
}

// The sign before a spread chord. Only the plain sign and the two with an
// arrow are a spread: a bracket says the notes are struck together.
function writeArpeggio(place: ChordPlace, chord: XmlElement): XmlElement[] {
  const own = childrenNamed(chord, 'Arpeggio')
  const signs =
    own.length === 0 && place.arpeggioFromAbove
      ? [place.arpeggioFromAbove]
      : own
  return signs.flatMap((arpeggio) => {
    const subtype = childText(arpeggio, 'subtype') ?? '0'
    if (!Object.hasOwn(ARPEGGIO_DIRECTIONS, subtype)) {
      return droppedMark(place, 'ArpeggioBracket')
    }
    const direction = ARPEGGIO_DIRECTIONS[subtype]
    return [element('arpeggiate', direction ? { direction } : {})]
  })
}

// The accidentals a file has with an ornament, each over it or under it.
function ornamentAccidentals(ornament: XmlElement): XmlElement[] {
  return childrenNamed(ornament, 'Accidental').map((accidental) =>
    element(
      'accidental-mark',
      { placement: childText(accidental, 'placement') ?? 'above' },
      ACCIDENTAL_MARKS[childText(accidental, 'subtype') ?? ''] ?? 'other',
    ),
  )
}

// A trill that a file has as a line over its note, with the accidental
// the line's own ornament has.
function writeTrillLine(trill: XmlElement): XmlElement {
  const ornament = child(trill, 'Ornament')
  return element('ornaments', {}, [
    element('trill-mark'),
    ...(ornament ? ornamentAccidentals(ornament) : []),
    element('wavy-line', { type: 'start' }),
    element('wavy-line', { type: 'stop' }),
  ])
}

// `mark` is an `Articulation`, or an `Ornament`, which MuseScore 3 wrote as
// an `Articulation` too.
function writeArticulation(
  { reporter, measure }: ChordPlace,
  mark: XmlElement,
): XmlElement[] {
  const name = childText(mark, 'subtype') ?? ''
  const ornament = ORNAMENTS[name]
  if (ornament) {
    return [
      element('ornaments', {}, [
        element(ornament),
        ...ornamentAccidentals(mark),
      ]),
    ]
  }
  const words: string[] = name.match(/(?:Soft)?[A-Z][a-z]+/g) ?? []
  const marks = Object.keys(ARTICULATIONS).filter((word) =>
    words.includes(word),
  )
  if (marks.length === 0) {
    reporter.dropped('Articulations and ornaments of other kinds', measure)
    return []
  }
  return [
    element(
      'articulations',
      {},
      marks.map((word) => element(ARTICULATIONS[word] ?? word)),
    ),
  ]
}

// The slides into a chord or off it by MuseScore's number for each.
const CHORD_LINES: Record<string, string> = {
  1: 'falloff',
  2: 'doit',
  3: 'plop',
  4: 'scoop',
}

// MuseScore has these lines on a chord, and MusicXML on each of its notes.
function writeChordLines(chord: XmlElement): XmlElement[] {
  const lines = childrenNamed(chord, 'ChordLine').map((line) =>
    element(CHORD_LINES[childText(line, 'subtype') ?? ''] ?? 'falloff'),
  )
  return lines.length > 0
    ? [element('notations', {}, [element('articulations', {}, lines)])]
    : []
}

// The start of a glissando from a note. MuseScore's wavy line is its
// subtype 1, and the note after is where the model ends every one. A
// straight one is a guitarist's slide too, as MuseScore exports it.
function writeGlissando(spanner: XmlElement): XmlElement {
  const isWavy = childText(child(spanner, 'Glissando'), 'subtype') === '1'
  return element(isWavy ? 'glissando' : 'slide', {
    type: 'start',
    'line-type': isWavy ? 'wavy' : 'solid',
  })
}

function droppedMarks(place: ChordPlace, parent: XmlElement): XmlElement[] {
  return parent.children.flatMap((mark) => {
    if (mark.name === 'Spanner') {
      const type = mark.attributes['type'] ?? ''
      const isElsewhere =
        Object.hasOwn(SLURS, type) || ['Tie', 'GuitarBend'].includes(type)
      if (isElsewhere || !child(mark, 'next')) return []
      if (type === 'Glissando') return [writeGlissando(mark)]
      return droppedMark(place, type)
    }
    if (mark.name === 'Ornament') return writeArticulation(place, mark)
    // The elements of a MuseScore file have a capital, and the settings of
    // each a small letter.
    const isElement = /^[A-Z]/.test(mark.name)
    if (!isElement || mark.name === 'Articulation') return []
    if (mark.name === 'Fingering' && parent.name === 'Note') return []
    if (mark.name === 'Symbol' && isInParentheses(parent)) {
      return PARENTHESES.includes(childText(mark, 'name') ?? '')
        ? []
        : droppedMark(place, mark.name)
    }
    return READ_ELSEWHERE.includes(mark.name)
      ? []
      : droppedMark(place, mark.name)
  })
}

function droppedMark(
  { reporter, measure }: ChordPlace,
  name: string,
): XmlElement[] {
  const known = DROPPED[name]
  if (known) return [element(known)]
  reporter.dropped(`MuseScore “${name}” elements`, measure)
  return []
}

// The spanners that MuseScore draws as a slur. One over a group of a guitar's
// hammer-ons and pull-offs says neither of the two: which each is follows from
// whether the next note is higher.
const SLURS: Record<string, string> = {
  Slur: 'slur',
  HammerOnPullOff: 'hammer-on',
}

// MuseScore writes at each end of a slur where the other end is. The number
// that pairs them in MusicXML is made of both places.
function writeSlur(
  { staff, voice, measure }: ChordPlace,
  { tick, grace }: Placed,
  spanner: XmlElement,
): XmlElement[] {
  const name = SLURS[spanner.attributes['type'] ?? '']
  if (!name) return []
  const isStart = child(spanner, 'next') !== undefined
  const side = isStart ? 'next' : 'prev'
  const location = child(child(spanner, side), 'location')
  const point = { measure, tick }
  const here = placeName(point, staff.number, voice, grace)
  const there = placeName(
    otherEnd(spanner, side, point) ?? point,
    staff.number + (childNumber(location, 'staves') ?? 0),
    voice + (childNumber(location, 'voices') ?? 0),
    childNumber(location, 'grace'),
  )
  return [
    element(name, {
      type: isStart ? 'start' : 'stop',
      number: isStart ? `${here} ${there}` : `${there} ${here}`,
    }),
  ]
}

function placeName(
  { measure, tick }: Point,
  staff: number,
  voice: number,
  grace: number | undefined,
): string {
  return [measure, Math.round(tick), staff, voice, grace ?? ''].join(':')
}

function writeLyric(lyric: XmlElement): XmlElement {
  const held = childText(lyric, 'ticks_f') ?? childText(lyric, 'ticks') ?? '0'
  return element(
    'lyric',
    { number: String((childNumber(lyric, 'no') ?? 0) + 1) },
    [
      element('syllabic', {}, childText(lyric, 'syllabic') ?? 'single'),
      element('text', {}, plainText(child(lyric, 'text'))),
      ...(/^0(\/|$)/.test(held) ? [] : [element('extend')]),
    ],
  )
}
