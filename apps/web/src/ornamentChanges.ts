// The ornament over the selected notes: a trill, a mordent, or a turn, a
// trill's wavy line, and the accidental over the sign.

import {
  eventAt,
  setOrnament,
  tiedChain,
  type EventRef,
  type Ornament,
  type OrnamentKind,
  type Score,
} from '@gakufu/core'
import { apply, refuse, selected, type Editor } from './editor.ts'
import { SIGN_OF, SIGNS } from './graceChanges.ts'

// The selected notes an ornament goes on. One over a note cut into tied
// pieces is over the piece that is struck, whichever of them is selected.
function struck(editor: Editor): EventRef[] {
  const places = new Map<string, EventRef>()
  for (const ref of selected(editor)) {
    const first = tiedChain(editor.score, ref)[0] ?? ref
    if (eventAt(editor.score, first).notes.length > 0) {
      places.set(JSON.stringify(first), first)
    }
  }
  return [...places.values()]
}

// Changes the ornament each of these notes has, where it has one.
function change(
  score: Score,
  refs: EventRef[],
  changed: (ornament: Ornament) => Ornament,
): Score {
  return refs.reduce((edited, ref) => {
    const { ornament } = eventAt(edited, ref)
    return ornament ? setOrnament(edited, [ref], changed(ornament)) : edited
  }, score)
}

// Puts an ornament over the selected notes, in place of another, or takes
// it off when all of them have it.
export function ornament(editor: Editor, kind: OrnamentKind): Editor {
  const refs = struck(editor)
  if (refs.length === 0) return refuse(editor, 'An ornament goes on a note.')
  const allHave = hasOrnament(editor, kind)
  return apply(editor, (score) =>
    setOrnament(score, refs, allHave ? undefined : { kind }),
  )
}

export function hasOrnament(editor: Editor, kind: OrnamentKind): boolean {
  const refs = struck(editor)
  return (
    refs.length > 0 &&
    refs.every((ref) => eventAt(editor.score, ref).ornament?.kind === kind)
  )
}

// The selected notes that have a trill.
function trilledNotes(editor: Editor): EventRef[] {
  return struck(editor).filter(
    (ref) => eventAt(editor.score, ref).ornament?.kind === 'trill',
  )
}

export function hasTrillLine(editor: Editor): boolean {
  const refs = trilledNotes(editor)
  return (
    refs.length > 0 &&
    refs.every((ref) => eventAt(editor.score, ref).ornament?.line)
  )
}

// Draws the wavy line after the trills of the selected notes, or takes it
// away when all of them have it.
export function trillLine(editor: Editor): Editor {
  const trilled = trilledNotes(editor)
  if (trilled.length === 0) {
    return refuse(editor, 'A wavy line goes after a trill.')
  }
  const allHave = hasTrillLine(editor)
  return apply(editor, (score) =>
    change(score, trilled, ({ line: _, ...rest }) =>
      allHave ? rest : { ...rest, line: true },
    ),
  )
}

// Puts the accidental typed over the ornaments of the selected notes. With
// nothing typed it is taken off.
export function ornamentSign(editor: Editor, answer: string): Editor {
  const signed = struck(editor).filter(
    (ref) => eventAt(editor.score, ref).ornament,
  )
  if (signed.length === 0) {
    return refuse(editor, 'The selected notes have no ornament for a sign.')
  }
  const typed = answer.trim().toLowerCase()
  const alter = SIGNS[typed]
  if (typed !== '' && alter === undefined) {
    return refuse(editor, 'A sign is “#”, “b”, or “n”.')
  }
  return apply(editor, (score) =>
    change(score, signed, ({ alter: _, ...rest }) =>
      alter === undefined ? rest : { ...rest, alter },
    ),
  )
}

// The accidental over the ornament of the selected note, as it is typed.
export function ornamentSignTyped(editor: Editor): string {
  const [first] = struck(editor)
  const alter = first && eventAt(editor.score, first).ornament?.alter
  return alter === undefined ? '' : SIGN_OF[alter]
}
