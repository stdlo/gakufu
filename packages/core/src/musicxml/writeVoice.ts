// The notes of one voice in one measure as MusicXML, with what is
// attached to them.

import {
  LENGTH_OF_BOTH,
  tremoloEnds,
  type TremoloEnd,
} from '../betweenNotes.ts'
import {
  fermataSide,
  fingerSide,
  pluckSide,
  isRest,
  type Alter,
  type Arpeggio,
  type Articulation,
  type Clef,
  type Event,
  type Hairpin,
  type Hand,
  type Instrument,
  type KeySignature,
  type Legato,
  type Note,
  type Ornament,
  type OrnamentKind,
  type Pitch,
  type Slash,
  type SlideWay,
  type TremoloStrokes,
  type Tuplet,
  type Voice,
} from '../model.ts'
import { midiNumber } from '../pitch.ts'
import { spelledMark } from '../spelledMarks.ts'
import { pitchAtStaffLine, slashLine } from '../staff.ts'
import { isSungAt } from '../sungPlaces.ts'
import { durationTicks } from '../ticks.ts'
import { MAX_VOICES } from '../write.ts'
import { writeHarmony } from './harmony.ts'
import { circledFinger } from './circledFinger.ts'
import { onlyWords } from './onlyWords.ts'
import { element, type XmlElement } from './xml.ts'

// What carries on in a voice from one event to the next, across
// barlines.
export type VoiceLine = {
  // The MIDI numbers tied into the next event.
  tied: number[]
  // The last event written is a slash tied into the next. The pitch it is
  // written at follows the clef and the key, so it does not tell the tie.
  slashTied: boolean
  // The verses whose last syllable has a hyphen after it.
  hyphenated: Set<number>
  // The verses whose last syllable is held, each with how many more notes
  // it is held over.
  held: Map<number, number>
  // The last event written, which says whether the next starts a sound.
  before: Event | undefined
  // The pedal lifts where the last event written ends. What comes next
  // says how: a retake where the next event takes it again, or a stop.
  pedalLifts: boolean
  // The last event written has a glissando, which ends on the next.
  glides: boolean
  // How the notes of the last event written lead to the next, by the string
  // of a guitar that each is on.
  legatos: Map<number, Legato>
}

export function newVoiceLine(): VoiceLine {
  return {
    tied: [],
    slashTied: false,
    hyphenated: new Set(),
    held: new Map(),
    before: undefined,
    pedalLifts: false,
    glides: false,
    legatos: new Map(),
  }
}

// The number the file knows a voice of a part by, and of a staff, counting
// both from 0.
export function voiceNumber(staff: number, voice: number): number {
  return staff * MAX_VOICES + voice + 1
}

// The numbers the file knows a voice and its staff by, and what decides
// the side its marks are printed on: its part's instrument, the hand its staff
// would be for on a piano, which voice of its staff it is, counted from 0, and
// how many the measure has there.
export type VoicePlace = {
  staff: number
  number: number
  instrument: Instrument
  hand: Hand
  voice: number
  voices: number
  // What the measure is in, and the clef of each event of the voice.
  key: KeySignature
  clefs: Clef[]
  // The voice goes on in the next measure with the pedal going down.
  isPedalledNext: boolean
  // Which events of the voice in this measure start and end a slur over
  // hammer-ons, pull-offs, and slides.
  legatoSlurs: { starts: Set<number>; stops: Set<number> }
}

const ORNAMENT_ELEMENTS: Record<OrnamentKind, string> = {
  trill: 'trill-mark',
  mordent: 'mordent',
  invertedMordent: 'inverted-mordent',
  turn: 'turn',
  invertedTurn: 'inverted-turn',
}

const ACCIDENTAL_MARKS: Record<Alter, string> = {
  '-2': 'flat-flat',
  '-1': 'flat',
  '0': 'natural',
  '1': 'sharp',
  '2': 'double-sharp',
}

const ARTICULATION_ELEMENTS: Record<Articulation, string> = {
  staccato: 'staccato',
  accent: 'accent',
  tenuto: 'tenuto',
  marcato: 'strong-accent',
  staccatissimo: 'staccatissimo',
}

// The tremolo between two notes that an event starts or ends.
type TremoloBetween = { type: 'start' | 'stop'; strokes: TremoloStrokes }

function tremoloBetween(
  events: Event[],
  ends: TremoloEnd[],
  index: number,
): TremoloBetween | undefined {
  const type = ends[index]
  const strokes = events[type === 'stop' ? index - 1 : index]?.tremoloToNext
  return type && strokes ? { type, strokes } : undefined
}

