// The score as Gakufu keeps it: plain JSON, smaller than MusicXML, and
// addressed by position. A pitch is always the sounding pitch, spelled.

// Version 2 added the clef changes inside a measure and the octave lines of a
// staff. Version 3 added how long a syllable is held: before it, one was held
// along the notes a slur or tie joined to its own. Version 4 added grace
// notes, ornaments, arpeggios, tremolos, glissandos, breath marks, and
// caesuras, the dynamics past pp and ff, words at a note, and rehearsal
// marks. Version 5 added a guitar's hammer-ons, pull-offs, slides, and bends,
// and the name of an imported sound. Version 6 added the notes in parentheses,
// which a piano holds down and does not strike, the notes brought out, and the
// circle round a finger's number. Version 7 added slashes. Version 8 added which
// measures were compared with the original page: an older Gakufu would open a
// score without its ticks and take them off on every device.
export const SCHEMA_VERSION = 8

// How many voices a staff can have.
export const MAX_VOICES = 2

export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B'
export type Alter = -2 | -1 | 0 | 1 | 2
export type Pitch = { step: Step; alter: Alter; octave: number }

export type DurationBase =
  | 'whole'
  | 'half'
  | 'quarter'
  | 'eighth'
  | '16th'
  | '32nd'
  | '64th'

// A plain or dotted note value.
export type NoteValue = { base: DurationBase; dots: 0 | 1 | 2 }
export type Tuplet = { actual: number; normal: number }
export type Duration = NoteValue & { tuplet?: Tuplet }

// The finger a note is played with. On a keyboard, 1 is the thumb and 5
// the little finger. On a guitar it is a finger of the fretting hand: 1
// is the index finger, 4 the little finger, and 0 an open string.
export type Finger = 0 | 1 | 2 | 3 | 4 | 5
export const KEYBOARD_FINGERS: readonly Finger[] = [1, 2, 3, 4, 5]
export const FRETTING_FINGERS: readonly Finger[] = [0, 1, 2, 3, 4]

// The finger of a guitarist's other hand that plucks a note: the thumb
// (pulgar), the index, the middle, and the ring finger (anular).
export type PluckingFinger = 'p' | 'i' | 'm' | 'a'
export const PLUCKING_FINGERS: readonly PluckingFinger[] = ['p', 'i', 'm', 'a']

// How a guitarist's fretting hand goes on to another note of a string that
// rings already: a finger hammers onto a higher fret, pulls off to a lower
// one, or slides along the string to either.
export const LEGATOS = ['hammerOn', 'pullOff', 'slide'] as const
export type Legato = (typeof LEGATOS)[number]

// Which way the pitch goes in a slide that starts or ends at no fret in
// particular.
export const SLIDE_WAYS = ['up', 'down'] as const
export type SlideWay = (typeof SLIDE_WAYS)[number]

// How far a bend raises its note, in half steps: a quarter tone, a half tone,
// a whole tone, one and a half, or two.
export const BENT_BY = [0.5, 1, 2, 3, 4] as const
export type BentBy = (typeof BENT_BY)[number]

export type Bend = {
  by: BentBy
  // The string is bent before it is plucked, so the note starts at the pitch
  // it is bent to.
  before?: boolean
  // It is let back to the written pitch while the note sounds.
  released?: boolean
}

// Over or under the staff.
export type Side = 'above' | 'below'
export const SIDES: readonly Side[] = ['above', 'below']

