import {
  eventAt,
  instrumentRange,
  measureMetaAt,
  midiNumber,
  partAt,
  pitchFromMidi,
  type KeySignature,
  type Range,
} from '@gakufu/core'
import { expectSound } from '@gakufu/playback'
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
} from 'react'
import { partAtSelection, selected, type Editor } from '../editor.ts'
import { clefHere, nearPitch, pitchName } from '../entry.ts'
import { keepFocus } from '../keepFocus.ts'
import { isTyping } from '../modes.ts'
import { useSounding } from '../sounding.ts'
import { getEditor, useEditor } from '../store.ts'
import {
  drop,
  dropAll,
  lift,
  measureOf,
  strike,
  strikeKept,
  useHeld,
} from './hand.ts'
import type { Press } from './held.ts'
import {
  TYPED_SPAN,
  typeNear,
  useKeyLetters,
  useTypedFrom,
} from './typedKeys.ts'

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

function pressOf({ pointerId }: React.PointerEvent): Press {
  return { from: 'pointer', key: pointerId }
}

// Whether a pointer is over the keyboard. A finger that has left it is still
// heard by the key it pressed.
function isOverKeys(event: React.PointerEvent): boolean {
  const { clientX, clientY, currentTarget } = event
  const box = currentTarget.closest('.entry-piano')?.getBoundingClientRect()
  return (
    box !== undefined &&
    clientX >= box.left &&
    clientX <= box.right &&
    clientY >= box.top &&
    clientY <= box.bottom
  )
}

// A key of the keyboard. A finger that slides the keyboard is taken over by the
// browser, which calls its press off. Nothing waits for the click, which a
// browser does not give for the second of two fingers that overlap.
const Key = memo(function Key(props: {
  midi: number
  from: number
  name: string
  // The letter that plays it in musical typing.
  letter: string | undefined
  isLit: boolean
  isDown: boolean
}) {
  const { midi, from, name, letter, isLit, isDown } = props
  const callOff = (event: React.PointerEvent) => drop(pressOf(event))
  return (
    <button
      className={isBlack(midi) ? 'black' : 'white'}
      style={{ gridColumn: `${from + 1} / span 2` }}
      data-midi={midi}
      data-lit={isLit || undefined}
      data-down={isDown || undefined}
      aria-label={name}
      // A keyboard has the letters, and would have to pass every key here.
      tabIndex={-1}
      onPointerDown={(event) => {
        keepFocus(event)
        if (event.button !== 0) return
        if (event.shiftKey) {
          strikeKept(midi, event.timeStamp)
          return
        }
        strike(pressOf(event), midi, event.timeStamp)
      }}
      onPointerUp={(event) => {
        // A browser may let a finger turn the sound on only as it is lifted.
        // The key that went down is then heard.
        expectSound()
        if (isOverKeys(event)) lift(pressOf(event), event.timeStamp)
        else callOff(event)
      }}
      onPointerCancel={callOff}
      onPointerLeave={callOff}
      onClick={(event) => {
        // Pressed by something that is no pointer, such as a screen reader.
        if (event.detail !== 0) return
        const press = { from: 'click', key: midi }
        strike(press, midi, event.timeStamp)
        lift(press, event.timeStamp)
      }}
    >
      <span>
        {letter && <kbd>{letter}</kbd>}
        {midi % 12 === 0 && <small>{name}</small>}
      </span>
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

// The keys of the piano's window. While editing a key writes its very pitch,
// where a letter would write the nearest one, and while viewing it only sounds.
// They are the notes of the part's instrument, and slide sideways to those out of
// sight. The keys of the selected notes are lit, or while the score plays, those
// that sound.
export function EntryPiano({ box }: { box: RefObject<HTMLDivElement | null> }) {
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
  const held = useHeld()
  const typing = useEditor(isTyping)
  const typedFrom = useTypedFrom()
  const letters = useKeyLetters()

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

  const isTouched = useRef(false)
  const followTouch = (event: React.TouchEvent<HTMLElement>) => {
    const keyboard = event.currentTarget
    isTouched.current = [...event.nativeEvent.touches].some(
      ({ target }) => target instanceof Node && keyboard.contains(target),
    )
  }
  // A key that is no longer here will not say that it came up.
  useEffect(() => dropAll, [lowest, highest])
  // On another staff, under another clef, or for another instrument, it goes to
  // the octave that the next note is likely in, and the letters with it.
  useLayoutEffect(() => {
    const key = startingKey(getEditor())
    typeNear(key, { lowest, highest })
    if (box.current) show(box.current, [key])
  }, [box, partIndex, staff, clef, lowest, highest])
  // The keys that the letters play are brought into sight as they change.
  useLayoutEffect(() => {
    if (!box.current || !typing) return
    const last = typedFrom + TYPED_SPAN - 1
    show(box.current, [Math.max(typedFrom, lowest), Math.min(last, highest)])
  }, [box, typing, typedFrom, lowest, highest])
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
  }, [box, sounding, lit, lowestWritten])

  return (
    <div
      className="entry-piano drawing"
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
            letter={typing ? letters[midi - typedFrom] : undefined}
            isLit={lit.includes(midi)}
            isDown={held.some((one) => one.midi === midi)}
          />
        ))}
      </div>
    </div>
  )
}