export function writeVoice(
  voice: Voice,
  line: VoiceLine,
  place: VoicePlace,
): XmlElement[] {
  // A voice that is missing from a measure can't be tied into the next.
  if (voice.events.length === 0) {
    line.tied = []
    line.slashTied = false
  }
  const marks = tupletMarks(voice.events)
  const ends = tremoloEnds(voice.events)
  const styles = slashStyles(voice.events, place)
  const written = voice.events.flatMap((event, index) => [
    ...(styles.starts[index] ?? []),
    ...(event.chordSymbol
      ? [writeHarmony(event.chordSymbol, place.staff)]
      : []),
    ...dynamicMark(event, place),
    ...wordsMark(event, place),
    ...runStarts(event, line, place),
    ...writeEvent(
      event,
      {
        tuplets: marks[index] ?? [],
        tremolo: tremoloBetween(voice.events, ends, index),
        startsLegato: place.legatoSlurs.starts.has(index),
        stopsLegato: place.legatoSlurs.stops.has(index),
        clef: place.clefs[index] ?? 'treble',
      },
      line,
      place,
    ),
    ...(event.hairpinEnd ? [wedge(place, 'stop')] : []),
  ])
  written.push(...styles.end)
  if (place.isPedalledNext || !line.pedalLifts) return written
  line.pedalLifts = false
  return [...written, below(place, 'pedal', { type: 'stop', line: 'yes' })]
}

// Where slash notation starts, changes, and stops among the events of a
// voice in one measure. A slash says it is one by its head too, but MuseScore
// plays the pitch under such a head, and Dorico makes slashes only of this.
// Rests among slashes on a written rhythm are a part of it. The other voice
// of the staff keeps its notes.
function slashStyles(
  events: Event[],
  { staff, voice, voices }: VoicePlace,
): { starts: XmlElement[][]; end: XmlElement[] } {
  const mark = (slash: Slash | undefined) => {
    const attributes: Record<string, string> = slash
      ? { type: 'start', 'use-stems': slash === 'rhythm' ? 'yes' : 'no' }
      : { type: 'stop' }
    const others =
      slash && voices > 1
        ? [element('except-voice', {}, voiceNumber(staff - 1, 1 - voice))]
        : []
    return element('attributes', {}, [
      element('measure-style', { number: String(staff) }, [
        element('slash', attributes, others),
      ]),
    ])
  }
  let style: Slash | undefined
  const starts = events.map((event) => {
    const goesOn = style === 'rhythm' && isRest(event)
    if (goesOn || event.slash === style) return []
    style = event.slash
    return [mark(style)]
  })
  return { starts, end: style ? [mark(undefined)] : [] }
}

// A mark under the staff at the time the next note is written at.
function below(
  place: VoicePlace,
  name: string,
  attributes: Record<string, string>,
): XmlElement {
  return element('direction', { placement: 'below' }, [
    element('direction-type', {}, [element(name, attributes)]),
    element('voice', {}, place.number),
    element('staff', {}, place.staff),
  ])
}

// A voice has one hairpin at a time, so its own number tells it from those of
// the other voices.
function wedge(place: VoicePlace, type: Hairpin | 'stop'): XmlElement {
  return below(place, 'wedge', { type, number: String(place.number) })
}

// What starts as an event does: a hairpin, and the pedal's line. A pedal
// that lifted as the event before ended is stopped here, or retaken with a
// `change` when this event takes it again.
function runStarts(
  event: Event,
  line: VoiceLine,
  place: VoicePlace,
): XmlElement[] {
  const starts: XmlElement[] = []
  const pedal = (type: string) => below(place, 'pedal', { type, line: 'yes' })
  if (line.pedalLifts && event.pedalStart) starts.push(pedal('change'))
  else if (line.pedalLifts) starts.push(pedal('stop'))
  else if (event.pedalStart) starts.push(pedal('start'))
  line.pedalLifts = event.pedalEnd === true
  if (event.hairpinStart) {
    starts.push(wedge(place, event.hairpinStart))
  }
  return starts
}

// Words under the staff are expression, which is printed in italics.
function wordsMark(event: Event, place: VoicePlace): XmlElement[] {
  if (event.words === undefined) return []
  const placement = event.wordsBelow ? 'below' : 'above'
  const style: Record<string, string> = event.wordsBelow
    ? { 'font-style': 'italic' }
    : {}
  return [
    element('direction', { placement }, [
      element('direction-type', {}, [element('words', style, event.words)]),
      element('voice', {}, place.number),
      element('staff', {}, place.staff),
      ...(spelledMark(event.words) ? [onlyWords()] : []),
    ]),
  ]
}

