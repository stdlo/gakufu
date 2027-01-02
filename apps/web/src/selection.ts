// How the selection and the writing cursor move through the score: from event
// to event, by measures, between staves and voices, and to what is clicked.

import {
  cursorAt,
  eventAt,
  eventAtCursor,
  eventStarts,
  isRest,
  nextEvent,
  previousEvent,
  staffMeasureAt,
  voiceAt,
  type Event,
  type EventRef,
  type Pitch,
} from '@gakufu/core'
import { TEXT_BOXES } from './command.ts'
import {
  byApp,
  eventAtTick,
  firstEvent,
  hasEvent,
  here,
  holdsSelecting,
  isPrinted,
  eventBefore,
  leftOffOn,
  onHead,
  printedAt,
  refuse,
  sameEvent,
  selected,
  selectedSpan,
  single,
  type Editor,
  type Mode,
  type Selection,
} from './editor.ts'
import { inWords, type Told } from './pointer.ts'
import { inFreePlace } from './writingPlace.ts'

// Moves to the event before or after, and takes the selection on to it with
// `extend` or while selecting is held on. In Notes mode the cursor moves
// with it, and can also wait after the last event of the voice.
export function move(
  editor: Editor,
  direction: 'left' | 'right',
  extend = false,
): Editor {
  const { score, selection, mode, cursor } = editor
  const nothingThere =
    direction === 'left'
      ? 'Nothing comes before this.'
      : 'Nothing comes after this.'
  if (mode.name === 'notes') {
    const at = eventAtCursor(score, cursor)
    if (direction === 'right') {
      // After a note is written it stays selected and the cursor waits
      // past it. Going on first selects what is at the cursor, so a beat
      // is skipped only by going on again.
      // There is nothing to select in time that is not printed.
      const isAtCursor =
        at &&
        (!isPrinted(score, at) || (selection && sameEvent(selection.head, at)))
      if (!isAtCursor) {
        return {
          ...editor,
          selection: single(at),
          lastPitch: at ? pitchGoneTo(editor, at) : editor.lastPitch,
        }
      }
      const after = nextEvent(score, at)
      const end = eventStarts(voiceAt(score, at)).at(-1) ?? 0
      return after
        ? atCursor(editor, after)
        : { ...editor, cursor: { ...cursor, tick: end }, selection: undefined }
    }
    const before = eventBefore(score, cursor)
    if (!before) return refuse(editor, nothingThere)
    return atCursor(editor, before)
  }
  if (!selection) return { ...editor, selection: single(firstEvent(score)) }
  const step = direction === 'left' ? previousEvent : nextEvent
  // Words and chord symbols go on notes, so the moves between them skip rests.
  const isStop = (ref: EventRef) =>
    TEXT_BOXES.includes(mode.name)
      ? !isRest(eventAt(score, ref))
      : isPrinted(score, ref)
  let head = step(score, selection.head)
  while (head && !isStop(head)) head = step(score, head)
  if (!head) return refuse(editor, nothingThere)
  const grows = extend || holdsSelecting(editor)
  return {
    ...editor,
    selection: grows
      ? { anchor: selection.anchor, head, by: 'person' }
      : single(head),
    lastPitch: pitchGoneTo(editor, head),
  }
}

// The pitch that the next typed note is placed near once a place is gone to:
// its note, of a chord the lowest, which stacking builds up from. A rest leaves
// the last one, but on another staff, where the middle is nearer.
function pitchGoneTo(
  { score, selection, cursor, lastPitch }: Editor,
  ref: EventRef,
): Pitch | undefined {
  const [lowest] = eventAt(score, ref).notes
  const from = selection?.head ?? cursor
  const isOnSameStaff = from.part === ref.part && from.staff === ref.staff
  return lowest ?? (isOnSameStaff ? lastPitch : undefined)
}

// The writing cursor at an event of its voice, which is selected when it is
// printed.
export function atCursor(editor: Editor, ref: EventRef): Editor {
  return {
    ...editor,
    cursor: cursorAt(editor.score, ref),
    selection: isPrinted(editor.score, ref) ? single(ref) : undefined,
    lastPitch: pitchGoneTo(editor, ref),
  }
}

