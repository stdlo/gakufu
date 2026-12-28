import {
  eventAt,
  nextEvent,
  previousEvent,
  setChordSymbol,
  setLyric,
  type EventRef,
} from '@gakufu/core'
import type { Box } from '@gakufu/render'
import { useRef } from 'react'
import { apply, select, type Editor } from './editor.ts'
import { getEditor, update } from './store.ts'

export type TextKind = 'lyrics' | 'chord'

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
// symbol. Space or a hyphen moves on to the next note, as words are
// typed under a melody; Down and Up change verse. Leaving the box any
// other way than Escape keeps what was typed.
export function TextEntry(props: {
  kind: TextKind
  at: EventRef
  box: Box
  verse: number
  onVerse: (verse: number) => void
  onDone: () => void
}) {
  const { verse } = props
  // Set once the box has saved its text or been cancelled, so that
  // losing the focus afterwards doesn't save it again.
  const settled = useRef(false)
  const event = eventAt(getEditor().score, props.at)
  const lyric = event.lyrics?.find((l) => l.verse === verse)
  const existing =
    props.kind === 'chord'
      ? (event.chordSymbol ?? '')
      : lyric
        ? lyric.text + (lyric.hyphenAfter ? '-' : '')
        : ''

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
        props.kind === 'chord'
          ? setChordSymbol(score, props.at, text)
          : setLyric(score, props.at, verse, text),
      )
      return to ? select(written, to) : written
    })
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const lyrics = props.kind === 'lyrics'
    const moveOn =
      event.key === 'Tab' ||
      (event.key === ' ' && (lyrics || input.value.trim() === ''))
    if (moveOn) {
      event.preventDefault()
      save(input.value, event.shiftKey ? -1 : 1)
    } else if (event.key === '-' && lyrics) {
      event.preventDefault()
      save(`${input.value}-`, 1)
    } else if (event.key === 'Enter') {
      save(input.value, 0)
      props.onDone()
    } else if (event.key === 'Escape') {
      settled.current = true
      props.onDone()
    } else if (event.key === 'Backspace' && input.value === '') {
      event.preventDefault()
      save('', -1)
    } else if (
      lyrics &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp')
    ) {
      event.preventDefault()
      save(input.value, 0)
      props.onVerse(Math.max(1, verse + (event.key === 'ArrowDown' ? 1 : -1)))
    }
  }

  const above = props.kind === 'chord'
  return (
    <input
      className="text-entry"
      aria-label={above ? 'Chord symbol' : `Lyric, verse ${verse}`}
      placeholder={above ? 'Am7' : verse > 1 ? `verse ${verse}` : 'lyric'}
      defaultValue={existing}
      autoFocus
      autoCapitalize="none"
      autoComplete="off"
      autoCorrect="off"
      onKeyDown={onKeyDown}
      // The box stays open after some keys; what is typed next is new.
      onInput={() => {
        settled.current = false
      }}
      onBlur={(event) => {
        if (settled.current) return
        save(event.currentTarget.value, 0)
        props.onDone()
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
