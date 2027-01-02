import { holdAlongSlurs, splitWords } from '@gakufu/core'
import { useEffect, useLayoutEffect, useRef } from 'react'
import { byApp, sameEvent } from './editor.ts'
import { keyName } from './keyNames.ts'
import { commandById, commandFor, whereOf } from './lookup.ts'
import { select } from './selection.ts'
import { getEditor, update, useEditor } from './store.ts'
import { keepFocus } from './keepFocus.ts'
import {
  caretAt,
  dropVerseText,
  fitOf,
  KEEP_TEXT,
  keepVerseText,
  openText,
  typeVerseText,
  whereAt,
} from './verseText.ts'

// The marks of a verse's text, for a phone, whose keyboard has them three
// taps away. The space inside a note's words is called what it is called at
// the box for one note.
const MARKS = [
  { mark: '-', does: 'Hyphen: next syllable' },
  { mark: '_', does: 'Underscore: hold a note' },
  { mark: '*', does: 'Star: pass a note' },
  { mark: '~', says: 'Space', does: commandById('wordSpace').title },
]

// Selects the note that the caret's syllable goes on.
function followCaret(area: HTMLTextAreaElement) {
  const opened = openText(getEditor())
  const place = opened && whereAt(opened, area.selectionStart).place
  const selected = getEditor().selection?.head
  if (place && !(selected && sameEvent(place, selected))) {
    update((editor) => byApp(select(editor, place)))
  }
}

// The words of the verses as one text, at the foot of the page while it is
// open in Lyrics. What is typed is drawn on the notes at once, and the note
// the caret's syllable goes on is the selected one, so a click on a note
// finds its syllable in the text. Ctrl+Enter or Keep takes the words as one
// change, and Escape or Cancel leaves them as they were. Two buttons do by
// rule what is tedious by hand, and show it in the text to be put right.
export function VerseText() {
  const text = useEditor(openText)
  const head = useEditor((editor) => editor.selection?.head)
  const box = useRef<HTMLTextAreaElement>(null)
  // Where the caret was last seen. The key that opened the text is let go over
  // it, and goes nowhere by that.
  const lastCaret = useRef<number>(undefined)
  // Where the caret goes once a button's change to the text is in the box.
  const wanted = useRef<number>(undefined)

  // The text opens with the caret at the selected note's syllable.
  useLayoutEffect(() => {
    const { mode, selection } = getEditor()
    const opened = openText(getEditor())
    if (!box.current || !opened || !selection || mode.name !== 'lyrics') return
    const at = caretAt(opened, selection.head, mode.verse)
    box.current.setSelectionRange(at, at)
    lastCaret.current = at
  }, [])

  // A note selected on the page puts the caret at its syllable, in the
  // verse the caret is in. The caret's own note is selected already.
  useEffect(() => {
    const area = box.current
    const opened = openText(getEditor())
    if (!area || !opened || !head) return
    const { verse, place } = whereAt(opened, area.selectionStart)
    const isPlace = opened.places.some((ref) => sameEvent(ref, head))
    if (!isPlace || (place && sameEvent(place, head))) return
    const at = caretAt(opened, head, verse)
    area.setSelectionRange(at, at)
  }, [head])

  // After a button has changed the text, the caret is put where the button
  // wants it, and its note is the selected one.
  const now = text?.now
  useLayoutEffect(() => {
    const area = box.current
    if (!area || wanted.current === undefined) return
    area.setSelectionRange(wanted.current, wanted.current)
    wanted.current = undefined
    followCaret(area)
  }, [now])

  if (!text) return null
  const fit = fitOf(text)

  function followMoved(area: HTMLTextAreaElement) {
    if (area.selectionStart === lastCaret.current) return
    lastCaret.current = area.selectionStart
    followCaret(area)
  }

  function type(now: string) {
    update((editor) => typeVerseText(editor, now))
  }

  // Puts a mark in at the caret, which stays after it.
  function insert(mark: string) {
    const area = box.current
    if (!area || !text) return
    const { selectionStart: from, selectionEnd: to } = area
    rewrite(text.now.slice(0, from) + mark + text.now.slice(to), from + 1)
  }

  // Changes the text from a button: the box keeps the keyboard, and the
  // caret goes where it is wanted once the box has the new text.
  function rewrite(now: string, caret = now.length) {
    wanted.current = caret
    type(now)
    box.current?.focus()
  }

  return (
    <form
      className="verse-text"
      data-help="words"
      onSubmit={(event) => {
        event.preventDefault()
        update(keepVerseText)
      }}
    >
      <textarea
        ref={box}
        autoFocus
        aria-label="Paste a verse"
        placeholder="- splits, _ holds, ~ joins"
        rows={4}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        value={text.now}
        onChange={(event) => {
          type(event.target.value)
          lastCaret.current = event.target.selectionStart
          followCaret(event.target)
        }}
        // Wherever the caret is put, by a key or a press.
        onKeyUp={(event) => followMoved(event.currentTarget)}
        onClick={(event) => followMoved(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') update(dropVerseText)
          else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            update(keepVerseText)
          } else if (commandFor(event, whereOf(getEditor()))?.box === 'space') {
            insert('~')
          } else return
          event.preventDefault()
        }}
      />
      <div className="actions">
        <output className={fit.isOver ? 'problem' : undefined}>
          {fit.says}
        </output>
        <span className="marks">
          {MARKS.map(({ mark, says, does }) => (
            <button
              key={mark}
              type="button"
              aria-label={does}
              onPointerDown={keepFocus}
              onClick={() => insert(mark)}
            >
              {says ?? mark}
            </button>
          ))}
        </span>
        <button type="button" onClick={() => rewrite(splitWords(text.now))}>
          Split words
        </button>
        <button
          type="button"
          onClick={() =>
            rewrite(holdAlongSlurs(getEditor().score, text.places, text.now))
          }
        >
          Hold along slurs
        </button>
        <button type="button" onClick={() => update(dropVerseText)}>
          Cancel
        </button>
        <button
          className="primary"
          aria-description={`Keep (${keyName(KEEP_TEXT)})`}
        >
          Keep
        </button>
      </div>
    </form>
  )
}