// The selection from its anchor to an event: undefined when the two are in
// different voices, but for whole measures, which are from one to the other
// on their staff whatever the voices.
function extended(editor: Editor, ref: EventRef): Selection | undefined {
  const { mode, selection } = editor
  const anchor = selection?.anchor
  const isOnEveryStaff = mode.name === 'measures' && mode.staves === 'part'
  if (anchor?.part !== ref.part) return undefined
  if (anchor.staff !== ref.staff && !isOnEveryStaff) return undefined
  if (anchor.staff === ref.staff && anchor.voice === ref.voice) {
    return { anchor, head: ref, by: 'person' }
  }
  if (mode.name !== 'measures') return undefined
  const inFirstVoice = { voice: 0, event: 0 }
  return {
    anchor: { ...anchor, staff: ref.staff, ...inFirstVoice },
    head: { ...ref, ...inFirstVoice },
    by: 'person',
  }
}

// What selecting on to another staff says. In Measures mode one more M takes
// both. A text box has the keyboard for its text, and while viewing nothing
// selects both.
function oneStaff({ name }: Mode): string {
  if (name === 'view') return 'A selection stays on one staff while viewing.'
  const isTyping = TEXT_BOXES.includes(name)
  const twice = name === 'measures' ? '' : ' twice'
  return inWords({
    keys: isTyping
      ? `A selection stays on one staff: “${BOTH_STAVES}” takes both.`
      : `A selection stays on one staff: press M${twice} for both.`,
    touch: 'One staff at a time. “Whole measure” has both.',
  })
}

// What a move to another staff is told while selecting is held on.
const ONE_STAFF_GROWS: Told = {
  keys: 'One staff at a time. In Measures, M takes both.',
  touch: 'One staff at a time. “Whole measure” has both.',
}

// What a change of voice is told then.
const ONE_VOICE_GROWS: Told = {
  keys: 'One voice at a time. Esc ends selecting.',
  touch: 'One voice at a time. “Stop” ends selecting.',
}

// What the button is called that goes to Measures with both staves selected.
export const BOTH_STAVES = 'Measures: both staves'

// Selects an event, as a click does; with `extend`, selects from the
// current selection's anchor to it when both are in one voice, and says when
// they are on two staves of a part. Where the event is not printed, the one
// that is next to it is selected.
export function select(
  editor: Editor,
  place: EventRef,
  extend = false,
): Editor {
  const ref = hasEvent(editor.score, place)
    ? printedAt(editor.score, place)
    : undefined
  if (!ref) return editor
  const selection = extend ? extended(editor, ref) : undefined
  const anchor = editor.selection?.anchor
  const isOtherStaff =
    extend && anchor?.part === ref.part && anchor.staff !== ref.staff
  return {
    ...editor,
    ...(isOtherStaff && !selection && { notice: oneStaff(editor.mode) }),
    selection: selection ?? single(ref),
    cursor: cursorAt(editor.score, ref),
    lastPitch: pitchGoneTo(editor, ref),
  }
}

// Selects on from the anchor to what a pointer chose. In another voice of the
// anchor's staff or on another staff of its part, where `select` would leave
// the run for that one event, the run goes as far along its own voice. Of
// another staff that is said, with an offer of the measures on both, and
// another part is refused while selecting is held on.
export function selectTowards(editor: Editor, ref: EventRef): Editor {
  const { mode, score, selection } = editor
  const anchor = selection?.anchor
  if (anchor && anchor.part !== ref.part && holdsSelecting(editor)) {
    return refuse(editor, 'Selecting stays in one part of the score.')
  }
  if (!anchor || anchor.part !== ref.part || extended(editor, ref)) {
    return select(editor, ref, true)
  }
  const { tick } = cursorAt(score, ref)
  const { part, staff, voice } = anchor
  const to = eventAtTick(score, {
    part,
    staff,
    voice,
    measure: ref.measure,
    tick,
  })
  const run = to?.voice === voice ? select(editor, to, true) : editor
  if (staff === ref.staff) {
    return run === editor
      ? refuse(editor, 'The voice being selected has nothing there.')
      : run
  }
  return refuse(
    run,
    oneStaff(mode),
    mode.name === 'view' ? undefined : 'bothStaves',
  )
}

