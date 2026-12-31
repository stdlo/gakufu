import {
  eventAt,
  isRest,
  LONGEST_TEXT,
  nextEvent,
  previousEvent,
  setChordSymbol,
  setLyric,
  sungNeighbour,
  type EventRef,
} from '@gakufu/core'
import type { Box } from '@gakufu/render'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import type { BoxAction } from './command.ts'
import { apply, byApp, type Editor } from './editor.ts'
import { select } from './selection.ts'
import { commandFor, commandOn, whereOf } from './lookup.ts'
import { getEditor, update, useEditor } from './store.ts'
import { setOpenBox } from './textBox.ts'
import { changeVerse, moveVerse, openVerseText } from './verseText.ts'

type TextKind = 'lyrics' | 'chords'

// The next or previous event that is no rest, which is where a chord symbol
// goes.
function soundingNeighbour(
  editor: Editor,
  from: EventRef,
  direction: 1 | -1,
): EventRef | undefined {
  const step = direction === 1 ? nextEvent : previousEvent
  let ref = step(editor.score, from)
  while (ref && isRest(eventAt(editor.score, ref))) {
    ref = step(editor.score, ref)
  }
  return ref
}

// Moves the box in from an edge of the screen that it would stand past. One
// that is further off than that, as its note is, is left there.
function bringOnScreen(box: HTMLElement): void {
  const sheet = box.closest('.sheet')
  if (!sheet) return
  const { top, bottom } = sheet.getBoundingClientRect()
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(sheet)
  const at = box.getBoundingClientRect()
  const under = top + (Number.parseFloat(scrollPaddingTop) || 0) - at.top
  const over =
    at.bottom - bottom + (Number.parseFloat(scrollPaddingBottom) || 0)
  const by = Math.max(under, 0) - Math.max(over, 0)
  if (Math.abs(by) <= 2 * at.height) box.style.marginTop = `${by}px`
}

// A small box under a note for its lyric, or over it for its chord
// symbol. What it does at a key is in the table of commands: Space or a
// hyphen moves on to the next note that starts a sound, as words are typed
// under a melody, but is typed where the lyric has several words already,
// and Down and Up change verse. What a note has already is selected, so
// that typing puts new text in its place. What was typed is kept however
// the box is left.
export function TextEntry(props: {
  kind: TextKind
  at: EventRef
  box: Box
  verse: number
  // Whether the page is to stay where it is as the box opens, as when it opens
  // with its mode and not at a move to the next note.
  isStill: RefObject<boolean>
  onDone: () => void
}) {
  const { verse } = props
  const lyrics = props.kind === 'lyrics'
  const where = whereOf(getEditor())
  // Set once the box has saved its text, so that losing the focus
  // afterwards doesn't save it again.
  const settled = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  // What the box held before the last key.
  const held = useRef('')
  const event = eventAt(getEditor().score, props.at)
  const lyric = event.lyrics?.find((l) => l.verse === verse)
  const existing =
    props.kind === 'chords'
      ? (event.chordSymbol ?? '')
      : lyric
        ? lyric.text + (lyric.hyphenAfter ? '-' : '')
        : ''

  const { isStill } = props
  useLayoutEffect(() => {
    const box = input.current
    if (!box) return
    if (isStill.current) bringOnScreen(box)
    box.focus({ preventScroll: isStill.current })
  }, [isStill])

  // Undone or redone from a button, the note's text is not what the box
  // last kept, nor is it once the verse's words have moved. It is selected
  // then as when the box opens.
  useEditor((editor) => editor.future)
  useEffect(() => {
    const box = input.current
    if (!settled.current || !box || box.value.trim() === existing) return
    box.value = existing
    held.current = existing
    box.select()
  })

  function save(text: string, go: 1 | -1 | 0) {
    settled.current = true
    const neighbour = () =>
      lyrics
        ? sungNeighbour(getEditor().score, props.at, go || 1)
        : soundingNeighbour(getEditor(), props.at, go || 1)
    const to = go === 0 ? undefined : neighbour()
    // Text left as it was is not a change to undo.
    if (text.trim() === existing) {
      if (to) update((editor) => byApp(select(editor, to)))
      return
    }
    update((editor) => {
      const written = apply(editor, (score) =>
        props.kind === 'chords'
          ? setChordSymbol(score, props.at, text)
          : setLyric(score, props.at, verse, text),
      )
      return to ? byApp(select(written, to)) : written
    })
  }

  // A space or a hyphen is read from what went into the box, since a
  // phone's keyboard seldom says which key was pressed. It may also put in
  // a whole word with the space after it. One typed over all of the box, as
  // over a word that was selected when the box opened, goes after the text
  // and never takes its place.
  function onInput(event: React.InputEvent<HTMLInputElement>) {
    // The box stays open after some keys; what is typed next is new.
    settled.current = false
    const { data, inputType } = event.nativeEvent
    const isTyped =
      inputType === 'insertText' || inputType === 'insertCompositionText'
    const typed = isTyped ? data?.at(-1) : undefined
    const input = event.currentTarget
    const isOverAll =
      (typed === ' ' || typed === '-') &&
      input.value === typed &&
      held.current.trim() !== ''
    if (isOverAll) input.value = held.current + typed
    held.current = input.value
    const action = typed && commandOn(typed, where)?.box
    if (action !== 'next' && action !== 'hyphen') return
    const caret = input.selectionStart ?? input.value.length
    const text = input.value.slice(0, caret - 1) + input.value.slice(caret)
    // In a chord symbol a space is written, but for one before anything or
    // over all of it.
    if (!lyrics && !isOverAll && text.trim() !== '') return
    input.value = text
    held.current = text
    actions[action](input)
  }

  // What the box does at each of its keys. A space and a hyphen are text
  // until `onInput` has read them.
  const actions: Record<BoxAction, (input: HTMLInputElement) => void> = {
    next: (input) => save(input.value, 1),
    previous: (input) => save(input.value, -1),
    // A word that carries on already has its hyphen.
    hyphen: (input) => save(`${input.value.trim().replace(/-$/, '')}-`, 1),
    back: () => save('', -1),
    verseDown: (input) => toVerse(input, 1),
    verseUp: (input) => toVerse(input, -1),
    later: (input) => inVerse(input, (editor) => moveVerse(editor, 1)),
    earlier: (input) => inVerse(input, (editor) => moveVerse(editor, -1)),
    asText: (input) => inVerse(input, openVerseText),
    save: (input) => save(input.value, 0),
    keep: (input) => {
      save(input.value, 0)
      props.onDone()
    },
  }

  // Keeps what is typed, then changes the verse it is part of.
  function inVerse(
    input: HTMLInputElement,
    change: (editor: Editor) => Editor,
  ) {
    save(input.value, 0)
    update(change)
  }

  function toVerse(input: HTMLInputElement, by: 1 | -1) {
    inVerse(input, (editor) => changeVerse(editor, by))
  }

  // A button of the bar, or the command list, asks the box for what one
  // of its keys does.
  useEffect(() => {
    setOpenBox((action) => {
      if (input.current) actions[action](input.current)
    })
    return () => setOpenBox(undefined)
  })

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
      maxLength={lyrics ? LONGEST_TEXT.lyric : LONGEST_TEXT.chordSymbol}
      autoCapitalize="none"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint="done"
      onKeyDown={onKeyDown}
      onInput={onInput}
      onFocus={(event) => {
        held.current = event.currentTarget.value
        event.currentTarget.select()
      }}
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
