// The marks for how a guitarist's fretting hand sounds a note: hammer-ons,
// pull-offs, and slides from the selected notes to the next.

import {
  eventAt,
  legatoTarget,
  midiNumber,
  partAt,
  setLegato,
  tiedChain,
  touchingEvent,
  type EventRef,
  type Legato,
} from '@gakufu/core'
import { LEGATO_WORD } from './legatoWords.ts'
import { apply, pickedNote, refuse, selected, type Editor } from './editor.ts'

type NotePlace = { ref: EventRef; note: number }

// The selected notes, or the one that is picked of a chord, each on the last
// piece it is tied into, from which it leads on.
function endsOfSelected(editor: Editor): NotePlace[] {
  const { score } = editor
  const picked = pickedNote(editor)
  const places = picked
    ? [{ ref: picked.at, note: picked.place }]
    : selected(editor).flatMap((ref) =>
        [...eventAt(score, ref).notes.keys()].map((note) => ({ ref, note })),
      )
  const last = places.filter(
    ({ ref, note }) => eventAt(score, ref).notes[note]?.tieToNext !== true,
  )
  if (last.length > 0) return last
  return places.map(({ ref, note }) => ({
    ref: tiedChain(score, ref).at(-1) ?? ref,
    note,
  }))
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
  const part = editor.selection?.head.part
  if (part === undefined) return editor
  if (partAt(score, part).instrument !== 'guitar') {
    return refuse(editor, `A ${LEGATO_WORD[kind]} is for a guitar part.`)
  }
  const notes = endsOfSelected(editor)
  const [first] = notes
  if (!first) {
    return refuse(editor, `A ${LEGATO_WORD[kind]} goes on a note.`)
  }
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