// How many notes, slashes, and rests there are, in words: '4 notes and 1
// rest'. A chord is one of the notes.
export function countInWords(events: Event[]): string {
  const rests = events.filter(isRest).length
  const slashes = events.filter(({ slash }) => slash).length
  const notes = events.length - rests - slashes
  return new Intl.ListFormat('en').format([
    ...counted(notes, 'note', 'notes'),
    ...counted(slashes, 'slash', 'slashes'),
    ...counted(rests, 'rest', 'rests'),
  ])
}

function counted(count: number, one: string, several: string): string[] {
  return count > 0 ? [`${count} ${count === 1 ? one : several}`] : []
}

// Selects on to the note a finger rested on, and says how much that took,
// since a tap that was only slow looks the same.
export function restOn(editor: Editor, ref: EventRef): Editor {
  const chosen = selectTowards(editor, ref)
  // In Normal the status line says of any run how much is selected, by
  // `selectingInWords`.
  if (chosen.notice || chosen.mode.name === 'normal') return chosen
  const measures = chosen.mode.name === 'measures'
  const { first, last } = selectedSpan(chosen)
  const count = measures ? last - first + 1 : selected(chosen).length
  if (count < 2) return chosen
  const what = measures ? 'measures' : 'notes and rests'
  return refuse(
    chosen,
    `${count} ${what} selected. Tap one to select it alone.`,
  )
}

// Selects on to a whole measure, by the end of it that is further from the
// anchor.
export function selectMeasureTowards(editor: Editor, ref: EventRef): Editor {
  const anchor = editor.selection?.anchor
  const last = voiceAt(editor.score, ref).events.length - 1
  const isBefore = anchor !== undefined && ref.measure < anchor.measure
  return selectTowards(editor, { ...ref, event: isBefore ? 0 : last })
}

// Takes the measures the selection is in on every staff of its part, in
// Measures mode, where selecting is still held on if it was.
export function selectBothStaves(editor: Editor): Editor {
  const { selection } = editor
  if (!selection) return editor
  const whole = { voice: 0, event: 0 }
  const anchor = { ...selection.anchor, ...whole }
  const head = { ...selection.head, ...whole }
  if (!hasEvent(editor.score, anchor) || !hasEvent(editor.score, head)) {
    return editor
  }
  return {
    ...editor,
    selection: sameEvent(head, selection.head)
      ? { ...onHead(selection), anchor }
      : { anchor, head, by: 'app' },
    mode: {
      name: 'measures',
      staves: 'part',
      ...(holdsSelecting(editor) && { selecting: true }),
    },
  }
}

// Moves to a voice of the staff: its event at the cursor's place, or in Notes
// mode the first place from there on that is free in it, which nobody went to a
// note of. While selecting is held on it goes nowhere, since a selection is in
// one voice.
export function setVoice(editor: Editor, voice: number): Editor {
  const { score, cursor, selection } = editor
  const isWriting = editor.mode.name === 'notes'
  const from = isWriting ? cursor : selection && cursorAt(score, selection.head)
  if (!from) return editor
  if (holdsSelecting(editor)) return refuse(editor, ONE_VOICE_GROWS)
  if (from.voice === voice) return editor
  const measure = staffMeasureAt(score, from)
  const starts = eventStarts(measure.voices[voice] ?? { events: [] })
  const event = starts.slice(0, -1).findLastIndex((start) => start <= from.tick)
  const { part, staff } = from
  const ref = { part, staff, measure: from.measure, voice, event }
  if (event === -1) {
    return isWriting
      ? { ...editor, cursor: { ...from, voice }, selection: undefined }
      : refuse(
          editor,
          {
            keys: `Voice ${voice + 1} has nothing here yet: it is written in Notes.`,
            touch: `Voice ${voice + 1} is empty. Find it with “More” in “Notes”, then “Search”.`,
          },
          editor.mode.name === 'view' ? 'edit' : 'notes',
        )
  }
  return isWriting ? inFreePlace(editor, ref) : byApp(select(editor, ref))
}