export type Note = Pitch & {
  tieToNext?: boolean
  // Printed in parentheses. A piano's is held down without a sound, as the
  // keys that a hand keeps down through an exercise, so it is not struck. Any
  // other sounds as it would without them.
  inParentheses?: boolean
  // Printed with a larger head than the notes round it, and struck a little
  // harder than they are.
  broughtOut?: boolean
  // A guitar note's place on the neck: string 1 is the highest.
  string?: number
  fret?: number
  // A piano's or a guitar's note only: a recorder's fingering is a chart.
  finger?: Finger
  // Piano: the side its finger's number is printed on when that is not
  // its hand's own, as for a hand that crosses to the other staff.
  fingerSide?: Side
  // Piano: its finger's number is in a circle, by which a book points to one
  // finger among others. A circled number on a guitar is a string's.
  fingerCircled?: boolean
  // Guitar only.
  pluck?: PluckingFinger
  // The side its plucking finger's letter is printed on when that is not its
  // voice's own.
  pluckSide?: Side
  // Guitar only: how the note after it on its string is sounded without
  // being plucked. That note is one of the event that follows in its voice.
  legato?: Legato
  // Guitar only: a slide into the note from no written one, or off it to none,
  // the way the pitch goes. A note that leads to the next slides off to none.
  slideIn?: SlideWay
  slideOut?: SlideWay
  // Guitar only: the finger pushes the string aside, which raises its pitch
  // from the one that is written.
  bend?: Bend
}

export type Articulation =
  | 'staccato'
  | 'accent'
  | 'tenuto'
  | 'marcato'
  | 'staccatissimo'
export const ARTICULATIONS: readonly Articulation[] = [
  'staccato',
  'accent',
  'tenuto',
  'marcato',
  'staccatissimo',
]
// From `ppp` to `fff` a dynamic sets how loud the music is from its note
// on. `fp` strikes its note forte and is piano after it, and `sf`, `sfz`,
// `fz`, and `rfz` strike their note hard and leave the music as loud as it
// was.
export const DYNAMICS = [
  'ppp',
  'pp',
  'p',
  'mp',
  'mf',
  'f',
  'ff',
  'fff',
  'fp',
  'sf',
  'sfz',
  'fz',
  'rfz',
] as const
export type Dynamic = (typeof DYNAMICS)[number]

// What stops the sound after a note: a breath mark, the comma over the
// staff, or a caesura, the two strokes through its top line.
export const BREAKS = ['breath', 'caesura'] as const
export type Break = (typeof BREAKS)[number]

// A hairpin opens for a crescendo and closes for a diminuendo.
export type Hairpin = 'crescendo' | 'diminuendo'
export const HAIRPINS: readonly Hairpin[] = ['crescendo', 'diminuendo']

// The small notes played before a note or a chord, each of one pitch, in
// the order they are played.
export type GraceNotes = {
  pitches: Pitch[]
  // With a stroke through the stem they are an acciaccatura, played before
  // the beat. Without it they are an appoggiatura, played on the beat in
  // time taken from the note.
  slashed?: boolean
  // A slur leads from the first of them to the note.
  slurred?: boolean
}

// How many small notes one note can have before it.
export const MOST_GRACE_NOTES = 8

// A sign over a note for a figure played around it. A mordent goes to the
// note below and back, and has the stroke through its sign; an inverted
// mordent goes to the note above. A turn starts on the note above and an
// inverted turn on the note below.
export const ORNAMENTS = [
  'trill',
  'mordent',
  'invertedMordent',
  'turn',
  'invertedTurn',
] as const
export type OrnamentKind = (typeof ORNAMENTS)[number]

export type Ornament = {
  kind: OrnamentKind
  // The accidental printed over the sign. It is for the note the figure
  // goes to that is not the written one: the note below for a mordent, and
  // the note above for every other. Without it that note is as the key has
  // it.
  alter?: Alter
  // A trill's wavy line, drawn for as long as its note lasts.
  line?: boolean
}

// A chord's notes struck one after another: from the lowest up under the
// plain sign, and from the highest down under the sign with an arrow down.
export const ARPEGGIOS = ['up', 'down'] as const
export type Arpeggio = (typeof ARPEGGIOS)[number]

// How many strokes a tremolo has. Each halves the notes it is played in:
// one stroke on a quarter note is eighths, and three are thirty-seconds.
export const TREMOLO_STROKES = [1, 2, 3] as const
export type TremoloStrokes = (typeof TREMOLO_STROKES)[number]

export const GLISSANDOS = ['straight', 'wavy'] as const
export type Glissando = (typeof GLISSANDOS)[number]

export type Lyric = {
  verse: number
  text: string
  // The word goes on in the next syllable, so a hyphen follows this one.
  hyphenAfter?: boolean
  // How many of the notes after its own the syllable is held over, each one
  // where a syllable could be sung. The line after it runs to the last.
  heldOver?: number
}

