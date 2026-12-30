// A score as a MusicXML 4.0 document.

import {
  handOf,
  JUMP_WORDS,
  STANDARD_GUITAR_TUNING,
  unfingered,
  voicesIn,
  type Clef,
  type Event,
  type KeySignature,
  type MeasureMeta,
  type Part,
  type Score,
  type Staff,
  type StaffMeasure,
  type TimeSignature,
} from '../model.ts'
import { clefsIn, clefsOfEvents, endClef } from '../clefs.ts'
import { unprinted } from '../fill.ts'
import { legatoSlurs } from '../legato.ts'
import { partSound } from '../partSound.ts'
import { neckPlaces } from '../neck.ts'
import { lineStarts, printedLines } from '../lines.ts'
import { readTempoWords } from '../tempoWords.ts'
import {
  quartersIn,
  tempoBeatOf,
  TICKS_PER_QUARTER,
  voiceTicks,
} from '../ticks.ts'
import { MAX_VOICES } from '../write.ts'
import { writeCredits } from './credits.ts'
import { octaveLineMarks } from './writeOctaveLines.ts'
import {
  newVoiceLine,
  voiceNumber,
  writeVoice,
  type VoiceLine,
} from './writeVoice.ts'
import { element, formatXml, type XmlElement } from './xml.ts'

const HEADING =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<!DOCTYPE score-partwise PUBLIC ' +
  '"-//Recordare//DTD MusicXML 4.0 Partwise//EN" ' +
  '"http://www.musicxml.org/dtds/partwise.dtd">\n'

export function exportMusicXml(score: Score): string {
  const identification = [
    ...(score.composer
      ? [element('creator', { type: 'composer' }, score.composer)]
      : []),
    element('encoding', {}, [element('software', {}, 'Gakufu')]),
  ]
  const root = element('score-partwise', { version: '4.0' }, [
    element('work', {}, [element('work-title', {}, score.title)]),
    element('identification', {}, identification),
    ...writeCredits(score),
    element('part-list', {}, score.parts.map(describePart)),
    ...score.parts.map((part, index) => writePart(score, part, index)),
  ])
  return HEADING + formatXml(root)
}

function partId(index: number): string {
  return `P${index + 1}`
}

// A recorder's size is in its name and sound. Whether it is fingered the
// baroque or the German way is left out: MusicXML has no place for it, and
// an import takes a recorder for a baroque one.
function describePart(part: Part, index: number): XmlElement {
  const { name, sound, program } = partSound(part)
  const instrument = { id: `${partId(index)}-I1` }
  return element('score-part', { id: partId(index) }, [
    element('part-name', {}, name),
    element('score-instrument', instrument, [
      element('instrument-name', {}, name),
      element('instrument-sound', {}, sound),
    ]),
    element('midi-instrument', instrument, [
      element('midi-program', {}, program),
    ]),
  ])
}

function writePart(score: Score, part: Part, index: number): XmlElement {
  const staves = [...part.staves, ...tabStaves(part)]
  const lines = staves.map(() =>
    Array.from({ length: MAX_VOICES }, newVoiceLine),
  )
  const slurs = staves.map(legatoSlursOf)
  const firstNumber = score.measures[0]?.pickup ? 0 : 1
  const starts = lineStarts(score) ?? printedLines(score)
  return element(
    'part',
    { id: partId(index) },
    score.measures.map((meta, measure) => {
      const attributes: Record<string, string> = {
        number: String(firstNumber + measure),
      }
      if (meta.pickup) attributes['implicit'] = 'yes'
      // What every part shares is said once, in the first.
      return element('measure', attributes, [
        ...(index === 0 && starts.includes(measure) ? lineStart(meta) : []),
        ...startBarline(score, measure),
        ...measureAttributes(score, part, measure),
        ...(index === 0
          ? [...rehearsalMark(meta), ...signs(meta), ...tempoMark(meta)]
          : []),
        ...writeStaves(part, staves, measure, meta.key, lines, slurs),
        ...(index === 0 ? jumpWords(meta) : []),
        ...endBarline(score, measure),
      ])
    }),
  )
}

type LegatoSlurs = { starts: Set<number>; stops: Set<number> }

const NO_SLURS: LegatoSlurs = { starts: new Set(), stops: new Set() }

