import {
  eventAt,
  instrumentRange,
  measureMetaAt,
  midiNumber,
  partAt,
  pitchFromMidi,
  soundOf,
  type KeySignature,
  type Range,
} from '@gakufu/core'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { partAtSelection, selected, type Editor } from './editor.ts'
import { clefHere, nearPitch, pitchName, typePitch } from './entry.ts'
import { audition } from './playback.ts'
import { useSounding } from './sounding.ts'
import { getEditor, update, useEditor } from './store.ts'
import { keepFocus } from './Tool.tsx'

const BLACK_KEYS = new Set([1, 3, 6, 8, 10])

function isBlack(midi: number): boolean {
  return BLACK_KEYS.has(midi % 12)
}

// A key, and how far it is from the left, in halves of a white key. A black
// key lies over the line between two white ones.
type PianoKey = { midi: number; from: number }

// The keys an instrument has notes for, from a white one to a white one.
function keysOver({ lowest, highest }: Range): PianoKey[] {
  const first = isBlack(lowest) ? lowest - 1 : lowest
  const last = isBlack(highest) ? highest + 1 : highest
  let whites = 0
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const midi = first + index
    if (isBlack(midi)) return { midi, from: 2 * whites - 1 }
    whites += 1
    return { midi, from: 2 * whites - 2 }
  })
}

// Writes a key's note where notes are written. In any other mode the key
// only sounds, in the sound of the part the keyboard is for, and the score
// is left as it is.
function press(midi: number): void {
  const editor = getEditor()
  if (editor.mode.name === 'notes') {
    update((now) => typePitch(now, midi))
    return
  }
  const { score } = editor
  const { key } = measureMetaAt(score, measureOf(editor))
  const part = partAt(score, partAtSelection(editor))
  audition([pitchFromMidi(midi, key)], soundOf(part))
}

// The measure the selection is in, or else the cursor.
function measureOf({ selection, cursor, score }: Editor): number {
  return Math.min(
    selection?.head.measure ?? cursor.measure,
    score.measures.length - 1,
  )
}

// It is pressed when the finger is lifted, and not at the click, which a
// browser does not give for the second of two fingers that overlap. A finger
// that slides the keyboard is taken over by the browser before that.
const Key = memo(function Key(props: {
  midi: number
  from: number
  name: string
  isLit: boolean
}) {
  const { midi, from, name, isLit } = props
  const pointer = useRef<number>(undefined)
  const lift = () => {
    pointer.current = undefined
  }
  return (
    <button
      className={isBlack(midi) ? 'black' : 'white'}
      style={{ gridColumn: `${from + 1} / span 2` }}
      data-midi={midi}
      data-lit={isLit || undefined}
      aria-label={name}
      // A keyboard has the letters, and would have to pass every key here.
      tabIndex={-1}
      onPointerDown={(event) => {
        keepFocus(event)
        if (event.button === 0) pointer.current = event.pointerId
      }}
      onPointerUp={(event) => {
        if (pointer.current === event.pointerId) press(midi)
        lift()
      }}
      onPointerCancel={lift}
      onPointerLeave={lift}
      onClick={(event) => {
        // Pressed by something that is no pointer, such as a screen reader.
        if (event.detail === 0) press(midi)
      }}
    >
      <span>{midi % 12 === 0 && name}</span>
    </button>
  )
})

// The key that the keyboard opens at: the lowest of the selected note or
// chord, or the one the next note is likely near.
function startingKey(editor: Editor): number {
  const head = editor.selection?.head
  const [lowest] = head ? eventAt(editor.score, head).notes : []
  return midiNumber(lowest ?? nearPitch(editor))
}

function keyOn(box: HTMLElement, midi: number): HTMLElement | null {
  return box.querySelector<HTMLElement>(`[data-midi="${midi}"]`)
}

// Whether the middle of a key is in sight. One at the edge can be pressed
// there, and the keyboard is not to move from under the finger.
function isInSight(box: HTMLElement, midi: number): boolean {
  const key = keyOn(box, midi)
  if (!key) return false
  const middle = key.offsetLeft + key.offsetWidth / 2 - box.scrollLeft
  return middle >= 0 && middle <= box.clientWidth
}

// Slides the keyboard to the octave a note is in, from its C to its B.
function showOctave(box: HTMLElement, midi: number): void {
  const c = midi - (midi % 12)
  const ends = [keyOn(box, c), keyOn(box, midi), keyOn(box, c + 11)].filter(
    (key) => key !== null,
  )
  const left = Math.min(...ends.map((key) => key.offsetLeft))
  const right = Math.max(...ends.map((key) => key.offsetLeft + key.offsetWidth))
  if (ends.length > 0) box.scrollLeft = (left + right - box.clientWidth) / 2
}

// The piano keyboard under the score. In Notes mode it writes notes: a key
// writes its very pitch where a letter would write the nearest one. In every
// other mode a key only sounds. It has the notes of the part's instrument and
// slides sideways to the others. The keys of the selected notes are lit, or
// while the score plays, those that sound.
export function EntryPiano() {
  const score = useEditor((editor) => editor.score)
  const selection = useEditor((editor) => editor.selection)
  const editing = useEditor((editor) => editor.mode)
  const head = selection?.head
  const measure = useEditor(measureOf)
  const partIndex = useEditor(partAtSelection)
  const staff = useEditor(
    (editor) => editor.selection?.head.staff ?? editor.cursor.staff,
  )
  const part = partAt(score, partIndex)
  const { fifths, mode } = measureMetaAt(score, measure).key
  const clef = useEditor(clefHere)
  const range = instrumentRange(part)
  const { lowest, highest } = range
  const sounding = useSounding()

  const keys = useMemo(() => {
    const key: KeySignature = { fifths, mode }
    return keysOver({ lowest, highest }).map((one) => ({
      ...one,
      name: pitchName(pitchFromMidi(one.midi, key)),
    }))
  }, [lowest, highest, fifths, mode])

  const written = head ? eventAt(score, head).notes : []
  const lit = useMemo(
    () =>
      (
        sounding
          ?.filter((group) => group.part === partIndex)
          .flatMap(({ notes }) => notes) ??
        selected({ score, selection, mode: editing })
          .filter((ref) => ref.part === partIndex)
          .flatMap((ref) => eventAt(score, ref).notes)
      ).map((note) => midiNumber(note)),
    [sounding, score, selection, editing, partIndex],
  )
  const [lowestWritten] = written.map((note) => midiNumber(note))

  const box = useRef<HTMLDivElement>(null)
  // On another staff, under another clef, or for another instrument, it goes to
  // the octave that the next note is likely in.
  useLayoutEffect(() => {
    if (box.current) showOctave(box.current, startingKey(getEditor()))
  }, [partIndex, staff, clef, lowest])
  // A note that is gone to is brought into sight. One that was written from
  // the keyboard is in sight already, and nothing moves under the finger.
  useLayoutEffect(() => {
    if (!box.current || lowestWritten === undefined) return
    if (!isInSight(box.current, lowestWritten)) {
      showOctave(box.current, lowestWritten)
    }
  }, [lowestWritten])

  return (
    <div className="entry-piano" role="group" aria-label="Piano keys" ref={box}>
      <div>
        {keys.map(({ midi, from, name }) => (
          <Key
            key={midi}
            midi={midi}
            from={from}
            name={name}
            isLit={lit.includes(midi)}
          />
        ))}
      </div>
    </div>
  )
}