function dynamicMark(event: Event, place: VoicePlace): XmlElement[] {
  if (!event.dynamic) return []
  return [
    element('direction', { placement: 'below' }, [
      element('direction-type', {}, [
        element('dynamics', {}, [element(event.dynamic)]),
      ]),
      element('voice', {}, place.number),
      element('staff', {}, place.staff),
    ]),
  ]
}

// What an event's place among the others of its measure gives it: the ends
// of the tuplets it is in, the tremolo between it and a note beside it, the
// ends of a slur over notes that lead from one to the next on a string, and
// the clef it is under.
type Among = {
  tuplets: TupletMark[]
  tremolo: TremoloBetween | undefined
  startsLegato: boolean
  stopsLegato: boolean
  clef: Clef
}

// The notes an event is written with. A slash has none, and MusicXML gives
// it one on the line where it is printed.
function headsOf(event: Event, clef: Clef, place: VoicePlace): Note[] {
  if (!event.slash) return event.notes
  const line = slashLine(place.voice, place.voices)
  return [pitchAtStaffLine(clef, line, place.key)]
}

// The ends of ties that each head of an event has: of the tie into it, and of
// the one out of it. Moves the line on to the ties out of this event.
function tiesOf(event: Event, line: VoiceLine): string[][] {
  const { tied, slashTied } = line
  line.tied = event.notes.filter((note) => note.tieToNext).map(midiNumber)
  line.slashTied = event.slashTied === true
  if (event.slash) return [tieTypes(slashTied, line.slashTied)]
  return event.notes.map((note) =>
    tieTypes(tied.includes(midiNumber(note)), note.tieToNext === true),
  )
}

function writeEvent(
  event: Event,
  among: Among,
  line: VoiceLine,
  place: VoicePlace,
): XmlElement[] {
  const heads = headsOf(event, among.clef, place)
  const tiesOfHeads = tiesOf(event, line)
  const glidesIn = line.glides
  line.glides = event.glissando !== undefined
  const ledTo = line.legatos
  line.legatos = legatosOf(event)
  // A rest that is not printed is time the voice moves on by.
  if (event.hidden) {
    return [
      element('forward', {}, [
        element('duration', {}, durationTicks(event.duration)),
        element('voice', {}, place.number),
        element('staff', {}, place.staff),
      ]),
    ]
  }
  const lyrics = writeLyrics(event, line)
  // A rest is written as a note too, one with no pitch.
  const notes = heads.length > 0 ? heads : [undefined]
  // A tremolo's two notes are each written with the length of both, and
  // as a tuplet of two, which is how MuseScore and Finale write them.
  const both = among.tremolo && LENGTH_OF_BOTH[event.duration.base]
  const written = notes.map((note, index) => {
    const isFirst = index === 0
    const isTop = index === notes.length - 1
    const ties = tiesOfHeads[index] ?? []
    const notations = [
      ...ties.map((type) => element('tied', { type })),
      ...(isFirst ? eventNotations(event, among, place) : []),
      ...(note && event.arpeggio ? [arpeggiate(event.arpeggio)] : []),
      ...(note && isTop ? glissandos(event, glidesIn, place) : []),
      ...(note ? slides(note, ledTo) : []),
      ...(note ? slidesOfItsOwn(note) : []),
      ...(note ? technical(note, ledTo, place) : []),
    ]
    return element('note', {}, [
      ...(isFirst ? [] : [element('chord')]),
      note ? pitchElement(note) : element('rest'),
      element('duration', {}, durationTicks(event.duration)),
      ...ties.map((type) => element('tie', { type })),
      element('voice', {}, place.number),
      element(
        'type',
        note?.broughtOut ? { size: 'large' } : {},
        both ?? event.duration.base,
      ),
      ...Array.from({ length: event.duration.dots }, () => element('dot')),
      ...timeModification(
        both ? { actual: 2, normal: 1 } : event.duration.tuplet,
      ),
      ...(note ? stem(event, place) : []),
      ...(note?.inParentheses
        ? [element('notehead', { parentheses: 'yes' }, 'normal')]
        : []),
      ...(event.slash ? [element('notehead', {}, 'slash')] : []),
      element('staff', {}, place.staff),
      ...(notations.length > 0 ? [element('notations', {}, notations)] : []),
      ...(isFirst ? lyrics : []),
      ...(note?.fingerCircled ? [circledFinger()] : []),
    ])
  })
  return [...graceNotes(event, place), ...written]
}

