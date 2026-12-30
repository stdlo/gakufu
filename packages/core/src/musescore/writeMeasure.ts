// Writes one measure of a part as MusicXML: its staves one after another,
// and in each its voices, going back to where each thing stands.

import { writeHarmony } from '../musicxml/harmony.ts'
import type { Reporter } from '../musicxml/report.ts'
import {
  child,
  childNumber,
  childrenNamed,
  childText,
  descendants,
  element,
  type XmlElement,
} from '../musicxml/xml.ts'
import { chordSymbol } from './chordSymbol.ts'
import {
  chordShift,
  writtenFifths,
  type MuseScorePart,
  type PartStaff,
} from './part.ts'
import {
  isMeasureRepeat,
  measureEnd,
  type Placed,
  type TimedMeasure,
} from './timeline.ts'
import {
  barStyle,
  plainText,
  writeClef,
  writeKey,
  writeTime,
} from './values.ts'
import { writeChord } from './writeChord.ts'
import {
  sideOf,
  writeDirection,
  writeJump,
  writeLine,
  writeTempo,
} from './writeDirection.ts'

// What stands between the notes and is handed on as a MusicXML element, for
// its reader to keep or to report.
const HANDED_ON: Record<string, string> = {
  Capo: 'capo',
  Expression: 'words',
  FiguredBass: 'figured-bass',
  PlayTechAnnotation: 'words',
  RehearsalMark: 'rehearsal',
  StaffText: 'words',
  Symbol: 'symbol',
  SystemText: 'words',
  // Lines, by the type of their `Spanner`.
  Trill: 'wavy-line',
}

// What says how a measure is drawn, or is read apart from the notes.
const READ_ELSEWHERE = ['Beam', 'LayoutBreak', 'StaffState', 'Volta']

type Writer = {
  part: MuseScorePart
  staff: PartStaff
  measure: number
  reporter: Reporter
  written: XmlElement[]
  // The time in the measure that the next element written applies at.
  tick: number
  // The arpeggio signs of the measure that are drawn past their own chord.
  spreads: Spread[]
}

// An arpeggio sign that reaches the chords under its own: MuseScore says
// over how many voices it is drawn, counting four to a staff.
type Spread = { sign: XmlElement; tick: number; from: number; to: number }

// A voice's place among those of its part, four to a staff.
function trackOf(staff: PartStaff, voice: number): number {
  return (staff.number - 1) * 4 + voice
}

function spreadsIn(part: MuseScorePart, index: number): Spread[] {
  return part.staves.flatMap((staff) =>
    (staff.measures[index]?.voices ?? []).flatMap((voice, v) =>
      voice.flatMap(({ element: chord, tick }) => {
        const sign = child(chord, 'Arpeggio')
        const span = childNumber(sign, 'span') ?? 1
        if (!sign || span < 2) return []
        const from = trackOf(staff, v)
        return [{ sign, tick, from, to: from + span - 1 }]
      }),
    ),
  )
}

export function writeMeasure(
  part: MuseScorePart,
  index: number,
  reporter: Reporter,
): XmlElement {
  const written: XmlElement[] = []
  const measures = part.staves.flatMap(({ measures: all }) => all[index] ?? [])
  const said = (name: string) =>
    measures.flatMap(({ element: measure }) => child(measure, name) ?? [])[0]
  written.push(...writeLineStart(part, index))
  const startsRepeat = said('startRepeat') !== undefined
  written.push(...writeLeftBarline(part, index, startsRepeat))
  const spreads = spreadsIn(part, index)
  let tick = 0
  for (const staff of part.staves) {
    const measure = staff.measures[index]
    if (!measure) continue
    const writer = {
      part,
      staff,
      measure: index,
      reporter,
      written,
      tick,
      spreads,
    }
    writeStaff(writer, measure)
    tick = writer.tick
  }
  written.push(...writeRightBarline(part, index, said('endRepeat')))
  return element(
    'measure',
    said('irregular') ? { implicit: 'yes' } : {},
    written,
  )
}