// A slash in place of a note says to play the chord named there. On a beat it
// has no stem, and the player makes up the rhythm. On a written rhythm it has
// the stem, the beam, and the ties of a note of its length.
export const SLASHES = ['beat', 'rhythm'] as const
export type Slash = (typeof SLASHES)[number]

export type Event = {
  duration: Duration
  // No notes is a rest, or a slash where the event has one; more than one is
  // a chord.
  notes: Note[]
  // Only an event with no notes has a slash: it has a length and no pitch.
  slash?: Slash
  // Only a slash on a written rhythm is tied, to the slash after it.
  slashTied?: boolean
  // A rest that is not printed: time a second voice leaves empty before
  // one of its notes, as print does where a voice comes in during a
  // measure. It carries nothing but its length. The first voice has none,
  // since its rests show the beats.
  hidden?: boolean
  articulations?: Articulation[]
  dynamic?: Dynamic
  chordSymbol?: string
  // Words written at the note or rest that say how to play from there
  // ("dolce", "pizz."): over the staff and upright, or under it and in
  // italics, as expression is written. They change nothing that is played.
  words?: string
  wordsBelow?: boolean
  lyrics?: Lyric[]
  slurStart?: boolean
  slurEnd?: boolean
  // Only a note or a chord has small notes before it.
  grace?: GraceNotes
  // Only a note or a chord has an ornament, played on its top note.
  ornament?: Ornament
  // Only a note or a chord has the marks from here to the glissando.
  arpeggio?: Arpeggio
  // Strokes through the stem: the note is struck again and again.
  tremolo?: TremoloStrokes
  // Strokes between this event and the next of its voice in the measure,
  // which are played in turn. The two are notes of one length, a half, a
  // quarter, or an eighth, and each is drawn as a note of twice that, as
  // print writes the two with the length of both.
  tremoloToNext?: TremoloStrokes
  // A line from the top note to the top note of the event that follows in
  // its voice, played through the half steps between them.
  glissando?: Glissando
  // Only a note or a chord has a breath mark or a caesura after it.
  breakAfter?: Break
  // A hold: the note or rest lasts as long as the player likes.
  fermata?: boolean
  // The side it is printed on when that is not its voice's own.
  fermataSide?: Side
  // A hairpin runs from the event it starts on to the end of the next
  // event of its voice that ends one, which may be the same event.
  hairpinStart?: Hairpin
  hairpinEnd?: boolean
  // Piano only. The sustain pedal goes down as the event it starts on
  // does, and lifts as the next event of its voice that ends it stops
  // sounding. Where one ends and the next event starts another, the foot
  // lifts and retakes there.
  pedalStart?: boolean
  pedalEnd?: boolean
}

// Whether nothing is played at an event.
export function isRest(event: Event): boolean {
  return event.notes.length === 0 && event.slash === undefined
}

// Whether an event is held into the next by a tie, all of it or a part.
export function isTiedOn(event: Event): boolean {
  return (
    event.slashTied === true || event.notes.some(({ tieToNext }) => tieToNext)
  )
}

// Whether an event has anything but its notes, its length, and whether it
// is printed.
export function hasMarks(event: Event): boolean {
  const { notes: _, duration: __, hidden: ___, ...marks } = event
  return Object.keys(marks).length > 0
}

// The marks that run from one event of a voice to another, by the fields
// that say where each starts and ends.
export const SPANS = [
  { start: 'slurStart', end: 'slurEnd' },
  { start: 'hairpinStart', end: 'hairpinEnd' },
  { start: 'pedalStart', end: 'pedalEnd' },
] as const
export type SpanFields = (typeof SPANS)[number]

// A beam as an imported file has it, over the notes from one tick of the
// measure up to another.
export type Beam = { from: number; to: number }

export type Voice = {
  events: Event[]
  // The file's beams, kept only in an imported measure that does not add up
  // to its time, where they show which notes are a group. They are none where
  // the file has beams but not here, and unsaid where it says nothing of
  // beams. How notes are beamed on the page is worked out from their lengths.
  beams?: Beam[]
}

