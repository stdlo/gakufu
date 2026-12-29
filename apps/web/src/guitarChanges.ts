// The marks for how a guitarist's fretting hand sounds a note: hammer-ons,
// pull-offs, and slides from the selected notes to the next, and slides into
// them and off them.

import {
  eventAt,
  fretAt,
  legatoTarget,
  midiNumber,
  partAt,
  setLegato,
  setSlideIn,
  setSlideOut,
  tiedChain,
  touchingEvent,
  type EventRef,
  type Legato,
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

// Leads each selected note that can to the note after it on its string, in
// place of how it led there, or takes that away when all of them do so.
export function legato(editor: Editor, kind: Legato): Editor {
  const { score } = editor
  const refused = refuseWithout(editor, `A ${LEGATO_WORD[kind]}`)
  if (refused) return refused
  const notes = selectedNotes(editor, 'last')
  const [first] = notes
  if (!first) return editor
  const able = notes.filter(({ ref, note }) =>
    legatoTarget(score, ref, note, kind),
  )
  if (able.length === 0) return refuse(editor, cannotLead(editor, first, kind))
  const allHave = able.every(
    ({ ref, note }) => eventAt(score, ref).notes[note]?.legato === kind,
  )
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
  const { score } = editor
  const notes = selectedNotes(editor, end === 'slideIn' ? 'first' : 'last')
  const pressed = notes.filter(({ ref, note }) => fretAt(score, ref, note))
  if (pressed.length === 0) {
    return refuse(editor, 'An open string has no slide.')
  }
  const allHave = pressed.every(
    ({ ref, note }) => eventAt(score, ref).notes[note]?.[end] === way,
  )
  const set = end === 'slideIn' ? setSlideIn : setSlideOut
  return apply(editor, (before) =>
    pressed.reduce(
      (edited, { ref, note }) =>
        set(edited, ref, note, allHave ? undefined : way),
      before,
    ),
  )
}
