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
import { usePointer } from './pointer.ts'
import { Tool, type Run } from './Tool.tsx'
import { apply, byApp, type Editor } from './editor.ts'
import { select } from './selection.ts'
import { commandFor, commandOn, whereOf } from './lookup.ts'
import { getEditor, isHeld, update, useEditor } from './store.ts'
import { useTakenBefore } from './takenBefore.ts'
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
function bringOnScreen(box: HTMLElement, place: HTMLElement): void {
  const sheet = box.closest('.sheet')
  if (!sheet) return
  const { top, bottom } = sheet.getBoundingClientRect()
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(sheet)
  const at = box.getBoundingClientRect()
  const under = top + (Number.parseFloat(scrollPaddingTop) || 0) - at.top
  const over =
    at.bottom - bottom + (Number.parseFloat(scrollPaddingBottom) || 0)
  const by = Math.max(under, 0) - Math.max(over, 0)
  if (Math.abs(by) <= 2 * at.height) place.style.marginTop = `${by}px`
}

// A press on a button under the box is not one on the music it stands over.
function notOnMusic(event: React.SyntheticEvent): void {
  event.stopPropagation()
}

// Moves the buttons under the box in from the right edge of the page.
function bringOntoPage(tools: HTMLElement): void {
  const page = tools.offsetParent?.parentElement
  if (!page) return
  const past =
    tools.getBoundingClientRect().right - page.getBoundingClientRect().right
  if (past > 0) tools.style.left = `${-past}px`
}

// A small box under a note for its lyric, or over it for its chord
// symbol. What it does at a key is in the table of commands: Space or a
// hyphen moves on to the next note that starts a sound, as words are typed
// under a melody, but is typed where the lyric has several words already,
// Shift and Space type a space, and Down and Up change verse. What a note has
// already is selected, so that typing puts new text in its place. What was
// typed is kept however the box is left. Under a lyric's box a mouse has
// buttons for the keys that nothing on the page says: the hyphen, the space,
// the verses, and the words a note earlier or later. A finger has them in its
// kit and its “+”.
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
  // Set once the box has kept its text, so that losing the focus
  // afterwards doesn't keep it again.
  const settled = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const place = useRef<HTMLDivElement>(null)
  const tools = useRef<HTMLDivElement>(null)
  const hasTools = usePointer() !== 'touch' && lyrics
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
    if (!box || !place.current) return
    if (isStill.current) bringOnScreen(box, place.current)
    box.focus({ preventScroll: isStill.current })
  }, [isStill])

  useLayoutEffect(() => {
    if (tools.current) bringOntoPage(tools.current)
  }, [hasTools])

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
    // What can't be kept now, as another device's change is being taken, stays
    // in the box to be kept later.
    settled.current = !isHeld()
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
    // Over the whole of several words it goes on as over one, so that it goes
    // from note to note whatever they have.
    const at = isOverAll ? { ...where, hasSeveralWords: false } : where
    const action = typed && commandOn(typed, at)?.box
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

  // Puts a space in at the caret, or after the text where all of it is
  // selected, as when the box opens.
  function putSpace(input: HTMLInputElement) {
    const { value, selectionStart, selectionEnd } = input
    if (value.length >= input.maxLength) return
    const end = selectionEnd ?? value.length
    const isAll = selectionStart === 0 && end === value.length
    input.setRangeText(' ', isAll ? end : (selectionStart ?? end), end, 'end')
    settled.current = false
    held.current = input.value
  }

  // What the box does at each of its keys. A space and a hyphen that go on
  // are text until `onInput` has read them.
  const actions: Record<BoxAction, (input: HTMLInputElement) => void> = {
    next: (input) => save(input.value, 1),
    previous: (input) => save(input.value, -1),
    // A word that carries on already has its hyphen.
    hyphen: (input) => save(`${input.value.trim().replace(/-$/, '')}-`, 1),
    space: putSpace,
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

  function keepTyped(): boolean {
    if (input.current && !settled.current) save(input.current.value, 0)
    return true
  }
  useTakenBefore(keepTyped)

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

  // A button of the bar, or Find, asks the box for what one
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
    const isText = action !== 'space' && /^[ -]$/.test(event.key)
    if (!action || isText) return
    // Backspace goes back only from an empty box, and deletes otherwise.
    if (action === 'back' && input.value !== '') return
    event.preventDefault()
    actions[action](input)
  }

  // A button under the box does what its command's key does in it.
  const ask: Run = ({ box }) => {
    if (box && input.current) actions[box](input.current)
  }

  const above = !lyrics
  return (
    <div
      ref={place}
      className="text-entry-place"
      style={{
        // Never over the edge of the page, where a phone would slide it.
        left: `min(${props.box.left - 6}px, 100% - 9ch)`,
        top: above ? props.box.top - 10 : props.box.top + props.box.height + 8,
        translate: above ? '0 -100%' : undefined,
      }}
    >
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
        onBlur={keepTyped}
      />
      {hasTools && (
        <div
          ref={tools}
          className="text-tools"
          role="toolbar"
          aria-label="Words"
          onPointerDown={notOnMusic}
          onClick={notOnMusic}
        >
          <Tool id="carryOn" run={ask} symbol="-" />
          <Tool id="wordSpace" run={ask} text="Space" />
          <Tool id="previousVerse" run={ask} icon="up" />
          <Tool id="nextVerse" run={ask} icon="down" />
          <Tool
            id="wordsEarlier"
            run={ask}
            text="Earlier"
            label="Words one note earlier"
          />
          <Tool
            id="wordsLater"
            run={ask}
            text="Later"
            label="Words one note later"
          />
        </div>
      )}
    </div>
  )
}
