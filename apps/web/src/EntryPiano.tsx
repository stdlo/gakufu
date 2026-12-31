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
import { expectSound } from '@gakufu/playback'
import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { partAtSelection, selected, type Editor } from './editor.ts'
import { clefHere, nearPitch, pitchName, typePitch } from './entry.ts'
import { soundKey } from './playback.ts'
import { useSounding } from './sounding.ts'
import { getEditor, update, useEditor } from './store.ts'
import { keepFocus } from './keepFocus.ts'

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

// Whether a key writes its note. In any mode but Notes it only sounds, and the
// score is left as it is.
function isWriting(): boolean {
  return getEditor().mode.name === 'notes'
}

function write(midi: number): void {
  update((editor) => typePitch(editor, midi))
}

// Sounds a key in the sound of the part the keyboard is for.
function sound(midi: number): void {
  const editor = getEditor()
  const { score } = editor
  const { key } = measureMetaAt(score, measureOf(editor))
  const part = partAt(score, partAtSelection(editor))
  soundKey(pitchFromMidi(midi, key), {
    instrument: part.instrument,
    sound: soundOf(part),
  })
}

// The measure the selection is in, or else the cursor.
function measureOf({ selection, cursor, score }: Editor): number {
  return Math.min(
    selection?.head.measure ?? cursor.measure,
    score.measures.length - 1,
  )
}

// A key sounds when it goes down, as a piano's does. It writes when the finger
// is lifted, since a finger that slides the keyboard is taken over by the
// browser before that and is to write nothing. Neither waits for the click,
// which a browser does not give for the second of two fingers that overlap.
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
        if (event.button !== 0) return
        if (isWriting()) pointer.current = event.pointerId
        else sound(midi)
      }}
      onPointerUp={(event) => {
        if (pointer.current === event.pointerId) write(midi)
        // A browser may let a finger turn the sound on only as it is lifted.
        // The key that went down is then heard.
        if (!isWriting()) expectSound()
        lift()
      }}
      onPointerCancel={lift}
      onPointerLeave={lift}
      onClick={(event) => {
        // Pressed by something that is no pointer, such as a screen reader.
        if (event.detail !== 0) return
        if (isWriting()) write(midi)
        else sound(midi)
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

// Where some keys begin and end, from the left of the whole keyboard.
function edgesOf(
  box: HTMLElement,
  midis: number[],
): { left: number; right: number } | undefined {
  const keys = midis
    .map((midi) => keyOn(box, midi))
    .filter((key) => key !== null)
  if (keys.length === 0) return undefined
  return {
    left: Math.min(...keys.map((key) => key.offsetLeft)),
    right: Math.max(...keys.map((key) => key.offsetLeft + key.offsetWidth)),
  }
}

function fits(box: HTMLElement, midis: number[]): boolean {
  const edges = edgesOf(box, midis)
  return edges !== undefined && edges.right - edges.left <= box.clientWidth
}

// One key, and as many of the others as there is room for beside it, the
// nearest first.
function fittingWith(
  box: HTMLElement,
  first: number,
  others: number[],
): number[] {
  return others
    .toSorted((a, b) => Math.abs(a - first) - Math.abs(b - first))
    .reduce(
      (shown, midi) => (fits(box, [...shown, midi]) ? [...shown, midi] : shown),
      [first],
    )
}

// Slides the keyboard to some keys, with the whole of the octave the lowest is
// in, from its C to its B, where there is room for it.
function show(box: HTMLElement, midis: number[]): void {
  const lowest = Math.min(...midis)
  const c = lowest - (lowest % 12)
  const withOctave = [c, ...midis, c + 11]
  const edges = edgesOf(box, fits(box, withOctave) ? withOctave : midis)
  if (edges) box.scrollLeft = (edges.left + edges.right - box.clientWidth) / 2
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
          ?.filter(({ at }) => at.part === partIndex)
          .flatMap(({ notes }) => notes) ??
        selected({ score, selection, mode: editing })
          .filter((ref) => ref.part === partIndex)
          .flatMap((ref) => eventAt(score, ref).notes)
      ).map((note) => midiNumber(note)),
    [sounding, score, selection, editing, partIndex],
  )
  const [lowestWritten] = written.map((note) => midiNumber(note))

  const box = useRef<HTMLDivElement>(null)
  const isTouched = useRef(false)
  const followTouch = (event: React.TouchEvent<HTMLElement>) => {
    const keyboard = event.currentTarget
    isTouched.current = [...event.nativeEvent.touches].some(
      ({ target }) => target instanceof Node && keyboard.contains(target),
    )
  }
  // On another staff, under another clef, or for another instrument, it goes to
  // the octave that the next note is likely in.
  useLayoutEffect(() => {
    if (box.current) show(box.current, [startingKey(getEditor())])
  }, [partIndex, staff, clef, lowest])
  // The lit keys are brought into sight as they change, but not from under a
  // finger, which is still down as the key it pressed writes a note. Where
  // there is no room for all, the highest that sounds is, which is most often
  // the melody, or the lowest of the selected note or chord, with those near it.
  useLayoutEffect(() => {
    const first = sounding ? Math.max(...lit) : lowestWritten
    if (!box.current || isTouched.current) return
    if (first === undefined || lit.length === 0) return
    const keyboard = box.current
    const shown = fittingWith(keyboard, first, lit)
    if (!shown.every((midi) => isInSight(keyboard, midi))) show(keyboard, shown)
  }, [sounding, lit, lowestWritten])

  return (
    <div
      className="entry-piano"
      role="group"
      aria-label="Piano keys"
      ref={box}
      onTouchStart={followTouch}
      onTouchEnd={followTouch}
      onTouchCancel={followTouch}
    >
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