// `treble8vb` is the guitar's clef, which sounds an octave below the
// treble clef. `treble8va` is the soprano recorder's, which sounds an
// octave above it: its music is written an octave lower than it sounds.
export type Clef = 'treble' | 'bass' | 'treble8vb' | 'treble8va'

// A change of clef inside a measure: the staff is under `clef` from the
// tick `at`, counted from the measure's start, to its next change.
export type ClefChange = { at: number; clef: Clef }

export type StaffMeasure = {
  // The clef the measure starts under.
  clef: Clef
  // The clefs it changes to after its start, earliest first, each another
  // clef than the one before it. A clef is the staff's, so a change is held
  // by its time and reaches every voice.
  clefChanges?: ClefChange[]
  voices: Voice[]
  // For a measure a take was heard into with a note it was unsure of: a
  // number that stands for its pitches and lengths. While they still give
  // that number, nobody has changed one, and the measure is shown as
  // unsure.
  unsureOf?: number
  // What left it unsure: the reading of a page, a take, or a measure an
  // import added as a guess. It stays once the measure is unsure no longer. A
  // score from before this was kept has none.
  unsureFrom?: UnsureFrom
  // The issues found in this measure and passed as fine as it is
  // written, each by the words the finding is known by. A finding is not
  // shown again while it stays as it was passed.
  passed?: string[]
}
export type UnsureFrom = 'page' | 'take' | 'guess'

// An octave line as it is said. Under 8va and 15ma the notes are written one
// and two octaves below where they sound, with the line over the staff; under
// 8vb and 15mb they are written one and two octaves above, with the line
// under it.
export type OctaveLineKind = '8va' | '8vb' | '15ma' | '15mb'
export const OCTAVE_LINE_KINDS: readonly OctaveLineKind[] = [
  '8va',
  '8vb',
  '15ma',
  '15mb',
]

// A moment of a staff: a tick of one of its measures.
export type StaffTime = { measure: number; tick: number }

// An octave line runs from one moment of a staff up to another. It moves
// where the notes are written and never where they sound: every note of
// the staff that starts under it, in either voice, is drawn an octave or
// two from its pitch. It belongs to the staff's time and not to its notes,
// so it stays when the notes under it are typed again, split, tied, moved,
// or pasted over, and it has no end that an edit to a note could leave
// loose. Only adding and removing measures moves it.
export type OctaveLine = {
  kind: OctaveLineKind
  from: StaffTime
  to: StaffTime
}

export type Staff = {
  measures: StaffMeasure[]
  // In order, and no two over the same moment.
  octaveLines?: OctaveLine[]
}

export type Instrument = 'piano' | 'recorder' | 'guitar'

// The sounds a part can be played in. The first three the app makes
// itself, one for each instrument and under its name, so they need
// nothing fetched. The others are played from recordings of the real
// instrument, which are fetched when one is first chosen.
export const SOUNDS = [
  'piano',
  'guitar',
  'recorder',
  'grand-piano',
  'nylon-guitar',
  'steel-guitar',
  'baroque-recorder',
  'flute',
] as const
export type Sound = (typeof SOUNDS)[number]

// A sound of a soundfont that the user has in the browser. The score names it
// and never holds it, so where the soundfont is missing the part is played in
// its instrument's own sound.
export type ImportedSound = {
  // Tells the soundfont from any other: made from what is in it.
  font: string
  fontName: string
  // Which of its presets it is, and what that is called.
  bank: number
  program: number
  name: string
}

// The MIDI notes of a guitar's open strings in standard tuning, lowest
// first.
export const STANDARD_GUITAR_TUNING = [40, 45, 50, 55, 59, 64]

export type Part = {
  instrument: Instrument
  // A piano has two staves, or one where its page has one, and the others
  // have one. Every staff has one measure for each of the score's measures.
  staves: Staff[]
  // Whose the one staff of a piano part is, where the clef it starts in says
  // the other hand.
  hand?: Hand
  // Guitar: the MIDI note of each open string, lowest first.
  tuning?: number[]
  capo?: number
  recorder?: { size: 'soprano' | 'alto'; system: 'baroque' | 'german' }
  // The sound it is played in, when that is not its instrument's own: one of
  // the app's, or one of a soundfont. A part has one of the two at most.
  sound?: Sound
  importedSound?: ImportedSound
  // What is shown under the first staff, whatever the instrument: guitar
  // tablature, a recorder fingering for each note, and each note's name.
  showTab?: boolean
  showFingerings?: boolean
  showNoteNames?: boolean
}