// A line or a page that starts with this measure because the one before it was
// given a break after it. The lines MuseScore breaks by itself are in no file.
function writeLineStart(part: MuseScorePart, index: number): XmlElement[] {
  const breaks = part.staves.flatMap(({ measures }) => {
    const before = measures[index - 1]?.element
    return before
      ? childrenNamed(before, 'LayoutBreak').map((mark) =>
          childText(mark, 'subtype'),
        )
      : []
  })
  if (breaks.includes('page')) return [element('print', { 'new-page': 'yes' })]
  return breaks.includes('line')
    ? [element('print', { 'new-system': 'yes' })]
    : []
}

function writeStaff(writer: Writer, measure: TimedMeasure): void {
  const end = measureEnd(measure)
  const isAmongVoices =
    measure.voices.filter((voice) =>
      voice.some(({ element: placed }) => childText(placed, 'durationType')),
    ).length > 1
  measure.voices.forEach((voice, index) => {
    // A fermata stands before its note or rest, ahead of any grace notes,
    // and one with neither after it is on the barline.
    let fermata: XmlElement | undefined
    // A trill written as a line starts before the note it is on.
    let trill: XmlElement | undefined
    const onBarline = () => {
      if (fermata)
        writer.reporter.dropped('Fermatas on a barline', writer.measure)
      fermata = undefined
    }
    for (const [at, placed] of voice.entries()) {
      if (isMeasureRepeat(placed.element)) {
        writer.written.push(measureRepeat())
      } else if (childText(placed.element, 'durationType')) {
        const isHeld = placed.grace === undefined
        moveTo(writer, placed.tick)
        const track = trackOf(writer.staff, index)
        const reaching = writer.spreads.find(
          ({ tick, from, to }) =>
            tick === placed.tick && from < track && track <= to,
        )
        writer.written.push(
          ...writeChord(
            {
              ...writer,
              voice: index,
              isAmongVoices,
              arpeggioFromAbove: reaching?.sign,
              breath: breathAfter(voice, at),
              next: chordAfter(writer, index, at),
            },
            placed,
            isHeld ? fermata : undefined,
            isHeld ? trill : undefined,
          ),
        )
        writer.tick += placed.ticks
        if (isHeld) {
          fermata = undefined
          trill = undefined
        }
      } else if (placed.element.name === 'Breath') {
        // It is written with the chord it comes after, and after a rest it
        // has no note to stop.
        if (!breathAfter(voice, at - 1)) {
          writer.reporter.dropped('Breath marks', writer.measure)
        }
      } else if (startsTrillLine(placed.element)) {
        trill = child(placed.element, 'Trill')
      } else if (placed.element.name === 'Fermata') {
        onBarline()
        fermata = placed.element
      } else {
        if (placed.element.name === 'BarLine') onBarline()
        writeBetweenNotes(writer, placed, end)
      }
    }
    onBarline()
  })
  writer.written.push(...measure.element.children.flatMap(writeJump))
}

// The breath mark or caesura that comes straight after a chord of a voice.
function breathAfter(voice: Placed[], at: number): XmlElement | undefined {
  const next = voice[at + 1]?.element
  const isAfterChord = voice[at]?.element.name === 'Chord'
  return isAfterChord && next?.name === 'Breath' ? next : undefined
}

// The chord or rest that comes after an element of a voice, in the measure
// after it where need be.
function chordAfter(
  { staff, measure }: Writer,
  voice: number,
  at: number,
): XmlElement | undefined {
  const voices = [measure, measure + 1].map(
    (index) => staff.measures[index]?.voices[voice] ?? [],
  )
  const [here = [], after = []] = voices
  return [...here.slice(at + 1), ...after].find(({ element: placed }) =>
    childText(placed, 'durationType'),
  )?.element
}

