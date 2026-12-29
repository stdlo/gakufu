import {
  eventAt,
  instrumentRange,
  measureMetaAt,
  midiNumber,
  partAt,
  pitchFromMidi,
  staffMeasureAt,
  type KeySignature,
  type Range,
} from '@gakufu/core'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import type { Editor } from './editor.ts'
import { nearPitch, pitchName, typePitch } from './entry.ts'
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

function write(midi: number): void {
  update((editor) => typePitch(editor, midi))
}

// It writes when the finger is lifted, and not at the click, which a browser
// does not give for the second of two fingers that overlap. A finger that
// slides the keyboard is taken over by the browser before that.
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
        if (pointer.current === event.pointerId) write(midi)
        lift()
      }}
      onPointerCancel={lift}
      onPointerLeave={lift}
      onClick={(event) => {
        // Pressed by something that is no pointer, such as a screen reader.
        if (event.detail === 0) write(midi)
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

// The piano keyboard under the score, which writes notes in Notes mode: a key
// writes its very pitch where a letter would write the nearest one. It has
// the notes of the part's instrument and slides sideways to the others. The
// keys of the note at the cursor are lit, or while the score plays, those
// that sound.
export function EntryPiano() {
  const score = useEditor((editor) => editor.score)
  const head = useEditor((editor) => editor.selection?.head)
  const measure = useEditor(({ selection, cursor, score: { measures } }) =>
    Math.min(selection?.head.measure ?? cursor.measure, measures.length - 1),
  )
  const partIndex = useEditor((editor) => editor.cursor.part)
  const staff = useEditor((editor) => editor.cursor.staff)
  const part = partAt(score, partIndex)
  const { fifths, mode } = measureMetaAt(score, measure).key
  const { clef } = staffMeasureAt(score, { part: partIndex, staff, measure })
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
  const lit = (
    sounding
      ?.filter((group) => group.part === partIndex)
      .flatMap(({ notes }) => notes) ?? written
  ).map((note) => midiNumber(note))
  const [lowestWritten] = written.map((note) => midiNumber(note))

  const box = useRef<HTMLDivElement>(null)
  // On another staff, or for another instrument, it goes to the octave that
  // the next note is likely in.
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
