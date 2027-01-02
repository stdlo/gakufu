import { useEffect, useEffectEvent, useRef, type ReactNode } from 'react'
import { usePointer } from '../pointer.ts'
import type { SongEditing } from './editing.ts'
import { ToldItems } from './ToldBar.tsx'

// How a song is typed, in a song that has nothing yet.
const EXAMPLE = `[Verse 1]
G            D
The words go under their chords

[Intro]
e|---0---2---|
B|---1---3---|`

// Where in the text its opening puts the caret. Each is an object of its own, so that
// the same place can be gone to again.
export type Caret = { at: number }

// The words, the chords, and the riffs of a song as one text, beside the song
// or over it. The song has each letter as it is typed.
export function SongText(props: {
  text: NonNullable<SongEditing['text']>
  caret: Caret
  // The boxes for what the song is called and whose it is.
  names: ReactNode
  // What is to be known of the names of its chords, if anything is.
  note: string | undefined
  // Whether to ask if it is closed with some of it not in the song.
  asksToClose: boolean
  onType: (text: string) => void
  onClose: () => void
  onCloseAnyway: () => void
}) {
  const { text, caret } = props
  const { typed, problem, told } = text
  const isByTouch = usePointer() === 'touch'
  const box = useRef<HTMLTextAreaElement>(null)
  const goToCaret = useEffectEvent(({ at }: Caret) => {
    const area = box.current
    if (!area) return
    area.focus({ preventScroll: true })
    area.setSelectionRange(at, at)
    // No line is broken to fit, so each is as high as any other.
    const lineOf = (end: number) => typed.slice(0, end).split('\n').length
    const share = (lineOf(at) - 1) / lineOf(typed.length)
    area.scrollTop = share * area.scrollHeight - area.clientHeight / 3
  })
  useEffect(() => goToCaret(caret), [caret])
  return (
    <section className="song-text" aria-label="Text of the song">
      {/* A finger has Done on the bar. */}
      {!isByTouch && (
        <header>
          <h2>Text</h2>
          <button onClick={props.onClose}>Close</button>
        </header>
      )}
      <div className="names">{props.names}</div>
      <p>
        {props.note ??
          'Chords over the words, and a section’s name in brackets.'}
      </p>
      <textarea
        ref={box}
        aria-label="Words, chords, and riffs"
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        placeholder={EXAMPLE}
        value={typed}
        onChange={(event) => props.onType(event.target.value)}
      />
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {props.asksToClose && (
        <p className="asks" role="alert">
          What was typed since would be lost.{' '}
          <button onClick={props.onCloseAnyway}>Close anyway</button>
        </p>
      )}
      {told.length > 0 && (
        <details className="imported">
          <summary>Not all is kept as typed.</summary>
          <ToldItems told={told} />
        </details>
      )}
    </section>
  )
}