export type TimeSignature = { beats: number; beatType: number }
export type KeySignature = { fifths: number; mode: 'major' | 'minor' }

// What every part shares about one measure. Each measure carries its own
// time and key, so a measure reads alone; a signature is drawn where it
// differs from the measure before.
export type MeasureMeta = {
  time: TimeSignature
  key: KeySignature
  // Quarter notes a minute, on the measure where the tempo is set.
  tempo?: number
  // The note the tempo is printed with, when it is not the beat of the
  // time signature.
  tempoBeat?: NoteValue
  // A pickup holds less than its time signature on purpose.
  pickup?: boolean
  repeatStart?: boolean
  repeatEnd?: boolean
  // The passes through a repeat that play this measure: [1] under a first
  // ending, [2] under a second.
  ending?: number[]
  // Words over the measure's start that say how fast to play: one that
  // names a tempo ("Allegro"), with or without the number in `tempo`, or
  // one that changes it ("rit.", "accel.", "a tempo").
  tempoWords?: string
  // A rehearsal mark over the measure's start: a letter, a number, or a
  // short name that players find their place by.
  rehearsal?: string
  // The signs a jump goes to, over the measure's start: the segno, and the
  // coda sign where the coda begins.
  segno?: boolean
  coda?: boolean
  // What is printed over the measure's end: "To Coda", "Fine", and the
  // jump back.
  toCoda?: boolean
  fine?: boolean
  jump?: Jump
  // Where the score was printed, a new line, or a new page, starts with this
  // measure. The first measure starts both, and does not say so.
  starts?: LineStart
  // For a score recognized from a page: which measure of the recognition
  // this one was, so it can still be found on the page after measures
  // are added or removed around it.
  recognized?: number
  // Stands for the measure as it was when a person ticked it as compared with
  // the original page. The tick holds only while the measure is still that:
  // `isCompared` tells.
  compared?: number
}

export const LINE_STARTS = ['line', 'page'] as const
export type LineStart = (typeof LINE_STARTS)[number]

// A jump back: da capo to the start, dal segno to the segno, and from
// there to the end, to "Fine", or to "To Coda" and on from the coda sign.
export type Jump =
  | 'dc'
  | 'dcAlFine'
  | 'dcAlCoda'
  | 'ds'
  | 'dsAlFine'
  | 'dsAlCoda'

// Each jump as it is printed.
export const JUMP_WORDS: Record<Jump, string> = {
  dc: 'D.C.',
  dcAlFine: 'D.C. al Fine',
  dcAlCoda: 'D.C. al Coda',
  ds: 'D.S.',
  dsAlFine: 'D.S. al Fine',
  dsAlCoda: 'D.S. al Coda',
}

// The octaves a note can be written in: a file with a note in another is
// refused, so no edit leaves one there.
export const LOWEST_OCTAVE = 0
export const HIGHEST_OCTAVE = 9

// The slowest and the fastest tempo a score holds, in quarter notes a
// minute.
export const SLOWEST_TEMPO = 1
export const FASTEST_TEMPO = 1000

export type Score = {
  id: string
  schemaVersion: typeof SCHEMA_VERSION
  title: string
  composer?: string
  // What the page says to the player over the music and under it, line by line.
  textAbove?: string
  textBelow?: string
  // How many measures stand on a line: as many as fit, or this many. Where
  // it is not said, the lines break where they did in print, or where the
  // measures say nothing of that, as many fit.
  lines?: 'fit' | number
  parts: Part[]
  measures: MeasureMeta[]
}

// The most measures that a score can be told to have on every line.
export const MOST_ON_LINE = 12

export type MeasureRef = { part: number; staff: number; measure: number }
export type VoiceRef = MeasureRef & { voice: number }
export type EventRef = VoiceRef & { event: number }