// Whether an element is the start of a line that is a trill with its wavy
// line: the line's ornament is a trill, or with none named the line's own
// kind is. The lines of other ornaments are not.
function startsTrillLine(mark: XmlElement): boolean {
  const line = child(mark, 'Trill')
  if (
    mark.name !== 'Spanner' ||
    mark.attributes['type'] !== 'Trill' ||
    !child(mark, 'next') ||
    !line
  ) {
    return false
  }
  const ornament = child(line, 'Ornament')
  const sign = ornament && childText(ornament, 'subtype')
  return sign === 'ornamentTrill' || childText(line, 'subtype') === 'trill'
}

function moveTo(writer: Writer, tick: number): void {
  const distance = tick - writer.tick
  if (distance === 0) return
  const name = distance > 0 ? 'forward' : 'backup'
  writer.written.push(
    element(name, {}, [element('duration', {}, Math.abs(distance))]),
  )
  writer.tick = tick
}

function measureRepeat(): XmlElement {
  return element('attributes', {}, [
    element('measure-style', {}, [
      element('measure-repeat', { type: 'start' }),
    ]),
  ])
}

function writeBetweenNotes(writer: Writer, placed: Placed, end: number): void {
  const { part, staff, measure } = writer
  const { element: mark, tick } = placed
  const point = { measure, tick }
  const add = (...elements: XmlElement[]) => {
    moveTo(writer, tick)
    writer.written.push(...elements)
  }
  // Every staff of a part repeats its key and time.
  const isFirstStaff = staff.number === 1
  switch (mark.name) {
    case 'Clef': {
      // The clef that a line of music starts with is written again where it
      // does, and there may be out of date.
      const isRepeated = measure > 0 && childText(mark, 'isHeader') === '1'
      if (isHidden(mark) || isRepeated) break
      const name =
        childText(mark, 'transposingClefType') ??
        childText(mark, 'concertClefType')
      add(element('attributes', {}, [writeClef(name ?? 'G', staff.number)]))
      break
    }
    case 'KeySig':
      if (isFirstStaff) {
        add(
          element('attributes', {}, [
            writeKey(mark, writtenFifths(part, mark, point)),
          ]),
        )
      }
      break
    case 'TimeSig':
      // A staff may count another time than the rest, stretched to fit.
      if (childText(mark, 'stretchN') !== childText(mark, 'stretchD')) {
        writer.reporter.dropped('Times that only one staff is in', measure)
      }
      if (isFirstStaff) add(element('attributes', {}, [writeTime(mark)]))
      break
    case 'BarLine':
      add(...writeBarStyle(mark, tick > 0 && tick < end - 1))
      break
    case 'Tempo':
      add(...writeTempo(mark, staff.number))
      break
    case 'Dynamic':
      // One that isn't shown is there only for how MuseScore plays it.
      if (!isHidden(mark)) {
        add(writeDirection(staff.number, writeDynamic(mark)))
      }
      break
    case 'Harmony':
      add(
        writeHarmony(chordSymbol(mark, chordShift(part, point)), staff.number),
      )
      break
    case 'FretDiagram': {
      const harmony = child(mark, 'Harmony')
      writer.reporter.dropped('Chord diagrams', measure)
      if (harmony) {
        writeBetweenNotes(writer, { ...placed, element: harmony }, end)
      }
      break
    }
    case 'InstrumentChange':
      // The instrument stays what it was, under the words that name the new
      // one.
      writer.reporter.dropped('Changes of instrument', measure)
      if (child(mark, 'text')) add(...handedOn(writer, mark, 'StaffText'))
      break
    case 'Capo':
      // The notes keep their pitch, under the words that name the capo.
      add(...handedOn(writer, mark))
      if (child(mark, 'text')) add(...handedOn(writer, mark, 'StaffText'))
      break
    case 'Spanner': {
      const line = writeLine(staff.measures, staff.number, mark, point)
      if (line) add(...line)
      else if (child(mark, 'next')) {
        add(...handedOn(writer, mark, mark.attributes['type']))
      }
      break
    }
    default:
      // The elements of a MuseScore file have a capital, and the settings of
      // each a small letter.
      if (/^[A-Z]/.test(mark.name)) add(...handedOn(writer, mark))
  }
}