// For each voice of a staff, the events of each measure that start and end a
// slur over a guitar's hammer-ons, pull-offs, and slides.
function legatoSlursOf({ measures }: Staff): LegatoSlurs[][] {
  return Array.from({ length: MAX_VOICES }, (_, voice) => {
    const places = measures.flatMap(({ voices }, measure) =>
      (voices[voice]?.events ?? []).map((event, index) => ({
        event,
        measure,
        index,
      })),
    )
    const ends = measures.map((): LegatoSlurs => ({
      starts: new Set(),
      stops: new Set(),
    }))
    for (const { from, to } of legatoSlurs(places.map(({ event }) => event))) {
      const [first, last] = [places[from], places[to]]
      if (first) ends[first.measure]?.starts.add(first.index)
      if (last) ends[last.measure]?.stops.add(last.index)
    }
    return ends
  })
}

// A measure that a line starts with, which may be the first of a page too.
function lineStart({ starts }: MeasureMeta): XmlElement[] {
  const what = starts === 'page' ? 'new-page' : 'new-system'
  return [element('print', { [what]: 'yes' })]
}

// The staves of a measure one after another, voice by voice, going back
// to the start of the measure before each voice after the first.
function writeStaves(
  part: Part,
  staves: Staff[],
  measure: number,
  key: KeySignature,
  lines: VoiceLine[][],
  slurs: LegatoSlurs[][][],
): XmlElement[] {
  const written: XmlElement[] = []
  let position = 0
  const length = Math.max(
    0,
    ...staves.flatMap((staff) =>
      (staff.measures[measure]?.voices ?? []).map(voiceTicks),
    ),
  )
  staves.forEach((staff, staffIndex) => {
    const staffMeasure = staff.measures[measure]
    const voices = staffMeasure ? voicesIn(staffMeasure) : 0
    const marks = octaveLineMarks(staff, measure, staffIndex + 1, length)
    if (marks.length > 0 && position > 0) {
      written.push(element('backup', {}, [element('duration', {}, position)]))
      position = 0
    }
    written.push(...marks)
    lines[staffIndex]?.forEach((line, voiceIndex) => {
      const voice = staffMeasure?.voices[voiceIndex] ?? { events: [] }
      if (position > 0 && voice.events.length > 0) {
        written.push(element('backup', {}, [element('duration', {}, position)]))
        position = 0
      }
      written.push(
        ...writeVoice(voice, line, {
          staff: staffIndex + 1,
          number: voiceNumber(staffIndex, voiceIndex),
          instrument: part.instrument,
          hand: handOf(part, staffIndex),
          voice: voiceIndex,
          voices,
          key,
          clefs: staffMeasure ? clefsOfEvents(staffMeasure, voice) : [],
          isPedalledNext:
            staff.measures[measure + 1]?.voices[voiceIndex]?.events[0]
              ?.pedalStart === true,
          legatoSlurs: slurs[staffIndex]?.[voiceIndex]?.[measure] ?? NO_SLURS,
        }),
      )
      position += voiceTicks(voice)
    })
    // A clef inside the measure is the staff's and not a voice's, so it is
    // written after the voices, at its own time.
    const end = position
    for (const { at, clef } of staffMeasure?.clefChanges ?? []) {
      written.push(
        ...moveBy(at - position),
        element('attributes', {}, [clefElement(clef, staffIndex + 1)]),
      )
      position = at
    }
    written.push(...moveBy(end - position))
    position = end
  })
  return written
}

// Moves the time at which the next thing of a measure is written.
function moveBy(ticks: number): XmlElement[] {
  if (ticks === 0) return []
  return [
    element(ticks > 0 ? 'forward' : 'backup', {}, [
      element('duration', {}, Math.abs(ticks)),
    ]),
  ]
}

function sameTime(a: TimeSignature, b: TimeSignature | undefined): boolean {
  return a.beats === b?.beats && a.beatType === b.beatType
}

function sameKey(a: KeySignature, b: KeySignature | undefined): boolean {
  return a.fifths === b?.fifths && a.mode === b.mode
}

function measureAttributes(
  score: Score,
  part: Part,
  measure: number,
): XmlElement[] {
  const meta = score.measures[measure]
  if (!meta) return []
  const before = score.measures[measure - 1]
  const isFirst = measure === 0
  const content: XmlElement[] = []
  if (isFirst) content.push(element('divisions', {}, TICKS_PER_QUARTER))
  if (!sameKey(meta.key, before?.key)) {
    content.push(
      element('key', {}, [
        element('fifths', {}, meta.key.fifths),
        element('mode', {}, meta.key.mode),
      ]),
    )
  }
  if (!sameTime(meta.time, before?.time)) {
    content.push(
      element('time', {}, [
        element('beats', {}, meta.time.beats),
        element('beat-type', {}, meta.time.beatType),
      ]),
    )
  }
  const staffCount = part.staves.length + (hasTabStaff(part) ? 1 : 0)
  if (isFirst && staffCount > 1) {
    content.push(element('staves', {}, staffCount))
  }
  part.staves.forEach((staff, index) => {
    const clef = staff.measures[measure]?.clef
    const before = staff.measures[measure - 1]
    if (clef && clef !== (before && endClef(before))) {
      content.push(clefElement(clef, index + 1))
    }
  })
  if (isFirst && part.instrument === 'guitar') {
    if (hasTabStaff(part)) content.push(tabClef(staffCount))
    content.push(...guitarAttributes(part, staffCount))
  }
  return content.length > 0 ? [element('attributes', {}, content)] : []
}