export function partAt(score: Score, part: number): Part {
  const found = score.parts[part]
  if (!found) throw new RangeError(`No part ${part}`)
  return found
}

export function staffMeasureAt(score: Score, ref: MeasureRef): StaffMeasure {
  const measure =
    score.parts[ref.part]?.staves[ref.staff]?.measures[ref.measure]
  if (!measure) {
    throw new RangeError(
      `No measure at part ${ref.part}, staff ${ref.staff}, ` +
        `measure ${ref.measure}`,
    )
  }
  return measure
}

export function voiceAt(score: Score, ref: VoiceRef): Voice {
  const voice = staffMeasureAt(score, ref).voices[ref.voice]
  if (!voice) {
    throw new RangeError(`No voice ${ref.voice} in measure ${ref.measure}`)
  }
  return voice
}

export function eventAt(score: Score, ref: EventRef): Event {
  const event = voiceAt(score, ref).events[ref.event]
  if (!event) {
    throw new RangeError(`No event ${ref.event} in measure ${ref.measure}`)
  }
  return event
}

// How many voices of a staff's measure have anything written in them.
export function voicesIn(measure: StaffMeasure): number {
  return measure.voices.filter(({ events }) => events.length > 0).length
}

// The side of the staff a mark of a voice is printed on unless it says
// otherwise: over the notes, and under those of a second voice.
function voiceSide(voice: number): Side {
  return voice === 0 ? 'above' : 'below'
}

export const HANDS = ['right', 'left'] as const
export type Hand = (typeof HANDS)[number]

// The hand a staff of a piano is for: the lower of two staves is the left
// hand's, and of one alone the part says it or else the clef it starts in.
export function handOf(
  { staves, hand }: Pick<Part, 'staves' | 'hand'>,
  staff: number,
): Hand {
  if (staves.length > 1) return staff > 0 ? 'left' : 'right'
  return hand ?? (staves[0]?.measures[0]?.clef === 'bass' ? 'left' : 'right')
}

// Whose hand a voice of a piano's staff is, and how many voices the staff's
// measure has.
type HandPlace = { hand: Hand; voice: number; voices: number }

// Where a piano's hand has its finger numbers printed. A staff's one voice
// is a hand: the right hand's numbers stand over it and the left hand's
// under it. Two voices on a staff keep to their own sides.
export function handSide(place: HandPlace): Side {
  if (place.voices > 1) return voiceSide(place.voice)
  return place.hand === 'right' ? 'above' : 'below'
}

// Where a piano note's finger is printed: on its hand's side, unless the
// note says the other.
export function fingerSide(note: Note, place: HandPlace): Side {
  return note.fingerSide ?? handSide(place)
}

// Where a guitar note's plucking finger is printed.
export function pluckSide(note: Note, voice: number): Side {
  return note.pluckSide ?? voiceSide(voice)
}

// Where an event's fermata is printed.
export function fermataSide(event: Event, voice: number): Side {
  return event.fermataSide ?? voiceSide(voice)
}

// The fingers a note of an instrument's part can be given. A recorder's
// fingering is a chart of its holes, so its notes take none.
export function fingersOf(instrument: Instrument): readonly Finger[] {
  if (instrument === 'piano') return KEYBOARD_FINGERS
  return instrument === 'guitar' ? FRETTING_FINGERS : []
}

// A note without the fingers that play it.
export function unfingered(note: Note): Note {
  const plain = { ...note }
  delete plain.finger
  delete plain.fingerSide
  delete plain.pluck
  delete plain.pluckSide
  return plain
}

export function measureMetaAt(score: Score, measure: number): MeasureMeta {
  const meta = score.measures[measure]
  if (!meta) throw new RangeError(`No measure ${measure}`)
  return meta
}

// Each measure's number as it is printed. A pickup is not counted, so it
// shares the number of the measure before it, or has 0 at the start.
export function measureNumbers(measures: MeasureMeta[]): number[] {
  let number = 0
  return measures.map((meta) => {
    if (!meta.pickup) number += 1
    return number
  })
}
