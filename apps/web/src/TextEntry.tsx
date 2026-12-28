import {
  eventAt,
  nextEvent,
  previousEvent,
  setChordSymbol,
  setLyric,
  type EventRef,
} from '@gakufu/core'
import type { Box } from '@gakufu/render'
import { useEffect, useRef } from 'react'
import type { BoxAction } from './command.ts'
import { apply, type Editor } from './editor.ts'
import { select } from './selection.ts'
import { commandFor, commandOn, whereOf } from './lookup.ts'
import { getEditor, update, useEditor } from './store.ts'

type TextKind = 'lyrics' | 'chords'

// The next or previous event that has notes, which is where a syllable
// or a chord symbol goes.
function soundingNeighbour(
  editor: Editor,
  from: EventRef,
  direction: 1 | -1,
): EventRef | undefined {
  const step = direction === 1 ? nextEvent : previousEvent
  let ref = step(editor.score, from)
  while (ref && eventAt(editor.score, ref).notes.length === 0) {
    ref = step(editor.score, ref)
  }
  return ref
}

// A small box under a note for its lyric, or over it for its chord
// symbol. What it does at a key is in the table of commands: Space or a
// hyphen moves on to the next note, as words are typed under a melody,
// but is typed where the lyric has several words already, and Down and Up
// change verse. What was typed is kept however the box
// is left.
export function TextEntry(props: {
  kind: TextKind
  at: EventRef
  box: Box
  verse: number
  onVerse: (verse: number) => void
  onDone: () => void
}) {
  const { verse } = props
  const lyrics = props.kind === 'lyrics'
  const where = whereOf(getEditor())
  // Set once the box has saved its text, so that losing the focus
  // afterwards doesn't save it again.
  const settled = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const event = eventAt(getEditor().score, props.at)
  const lyric = event.lyrics?.find((l) => l.verse === verse)
  const existing =
    props.kind === 'chords'
      ? (event.chordSymbol ?? '')
      : lyric
        ? lyric.text + (lyric.hyphenAfter ? '-' : '')
        : ''

  // Undone or redone from a button, the note's text is not what the box
  // last kept.
  useEditor((editor) => editor.future)
  useEffect(() => {
    if (settled.current && input.current) input.current.value = existing
  })

  function save(text: string, go: 1 | -1 | 0) {
    settled.current = true
    const to =
      go === 0 ? undefined : soundingNeighbour(getEditor(), props.at, go)
    // Text left as it was is not a change to undo.
    if (text.trim() === existing) {
      if (to) update((editor) => select(editor, to))
      return
    }
    update((editor) => {
      const written = apply(editor, (score) =>
        props.kind === 'chords'
          ? setChordSymbol(score, props.at, text)
          : setLyric(score, props.at, verse, text),
      )
      return to ? select(written, to) : written
    })
  }

  // A space or a hyphen is read from what went into the box, since a
  // phone's keyboard seldom says which key was pressed. It may also put in
  // a whole word with the space after it.
  function onInput(event: React.InputEvent<HTMLInputElement>) {
    // The box stays open after some keys; what is typed next is new.
    settled.current = false
    const { data, inputType } = event.nativeEvent
    const isTyped =
      inputType === 'insertText' || inputType === 'insertCompositionText'
    const typed = isTyped ? data?.at(-1) : undefined
    const action = typed && commandOn(typed, where)?.box
    if (action !== 'next' && action !== 'hyphen') return
    const input = event.currentTarget
    const caret = input.selectionStart ?? input.value.length
    const text = input.value.slice(0, caret - 1) + input.value.slice(caret)
    // In a chord symbol a space is written, but for one before anything.
    if (!lyrics && text.trim() !== '') return
    input.value = text
    actions[action](input)
  }

  // What the box does at each of its keys. A space and a hyphen are text
  // until `onInput` has read them.
  const actions: Record<BoxAction, (input: HTMLInputElement) => void> = {
    next: (input) => save(input.value, 1),
    previous: (input) => save(input.value, -1),
    hyphen: (input) => save(`${input.value}-`, 1),
    back: () => save('', -1),
    verseDown: (input) => changeVerse(input, 1),
    verseUp: (input) => changeVerse(input, -1),
    keep: (input) => {
      save(input.value, 0)
      props.onDone()
    },
  }

  function changeVerse(input: HTMLInputElement, by: 1 | -1) {
    save(input.value, 0)
    props.onVerse(Math.max(1, verse + by))
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const action = commandFor(event, where)?.box
    const isText = event.key === ' ' || event.key === '-'
    if (!action || isText) return
    // Backspace goes back only from an empty box, and deletes otherwise.
    if (action === 'back' && input.value !== '') return
    event.preventDefault()
    actions[action](input)
  }

  const above = !lyrics
  return (
    <input
      ref={input}
      className="text-entry"
      aria-label={above ? 'Chord symbol' : `Lyric, verse ${verse}`}
      placeholder={above ? 'Am7' : verse > 1 ? `verse ${verse}` : 'lyric'}
      defaultValue={existing}
      autoFocus
      autoCapitalize="none"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="done"
      onKeyDown={onKeyDown}
      onInput={onInput}
      // The mode stays: only its key or its button leaves it.
      onBlur={(event) => {
        if (!settled.current) save(event.currentTarget.value, 0)
      }}
      style={{
        // Never over the edge of the page, where a phone would slide it.
        left: `min(${props.box.left - 6}px, 100% - 9ch)`,
        top: above ? props.box.top - 10 : props.box.top + props.box.height + 8,
        translate: above ? '0 -100%' : undefined,
      }}
    />
  )
}