// Goes to a staff of the part, for the hand it is for: to where writing left
// off there, or on a staff not written on yet to what is on the same beat.
export function goToHand(editor: Editor, staff: number): Editor {
  const from = editor.selection?.head ?? editor.cursor
  if (staff === from.staff) return editor
  const { score } = editor
  const cursor = leftOffOn(editor, { ...editor.cursor, part: from.part, staff })
  if (!cursor || holdsSelecting(editor)) {
    return moveStaff(editor, staff - from.staff)
  }
  const next = eventAtCursor(score, cursor)
  const last = eventBefore(score, cursor)
  // Notes has the note selected that was written last, and elsewhere it is what
  // comes after.
  const at = (editor.mode.name === 'notes' && last) || (next ?? last)
  if (!at) return editor
  const there = select(editor, at)
  return {
    ...there,
    selection:
      there.selection && at === last
        ? { ...there.selection, by: 'writing' }
        : byApp(there).selection,
    cursor,
    lastPitch: last && eventAt(score, last).notes[0],
  }
}

// Selects the whole measure the selection is in, in its voice.
export function selectMeasure(editor: Editor): Editor {
  const head = here(editor)
  if (!head) return editor
  const last = voiceAt(editor.score, head).events.length - 1
  const first = select(editor, { ...head, event: 0 })
  return select(first, { ...head, event: last }, last > 0)
}

// Moves to the first event of the measure before or after; with `extend`,
// selects from the current selection's anchor to it.
export function moveMeasure(
  editor: Editor,
  by: 1 | -1,
  extend = false,
): Editor {
  const head = here(editor)
  if (!head) return editor
  return goToMeasure(editor, head.measure + by, extend)
}

// Why a measure is not gone to: it is past an end of the score, or the voice
// that is selected has nothing in it.
function noMeasure({ score }: Editor, measure: number): string {
  if (measure < 0) return 'This is the first measure.'
  return measure < score.measures.length
    ? 'This voice has nothing in that measure.'
    : 'This is the last measure.'
}

// Moves to the first event of a measure, on the staff and in the voice the
// selection is in, and takes the selection on to it with `extend` or while
// selecting is held on. Whole measures are gone to whatever voices they have.
export function goToMeasure(
  editor: Editor,
  measure: number,
  extend = false,
): Editor {
  const head = here(editor)
  if (!head) return editor
  const target = [head.voice, ...(editor.mode.name === 'measures' ? [0] : [])]
    .map((voice) => ({ ...head, measure, voice, event: 0 }))
    .find((ref) => hasEvent(editor.score, ref))
  const grows = extend || holdsSelecting(editor)
  return target
    ? select(editor, target, grows)
    : refuse(editor, noMeasure(editor, measure))
}

// Selects a measure that a score opens at. Nobody went there, as to the first
// note of one that opens at its top.
export function openedAt(editor: Editor, measure: number): Editor {
  const gone = goToMeasure(editor, measure)
  return gone.selection && gone.selection !== editor.selection
    ? { ...gone, selection: { ...gone.selection, by: 'opening' } }
    : editor
}

// Moves to the staff above or below, to what is on the same beat there.
// While selecting is held on it goes nowhere, since a selection has one
// staff to grow along.
export function moveStaff(editor: Editor, by: number): Editor {
  const head = here(editor)
  if (!head) return editor
  if (holdsSelecting(editor)) return refuse(editor, ONE_STAFF_GROWS)
  const { score } = editor
  const staves = score.parts.flatMap((part, partIndex) =>
    part.staves.map((_, staff) => ({ part: partIndex, staff })),
  )
  const index = staves.findIndex(
    (slot) => slot.part === head.part && slot.staff === head.staff,
  )
  const slot = staves[index + by]
  if (!slot) {
    const where = by > 0 ? 'below' : 'above'
    return refuse(editor, `There is no staff ${where} this one.`)
  }
  const there = { ...head, ...slot, voice: 0 }
  const { tick } = cursorAt(score, head)
  const event = eventStarts(voiceAt(score, there)).findLastIndex(
    (start, at, starts) => start <= tick && at < starts.length - 1,
  )
  return select(editor, { ...there, event: Math.max(0, event) })
}