// A voice's own number is its slur's, so the slur from the small notes
// before a note to that note has another.
function graceSlurNumber(place: VoicePlace): string {
  return String(place.number + 8)
}

// The slur over a guitar's hammer-ons, pull-offs, and slides may stand under
// a written one of the voice, and so has another number than that too.
function legatoSlurNumber(place: VoicePlace): string {
  return String(place.number + 4)
}

// The small notes before an event, each a note of no length ahead of it:
// an eighth when it is alone, as it is drawn, and sixteenths when they are
// several.
function graceNotes(event: Event, place: VoicePlace): XmlElement[] {
  const { grace } = event
  if (!grace) return []
  const type = grace.pitches.length === 1 ? 'eighth' : '16th'
  const number = graceSlurNumber(place)
  return grace.pitches.map((pitch, index) =>
    element('note', {}, [
      element('grace', grace.slashed ? { slash: 'yes' } : {}),
      pitchElement(pitch),
      element('voice', {}, place.number),
      element('type', {}, type),
      element('staff', {}, place.staff),
      ...(grace.slurred && index === 0
        ? [
            element('notations', {}, [
              element('slur', { number, type: 'start' }),
            ]),
          ]
        : []),
    ]),
  )
}

// The stems tell a reader which of two voices is the upper, whatever their
// numbers, and that a whole note has none is said too, so that its pitch is
// not taken for a sign. A voice alone has them by the height of its notes, which is left
// to whoever draws it. A slash on a beat has none.
function stem(event: Event, place: VoicePlace): XmlElement[] {
  if (event.slash === 'beat') return [element('stem', {}, 'none')]
  if (place.voices === 1) return []
  if (event.duration.base === 'whole') return [element('stem', {}, 'none')]
  return [element('stem', {}, place.voice === 0 ? 'up' : 'down')]
}

function pitchElement(note: Pitch): XmlElement {
  return element('pitch', {}, [
    element('step', {}, note.step),
    ...(note.alter ? [element('alter', {}, note.alter)] : []),
    element('octave', {}, note.octave),
  ])
}

function tieTypes(isTiedInto: boolean, isTiedOn: boolean): string[] {
  return [...(isTiedInto ? ['stop'] : []), ...(isTiedOn ? ['start'] : [])]
}

function timeModification(tuplet: Tuplet | undefined): XmlElement[] {
  if (!tuplet) return []
  return [
    element('time-modification', {}, [
      element('actual-notes', {}, tuplet.actual),
      element('normal-notes', {}, tuplet.normal),
    ]),
  ]
}

// The plain sign is played upwards, and says no direction.
function arpeggiate(arpeggio: Arpeggio): XmlElement {
  return element('arpeggiate', arpeggio === 'down' ? { direction: 'down' } : {})
}

// The end of the glissando into an event's top note, and the start of the
// one that leaves it. A voice has one at a time, so its own number tells
// its glissandos from those of the other voices.
function glissandos(
  event: Event,
  glidesIn: boolean,
  place: VoicePlace,
): XmlElement[] {
  const number = String(place.number)
  const lineType = event.glissando === 'wavy' ? 'wavy' : 'solid'
  return [
    ...(glidesIn ? [element('glissando', { number, type: 'stop' })] : []),
    ...(event.glissando
      ? [
          element('glissando', {
            'line-type': lineType,
            number,
            type: 'start',
          }),
        ]
      : []),
  ]
}

function legatosOf(event: Event): Map<number, Legato> {
  return new Map(
    event.notes.flatMap(({ string, legato }): [number, Legato][] =>
      string !== undefined && legato ? [[string, legato]] : [],
    ),
  )
}

// How the note before on its string leads to a note.
function leadsTo(note: Note, ledTo: Map<number, Legato>): Legato | undefined {
  return note.string === undefined ? undefined : ledTo.get(note.string)
}

// The end of a slide into a note and the start of one from it. The number of
// the string they are on tells the slides of a chord apart.
function slides(note: Note, ledTo: Map<number, Legato>): XmlElement[] {
  const number = String(note.string)
  const slide = (type: string) =>
    element('slide', { 'line-type': 'solid', number, type })
  return [
    ...(leadsTo(note, ledTo) === 'slide' ? [slide('stop')] : []),
    ...(note.legato === 'slide' ? [slide('start')] : []),
  ]
}

