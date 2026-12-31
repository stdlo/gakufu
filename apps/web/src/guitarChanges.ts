// The marks for how a guitarist's fretting hand sounds a note: hammer-ons,
// pull-offs, and slides from the selected notes to the next, and slides into
// them and off them, and bends.

import {
  eventAt,
  fretAt,
  legatoTarget,
  midiNumber,
  partAt,
  setBend,
  setLegato,
  setSlideIn,
  setSlideOut,
  tiedChain,
  touchingEvent,
  type Bend,
  type BentBy,
  type EventRef,
  type Legato,
  type Note,
  type SlideWay,
} from '@gakufu/core'
import { LEGATO_WORD } from './legatoWords.ts'
import { apply, pickedNote, refuse, selected, type Editor } from './editor.ts'

type NotePlace = { ref: EventRef; note: number }

// The selected notes, or the one that is picked of a chord, each on a piece of
// those it is tied into: the first, where it is struck, or the last, from
// which it leads on.
function selectedNotes(editor: Editor, piece: 'first' | 'last'): NotePlace[] {
  const { score } = editor
  const picked = pickedNote(editor)
  const places = picked
    ? [{ ref: picked.at, note: picked.place }]
    : selected(editor).flatMap((ref) =>
        [...eventAt(score, ref).notes.keys()].map((note) => ({ ref, note })),
      )
  const pieces = places.map(({ ref, note }) => ({
    ref: tiedChain(score, ref).at(piece === 'first' ? 0 : -1) ?? ref,
    note,
  }))
  const seen = new Set<string>()
  return pieces.filter(({ ref, note }) => {
    const key = `${ref.voice}:${ref.measure}:${ref.event}:${note}`
    return !seen.has(key) && seen.add(key)
  })
}

// Refuses what is done to notes of a guitar where the selection has none.
function refuseWithout(editor: Editor, name: string): Editor | undefined {
  const part = editor.selection?.head.part
  if (part === undefined) return editor
  if (partAt(editor.score, part).instrument !== 'guitar') {
    return refuse(editor, `${name} is for a guitar part.`)
  }
  const hasNote = selected(editor).some(
    (ref) => eventAt(editor.score, ref).notes.length > 0,
  )
  return hasNote ? undefined : refuse(editor, `${name} goes on a note.`)
}

// Why a note does not lead to the next in this way.
function cannotLead(editor: Editor, at: NotePlace, legato: Legato): string {
  const { score } = editor
  const name = `A ${LEGATO_WORD[legato]}`
  const next = touchingEvent(score, at.ref)
  const from = eventAt(score, at.ref).notes.at(-1)
  const to = next && eventAt(score, next).notes.at(-1)
  if (!from || !to) return `${name} leads to the next note.`
  const rise = midiNumber(to) - midiNumber(from)
  if (legato === 'hammerOn' && rise <= 0) {
    return 'The next note is no higher. Try “pull”.'
  }
  if (legato === 'pullOff' && rise >= 0) {
    return 'The next note is no lower. Try “hammer”.'
  }
  return legato === 'slide'
    ? 'A slide goes between two frets of one string.'
    : `${name} needs both notes on one string.`
}

// The selected notes that can lead to the next in this way.
function leadingNotes(editor: Editor, kind: Legato): NotePlace[] {
  return selectedNotes(editor, 'last').filter(({ ref, note }) =>
    legatoTarget(editor.score, ref, note, kind),
  )
}

// Whether something is so of all of these notes, where there are any.
function allAre(
  { score }: Editor,
  notes: NotePlace[],
  is: (note: Note) => boolean,
): boolean {
  return (
    notes.length > 0 &&
    notes.every(({ ref, note }) => {
      const written = eventAt(score, ref).notes[note]
      return written !== undefined && is(written)
    })
  )
}

export function isLedBy(editor: Editor, kind: Legato): boolean {
  const notes = leadingNotes(editor, kind)
  return allAre(editor, notes, ({ legato }) => legato === kind)
}