function isHidden(mark: XmlElement): boolean {
  return childText(mark, 'visible') === '0'
}

// Words go on with their text, which may be a tempo's or a jump's, on the
// side MuseScore draws them: expression under the staff, any other text
// over it.
function handedOn(
  { staff, reporter, measure }: Writer,
  mark: XmlElement,
  name = mark.name,
): XmlElement[] {
  if (READ_ELSEWHERE.includes(name)) return []
  const known = HANDED_ON[name]
  if (known === 'words' || known === 'rehearsal') {
    const text = plainText(child(mark, 'text')).trim()
    const direction = writeDirection(staff.number, element(known, {}, text))
    return [{ ...direction, attributes: { placement: sideOf(mark, name) } }]
  }
  if (known) return [writeDirection(staff.number, element(known))]
  reporter.dropped(`MuseScore “${name}” elements`, measure)
  return []
}

const DYNAMIC =
  /^(?:p{1,6}|f{1,6}|m[pf]|[rs]f|[rs]fz|sffz|sfpp?|sfzp|fp|fz|pf|n)$/

// The letters a dynamic is drawn with, by their code in the music font and
// by their name.
const DYNAMIC_LETTERS: Record<string, string> = {
  '\ue520': 'p',
  '\ue521': 'm',
  '\ue522': 'f',
  '\ue524': 's',
  '\ue525': 'z',
  dynamicPiano: 'p',
  dynamicMezzo: 'm',
  dynamicForte: 'f',
  dynamicSforzando: 's',
  dynamicZ: 'z',
}

// A dynamic with words beside it, such as "p espress.", has no name in the
// file, and is told by the letters in its text.
function writeDynamic(dynamic: XmlElement): XmlElement {
  const name = childText(dynamic, 'subtype') ?? ''
  const text = child(dynamic, 'text')
  const signs = text
    ? [...plainText(text), ...descendants(text, 'sym').map((sym) => sym.text)]
    : []
  const spelled = signs.map((sign) => DYNAMIC_LETTERS[sign] ?? '').join('')
  const mark = [name, spelled].find((candidate) => DYNAMIC.test(candidate))
  return element('dynamics', {}, [element(mark ?? 'other-dynamics')])
}

function writeBarStyle(barLine: XmlElement, isInside: boolean): XmlElement[] {
  const style = barStyle(barLine)
  if (!isInside && !style) return []
  return [
    element('barline', { location: isInside ? 'middle' : 'right' }, [
      ...(style ? [element('bar-style', {}, style)] : []),
    ]),
  ]
}

function writeLeftBarline(
  part: MuseScorePart,
  index: number,
  startsRepeat: boolean,
): XmlElement[] {
  const ending = part.endings.find(({ from }) => from.measure === index)
  if (!ending && !startsRepeat) return []
  const number = childText(ending?.element, 'endings') ?? ''
  return [
    element('barline', { location: 'left' }, [
      ...(ending ? [element('ending', { type: 'start', number })] : []),
      ...(startsRepeat ? [element('repeat', { direction: 'forward' })] : []),
    ]),
  ]
}

function writeRightBarline(
  part: MuseScorePart,
  index: number,
  endRepeat: XmlElement | undefined,
): XmlElement[] {
  // An ending goes on to the start of the measure after its last one, or to
  // the end of the score.
  const isEndingOver = part.endings.some(
    ({ to }) => (to.tick > 0 ? to.measure : to.measure - 1) === index,
  )
  if (!isEndingOver && !endRepeat) return []
  return [
    element('barline', { location: 'right' }, [
      ...(isEndingOver ? [element('ending', { type: 'stop' })] : []),
      ...(endRepeat
        ? [
            element('repeat', {
              direction: 'backward',
              times: endRepeat.text.trim(),
            }),
          ]
        : []),
    ]),
  ]
}