// A bend, and its release after it. MusicXML has the half steps of a release
// and of a bend before the note as less than none.
function bends({ bend }: Note): XmlElement[] {
  if (!bend) return []
  const { by, before, released } = bend
  return [
    element('bend', {}, [
      element('bend-alter', {}, before ? -by : by),
      ...(before ? [element('pre-bend')] : []),
    ]),
    ...(released
      ? [
          element('bend', {}, [
            element('bend-alter', {}, -by),
            element('release'),
          ]),
        ]
      : []),
  ]
}

const SLIDE_IN: Record<SlideWay, string> = { up: 'scoop', down: 'plop' }
const SLIDE_OUT: Record<SlideWay, string> = { up: 'doit', down: 'falloff' }

// A slide from no note into this one, and one off it to none, which MusicXML
// has among the articulations.
function slidesOfItsOwn({ slideIn, slideOut }: Note): XmlElement[] {
  const names = [
    ...(slideIn ? [SLIDE_IN[slideIn]] : []),
    ...(slideOut ? [SLIDE_OUT[slideOut]] : []),
  ]
  if (names.length === 0) return []
  const straight = { 'line-shape': 'straight' }
  return [
    element(
      'articulations',
      {},
      names.map((name) => element(name, straight)),
    ),
  ]
}

const LEGATO_ELEMENTS: Partial<
  Record<Legato, { name: string; letter: string }>
> = {
  hammerOn: { name: 'hammer-on', letter: 'H' },
  pullOff: { name: 'pull-off', letter: 'P' },
}

// The end of a hammer-on or a pull-off to a note and the start of one from it.
function hammersAndPulls(note: Note, ledTo: Map<number, Legato>): XmlElement[] {
  const number = String(note.string)
  const before = leadsTo(note, ledTo)
  const into = before && LEGATO_ELEMENTS[before]
  const outOf = note.legato && LEGATO_ELEMENTS[note.legato]
  return [
    ...(into ? [element(into.name, { number, type: 'stop' })] : []),
    ...(outOf
      ? [element(outOf.name, { number, type: 'start' }, outOf.letter)]
      : []),
  ]
}

// A tremolo's strokes, written among the ornaments: through the stem, or
// between two notes from the one that says `start` to the one that says
// `stop`.
function tremolos(event: Event, between: Among['tremolo']): XmlElement[] {
  const marks = [
    ...(event.tremolo
      ? [element('tremolo', { type: 'single' }, event.tremolo)]
      : []),
    ...(between
      ? [element('tremolo', { type: between.type }, between.strokes)]
      : []),
  ]
  return marks.length > 0 ? [element('ornaments', {}, marks)] : []
}

function eventNotations(
  event: Event,
  { tuplets: tupletTypes, tremolo, startsLegato, stopsLegato }: Among,
  place: VoicePlace,
): XmlElement[] {
  // A voice has one slur at a time, so its own number tells its slurs
  // from those of the other voices.
  const number = String(place.number)
  const legato = legatoSlurNumber(place)
  // A breath mark and a caesura are written among the articulations of
  // the note they come after.
  const articulations = [
    ...(event.articulations ?? []).map((articulation) =>
      element(ARTICULATION_ELEMENTS[articulation]),
    ),
    ...(event.breakAfter
      ? [element(event.breakAfter === 'breath' ? 'breath-mark' : 'caesura')]
      : []),
  ]
  return [
    ...(event.grace?.slurred
      ? [element('slur', { number: graceSlurNumber(place), type: 'stop' })]
      : []),
    ...(event.slurEnd ? [element('slur', { number, type: 'stop' })] : []),
    ...(stopsLegato ? [element('slur', { number: legato, type: 'stop' })] : []),
    ...(event.slurStart ? [element('slur', { number, type: 'start' })] : []),
    ...(startsLegato
      ? [element('slur', { number: legato, type: 'start' })]
      : []),
    ...tupletTypes.map((type) => element('tuplet', { type })),
    ...(articulations.length > 0
      ? [element('articulations', {}, articulations)]
      : []),
    ...(event.ornament ? [ornaments(event.ornament)] : []),
    ...tremolos(event, tremolo),
    ...(event.fermata ? [fermata(event, place)] : []),
  ]
}