// Leads each selected note that can to the note after it on its string, in
// place of how it led there, or takes that away when all of them do so.
export function legato(editor: Editor, kind: Legato): Editor {
  const refused = refuseWithout(editor, `A ${LEGATO_WORD[kind]}`)
  if (refused) return refused
  const notes = selectedNotes(editor, 'last')
  const [first] = notes
  if (!first) return editor
  const able = leadingNotes(editor, kind)
  if (able.length === 0) return refuse(editor, cannotLead(editor, first, kind))
  const allHave = isLedBy(editor, kind)
  return apply(editor, (before) =>
    able.reduce((edited, { ref, note }) => {
      if (allHave) return setLegato(edited, ref, note, undefined)
      // A note led to before may have put this one's next on another string.
      return legatoTarget(edited, ref, note, kind)
        ? setLegato(edited, ref, note, kind)
        : edited
    }, before),
  )
}

// The selected notes whose string is pressed at that end of them.
function slidingNotes(
  editor: Editor,
  end: 'slideIn' | 'slideOut',
): NotePlace[] {
  const notes = selectedNotes(editor, end === 'slideIn' ? 'first' : 'last')
  return notes.filter(({ ref, note }) => fretAt(editor.score, ref, note))
}

export function hasSlide(
  editor: Editor,
  end: 'slideIn' | 'slideOut',
  way: SlideWay,
): boolean {
  const notes = slidingNotes(editor, end)
  return allAre(editor, notes, (note) => note[end] === way)
}

// Slides into the selected notes from no other, or off them to none, the way
// the pitch goes, or takes the slide away where all of them have it. A string
// has to be pressed to be slid along.
export function slideAlone(
  editor: Editor,
  end: 'slideIn' | 'slideOut',
  way: SlideWay,
): Editor {
  const refused = refuseWithout(editor, 'A slide')
  if (refused) return refused
  const pressed = slidingNotes(editor, end)
  if (pressed.length === 0) {
    return refuse(editor, 'An open string has no slide.')
  }
  const allHave = hasSlide(editor, end, way)
  const set = end === 'slideIn' ? setSlideIn : setSlideOut
  return apply(editor, (before) =>
    pressed.reduce(
      (edited, { ref, note }) =>
        set(edited, ref, note, allHave ? undefined : way),
      before,
    ),
  )
}

// How far a bend goes, by what is typed for it.
const AMOUNTS: Record<string, BentBy> = {
  '1/4': 0.5,
  '¼': 0.5,
  quarter: 0.5,
  '1/2': 1,
  '½': 1,
  half: 1,
  full: 2,
  '1': 2,
  '1 1/2': 3,
  '1½': 3,
  '2': 4,
}

// What a bend of each size is called.
const AMOUNT_NAMES: Record<BentBy, string> = {
  0.5: '1/4',
  1: '1/2',
  2: 'full',
  3: '1 1/2',
  4: '2',
}

// Reads “full”, “1/2 release”, or “pre full release”. With no amount it is a
// whole tone.
function readBend(answer: string): Bend | undefined {
  const words = answer
    .trim()
    .toLowerCase()
    .split(/[\s-]+/)
  const amount = words.filter((word) => !['pre', 'release'].includes(word))
  const by = amount.length > 0 ? AMOUNTS[amount.join(' ')] : 2
  return by === undefined
    ? undefined
    : {
        by,
        ...(words.includes('pre') && { before: true }),
        ...(words.includes('release') && { released: true }),
      }
}

// The selected note's bend as it is typed.
export function bendTyped(editor: Editor): string {
  const [first] = selectedNotes(editor, 'first')
  const written =
    first && eventAt(editor.score, first.ref).notes[first.note]?.bend
  if (!written) return ''
  return [
    ...(written.before ? ['pre'] : []),
    AMOUNT_NAMES[written.by],
    ...(written.released ? ['release'] : []),
  ].join(' ')
}

// Bends the strings of the selected notes as it is typed, where they are
// pressed. With nothing typed their bends go.
export function bend(editor: Editor, answer: string): Editor {
  const refused = refuseWithout(editor, 'A bend')
  if (refused) return refused
  const notes = selectedNotes(editor, 'first')
  const bent = answer.trim() === '' ? undefined : readBend(answer)
  if (answer.trim() !== '' && !bent) {
    return refuse(editor, 'A bend is “full”, “1/2”, or “1/4”.')
  }
  const pressed = notes.filter(({ ref, note }) =>
    fretAt(editor.score, ref, note),
  )
  if (bent && pressed.length === 0) {
    return refuse(editor, 'An open string is not bent.')
  }
  return apply(editor, (score) =>
    (bent ? pressed : notes).reduce(
      (edited, { ref, note }) => setBend(edited, ref, note, bent),
      score,
    ),
  )
}