function clefElement(clef: Clef, staff: number): XmlElement {
  const [sign, line] = clef === 'bass' ? ['F', 4] : ['G', 2]
  return element('clef', { number: String(staff) }, [
    element('sign', {}, sign),
    element('line', {}, line),
    ...(clef === 'treble8vb' ? [element('clef-octave-change', {}, -1)] : []),
    ...(clef === 'treble8va' ? [element('clef-octave-change', {}, 1)] : []),
  ])
}

function hasTabStaff(part: Part): boolean {
  return part.instrument === 'guitar' && part.showTab === true
}

// A guitar's tablature as one more staff, with the same notes and where
// each is played: MusicXML has no setting for it, and other programs show
// it so. What is written around the notes stays on the staff above, and so
// do their fingers, fermatas, hairpins, and pedals, which are said once. How
// a string is played is said on both, since each draws it.
// An octave line is for notes on a staff, so the tablature has none, and where
// the staff has a slash the tablature is empty.
function tabStaves(part: Part): Staff[] {
  if (!hasTabStaff(part)) return []
  const { tuning = STANDARD_GUITAR_TUNING, capo = 0 } = part
  const onNeck = (measure: StaffMeasure, voice: number): Event[] =>
    (measure.voices[voice]?.events ?? []).map((written, event) => {
      if (written.slash) return unprinted(written)
      const { duration, notes } = written
      const places = neckPlaces(measure, { voice, event }, { tuning, capo })
      return {
        duration,
        notes: notes.map((note, i) => ({ ...unfingered(note), ...places[i] })),
      }
    })
  return part.staves.map(({ measures }) => ({
    measures: measures.map((measure) => ({
      clef: measure.clef,
      voices: measure.voices.map((_, voice) => ({
        events: onNeck(measure, voice),
      })),
    })),
  }))
}

function tabClef(staff: number): XmlElement {
  return element('clef', { number: String(staff) }, [
    element('sign', {}, 'TAB'),
    element('line', {}, 5),
  ])
}

function guitarAttributes(part: Part, staff: number): XmlElement[] {
  const written: XmlElement[] = []
  const strings = part.tuning ?? STANDARD_GUITAR_TUNING
  const details = [
    ...(hasTabStaff(part) ? [element('staff-lines', {}, strings.length)] : []),
    ...(part.tuning ?? []).map((midi, index) => openString(midi, index + 1)),
    ...(part.capo ? [element('capo', {}, part.capo)] : []),
  ]
  if (details.length > 0) {
    // These belong to the last staff, which is the tablature if there is one.
    const number = String(staff)
    written.push(element('staff-details', { number }, details))
  }
  const hasOctaveClef = part.staves.some((staff) =>
    staff.measures.some((measure) => clefsIn(measure).includes('treble8vb')),
  )
  if (!hasOctaveClef) {
    // Guitar notes under a plain clef are taken to sound an octave lower,
    // so a guitar part with no octave clef says that these don't.
    written.push(element('transpose', {}, [element('chromatic', {}, 0)]))
  }
  return written
}

const SHARP_NAMES = [
  ['C', 0],
  ['C', 1],
  ['D', 0],
  ['D', 1],
  ['E', 0],
  ['F', 0],
  ['F', 1],
  ['G', 0],
  ['G', 1],
  ['A', 0],
  ['A', 1],
  ['B', 0],
] as const

function openString(midi: number, line: number): XmlElement {
  const [step, alter] = SHARP_NAMES[midi % 12] ?? SHARP_NAMES[0]
  return element('staff-tuning', { line: String(line) }, [
    element('tuning-step', {}, step),
    ...(alter ? [element('tuning-alter', {}, alter)] : []),
    element('tuning-octave', {}, Math.floor(midi / 12) - 1),
  ])
}