// An ornament with the accidental over it, or under a mordent, whose note
// it is for, and a trill's wavy line, which ends with its note.
function ornaments({ kind, alter, line }: Ornament): XmlElement {
  const placement = kind === 'mordent' ? 'below' : 'above'
  return element('ornaments', {}, [
    element(ORNAMENT_ELEMENTS[kind]),
    ...(alter === undefined
      ? []
      : [element('accidental-mark', { placement }, ACCIDENTAL_MARKS[alter])]),
    ...(line
      ? [
          element('wavy-line', { type: 'start' }),
          element('wavy-line', { type: 'stop' }),
        ]
      : []),
  ])
}

// A fermata under the staff is the sign turned over.
function fermata(event: Event, place: VoicePlace): XmlElement {
  const isUnder = fermataSide(event, place.voice) === 'below'
  return element('fermata', { type: isUnder ? 'inverted' : 'upright' })
}

// How a note is played: where on a guitar's neck, and with which fingers.
// A piano's finger says the side it is printed on. A guitar's fretting
// finger stands beside its note, so only its plucking finger has a side.
function technical(
  note: Note,
  ledTo: Map<number, Legato>,
  place: VoicePlace,
): XmlElement[] {
  const marks: XmlElement[] = []
  if (note.string !== undefined) marks.push(element('string', {}, note.string))
  if (note.fret !== undefined) marks.push(element('fret', {}, note.fret))
  if (note.finger !== undefined) {
    const said: Record<string, string> = {}
    if (place.instrument === 'piano') {
      said['placement'] = fingerSide(note, place)
    }
    marks.push(element('fingering', said, note.finger))
  }
  if (note.pluck) {
    const placement = pluckSide(note, place.voice)
    marks.push(element('pluck', { placement }, note.pluck))
  }
  marks.push(...hammersAndPulls(note, ledTo), ...bends(note))
  return marks.length > 0 ? [element('technical', {}, marks)] : []
}

// The ends of the lines after held syllables that end at an event: each on
// the last note its syllable is held over. A line that the verse's next
// syllable cuts short has no end written, and is read as ending there.
function heldEnds(event: Event, line: VoiceLine): XmlElement[] {
  const isSung = isSungAt(line.before, event)
  line.before = event
  if (!isSung) return []
  const ends: XmlElement[] = []
  for (const [verse, left] of line.held) {
    if (event.lyrics?.some((lyric) => lyric.verse === verse)) continue
    line.held.set(verse, left - 1)
    if (left > 1) continue
    line.held.delete(verse)
    ends.push(
      element('lyric', { number: String(verse) }, [
        element('extend', { type: 'stop' }),
      ]),
    )
  }
  return ends
}

function writeLyrics(event: Event, line: VoiceLine): XmlElement[] {
  const ends = heldEnds(event, line)
  const sung = (event.lyrics ?? []).map(
    ({ verse, text, hyphenAfter, heldOver }) => {
      const goesOnFromBefore = line.hyphenated.has(verse)
      let syllabic = goesOnFromBefore ? 'end' : 'single'
      if (hyphenAfter) {
        syllabic = goesOnFromBefore ? 'middle' : 'begin'
        line.hyphenated.add(verse)
      } else {
        line.hyphenated.delete(verse)
      }
      if (heldOver) line.held.set(verse, heldOver)
      else line.held.delete(verse)
      return element('lyric', { number: String(verse) }, [
        element('syllabic', {}, syllabic),
        element('text', {}, text),
        ...(heldOver ? [element('extend', { type: 'start' })] : []),
      ])
    },
  )
  return [...ends, ...sung]
}

type TupletMark = 'start' | 'stop'

// Where each tuplet's bracket starts and stops: on the first and the last of
// its events that are printed. A group is complete once it holds as many of
// its shortest note value as the tuplet's number, or a multiple of that.
function tupletMarks(events: Event[]): TupletMark[][] {
  const marks: TupletMark[][] = events.map(() => [])
  let written = 0
  let shortest = Infinity
  let printed: TupletMark[][] = []
  events.forEach(({ duration, hidden }, index) => {
    const { tuplet } = duration
    if (!tuplet) return
    if (!hidden) printed.push(marks[index] ?? [])
    const ticks = durationTicks({ base: duration.base, dots: duration.dots })
    written += ticks
    shortest = Math.min(
      shortest,
      durationTicks({ base: duration.base, dots: 0 }),
    )
    const next = events[index + 1]?.duration.tuplet
    const isCutShort =
      next?.actual !== tuplet.actual || next.normal !== tuplet.normal
    if (written % (shortest * tuplet.actual) === 0 || isCutShort) {
      printed[0]?.push('start')
      printed.at(-1)?.push('stop')
      printed = []
      written = 0
      shortest = Infinity
    }
  })
  return marks
}
