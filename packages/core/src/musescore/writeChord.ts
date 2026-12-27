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
import { otherEnd, type Placed, type Point } from './timeline.ts'
import { plainText, writePitch } from './values.ts'

// Where a chord is, and what it belongs to.
export type ChordPlace = {
  part: MuseScorePart
  staff: PartStaff
  // Its voice on its staff, from 0.
  voice: number
  measure: number
  reporter: Reporter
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

const ORNAMENTS: Record<string, string> = {
  ornamentTrill: 'trill-mark',
  ornamentTurn: 'turn',
  ornamentTurnInverted: 'inverted-turn',
  ornamentMordent: 'mordent',
  ornamentShortTrill: 'inverted-mordent',
}

// Marks on a chord or a note that the model has no place for, by the
// MusicXML name the report knows them under.
const DROPPED: Record<string, string> = {
  Arpeggio: 'arpeggiate',
  Tremolo: 'tremolo',
  TremoloSingleChord: 'tremolo',
  TremoloTwoChord: 'tremolo',
  Fingering: 'fingering',
  Symbol: 'symbol',
  Glissando: 'glissando',
  ChordLine: 'falloff',
  LaissezVib: 'let-ring',
}

// What says how a chord is drawn, or is read elsewhere.
const READ_ELSEWHERE = [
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

export function writeChord(place: ChordPlace, placed: Placed): XmlElement[] {
  const { element: chord, tick } = placed
  const { part, staff } = place
  const lead = placed.grace === undefined ? [] : [element('grace')]
  const written = writeLength(place, placed)
  const marks = writeMarks(place, placed)
  if (chord.name !== 'Chord') {
    const fillsMeasure = placed.value === undefined
    const rest = element('rest', fillsMeasure ? { measure: 'yes' } : {})
    return [element('note', {}, [...lead, rest, ...written, ...marks])]
  }
  const point = { measure: place.measure, tick }
  const shift =
    octaveLineShift(staff, point) - startingTransposition(part).chromatic
  return childrenNamed(chord, 'Note').map((note, index) => {
    const spelling = childNumber(note, 'tpc2') ?? childNumber(note, 'tpc')
    const isSmall = [chord, note].some(
      (sized) => childText(sized, 'small') === '1',
    )
    const isCue = isSmall && childText(note, 'play') === '0'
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
      ...written,
      ...writeNoteMarks(place, note),
      ...(index === 0 ? marks : []),
    ])
  })
}

function writeLength(
  { staff, voice }: ChordPlace,
  { element: chord, ticks, value, tuplet, grace }: Placed,
): XmlElement[] {
  // A rest is kept on its voice's own staff, wherever it is drawn.
  const isMoved = chord.name === 'Chord'
  const move = isMoved ? (childNumber(chord, 'staffMove') ?? 0) : 0
  return [
    ...(grace === undefined ? [element('duration', {}, ticks)] : []),
    // MuseScore gives a staff four voices.
    element('voice', {}, (staff.number - 1) * 4 + voice + 1),
    ...(value
      ? [
          element('type', {}, value.type),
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
    element('staff', {}, staff.number + move),
  ]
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
  return [
    ...(isTied ? [element('tie', { type: 'start' })] : []),
    element('notations', {}, [
      ...(hasPosition
        ? [
            element('technical', {}, [
              element('string', {}, string + 1),
              element('fret', {}, fret),
            ]),
          ]
        : []),
      ...droppedMarks(place, note),
    ]),
  ]
}

function writeMarks(place: ChordPlace, placed: Placed): XmlElement[] {
  const chord = placed.element
  return [
    element('notations', {}, [
      ...childrenNamed(chord, 'Spanner')
        .filter((spanner) => spanner.attributes['type'] === 'Slur')
        .map((spanner) => writeSlur(place, placed, spanner)),
      ...childrenNamed(chord, 'Articulation').flatMap((mark) =>
        writeArticulation(place, childText(mark, 'subtype') ?? ''),
      ),
      ...droppedMarks(place, chord),
    ]),
    ...childrenNamed(chord, 'Lyrics').map(writeLyric),
  ]
}

function writeArticulation(
  { reporter, measure }: ChordPlace,
  name: string,
): XmlElement[] {
  const ornament = ORNAMENTS[name]
  if (ornament) return [element(ornament)]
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

function droppedMarks(place: ChordPlace, parent: XmlElement): XmlElement[] {
  return parent.children.flatMap((mark) => {
    if (mark.name === 'Spanner') {
      const type = mark.attributes['type'] ?? ''
      if (type === 'Slur' || type === 'Tie' || !child(mark, 'next')) return []
      return droppedMark(place, type)
    }
    if (mark.name === 'Ornament') {
      return writeArticulation(place, childText(mark, 'subtype') ?? '')
    }
    // The elements of a MuseScore file have a capital, and the settings of
    // each a small letter.
    const isElement = /^[A-Z]/.test(mark.name)
    if (!isElement || mark.name === 'Articulation') return []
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
  reporter.dropped(`MuseScore "${name}" elements`, measure)
  return []
}

// MuseScore writes at each end of a slur where the other end is. The number
// that pairs them in MusicXML is made of both places.
function writeSlur(
  { staff, voice, measure }: ChordPlace,
  { tick, grace }: Placed,
  spanner: XmlElement,
): XmlElement {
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
  return element('slur', {
    type: isStart ? 'start' : 'stop',
    number: isStart ? `${here} ${there}` : `${there} ${here}`,
  })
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