// A measure's tempo: its words, its number as a metronome mark, or both.
// Words that name a tempo with no number printed still tell a player the
// number they stand for.
function tempoMark(meta: MeasureMeta): XmlElement[] {
  const { tempo, tempoWords } = meta
  if (tempo === undefined && tempoWords === undefined) return []
  const beat = tempoBeatOf(meta)
  const words = tempoWords && readTempoWords(tempoWords)
  const played = tempo ?? (words && words.kind === 'tempo' && words.tempo)
  const sound = played ? [element('sound', { tempo: String(played) })] : []
  const said = tempoWords
    ? [element('direction-type', {}, [element('words', {}, tempoWords)])]
    : []
  const number =
    tempo === undefined
      ? []
      : [
          element('direction-type', {}, [
            element('metronome', {}, [
              element('beat-unit', {}, beat.base),
              ...Array.from({ length: beat.dots }, () =>
                element('beat-unit-dot'),
              ),
              element('per-minute', {}, tempo / quartersIn(beat)),
            ]),
          ]),
        ]
  const direction = (...content: XmlElement[]) =>
    element('direction', { placement: 'above' }, content)
  // A "rit." is a mark of its own, which starts from the number.
  return words && words.kind === 'change' && number.length > 0
    ? [direction(...number, ...sound), direction(...said)]
    : [direction(...said, ...number, ...sound)]
}

function rehearsalMark({ rehearsal }: MeasureMeta): XmlElement[] {
  if (rehearsal === undefined) return []
  return [
    element('direction', { placement: 'above' }, [
      element('direction-type', {}, [element('rehearsal', {}, rehearsal)]),
    ]),
  ]
}

// The signs a jump goes to, at the measure's start. Each names itself in
// `sound` for the player, as the jump that goes to it does.
function signs(meta: MeasureMeta): XmlElement[] {
  const sign = (name: 'segno' | 'coda') =>
    element('direction', { placement: 'above' }, [
      element('direction-type', {}, [element(name)]),
      element('sound', { [name]: name }),
    ])
  return [
    ...(meta.segno ? [sign('segno')] : []),
    ...(meta.coda ? [sign('coda')] : []),
  ]
}

// The words of a jump, after the measure's notes.
function jumpWords(meta: MeasureMeta): XmlElement[] {
  const words = (text: string, sound: Record<string, string>) =>
    element('direction', { placement: 'above' }, [
      element('direction-type', {}, [element('words', {}, text)]),
      element('sound', sound),
    ])
  const goesBack =
    meta.jump && (meta.jump.startsWith('dc') ? 'dacapo' : 'dalsegno')
  return [
    ...(meta.toCoda ? [words('To Coda', { tocoda: 'coda' })] : []),
    ...(meta.fine ? [words('Fine', { fine: 'yes' })] : []),
    ...(meta.jump && goesBack
      ? [
          words(JUMP_WORDS[meta.jump], {
            [goesBack]: goesBack === 'dacapo' ? 'yes' : 'segno',
          }),
        ]
      : []),
  ]
}

// The number of a measure's ending as MusicXML writes it, "1" or "1,2".
function endingNumber(meta: MeasureMeta | undefined): string {
  return meta?.ending?.join(',') ?? ''
}

function startBarline(score: Score, measure: number): XmlElement[] {
  const meta = score.measures[measure]
  const ending = endingNumber(meta)
  const startsEnding =
    ending !== '' && ending !== endingNumber(score.measures[measure - 1])
  if (!meta?.repeatStart && !startsEnding) return []
  return [
    element('barline', { location: 'left' }, [
      ...(meta?.repeatStart ? [element('bar-style', {}, 'heavy-light')] : []),
      ...(startsEnding
        ? [element('ending', { number: ending, type: 'start' })]
        : []),
      ...(meta?.repeatStart
        ? [element('repeat', { direction: 'forward' })]
        : []),
    ]),
  ]
}

function endBarline(score: Score, measure: number): XmlElement[] {
  const meta = score.measures[measure]
  const ending = endingNumber(meta)
  const stopsEnding =
    ending !== '' && ending !== endingNumber(score.measures[measure + 1])
  const isHeavy = meta?.repeatEnd || measure === score.measures.length - 1
  if (!isHeavy && !stopsEnding) return []
  // An ending that goes on into the music after it has no closing hook.
  const type = isHeavy ? 'stop' : 'discontinue'
  return [
    element('barline', { location: 'right' }, [
      ...(isHeavy ? [element('bar-style', {}, 'light-heavy')] : []),
      ...(stopsEnding ? [element('ending', { number: ending, type })] : []),
      ...(meta?.repeatEnd
        ? [element('repeat', { direction: 'backward' })]
        : []),
    ]),
  ]
}
