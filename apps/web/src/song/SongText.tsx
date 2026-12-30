import { useEffect, useRef } from 'react'
import { keepOffKeyboard } from '../keyboardRoom.ts'
import type { SongEditing } from './editing.ts'
import { ToldItems } from './ToldBar.tsx'

// How a song is typed, in a song that has nothing yet.
const EXAMPLE = `[Verse 1]
G            D
The words go under their chords

[Intro]
e|---0---2---|
B|---1---3---|`

// The words, the chords, and the riffs of a song as one text, beside the song
// or over it. The song has each letter as it is typed.
export function SongText(props: {
  text: NonNullable<SongEditing['text']>
  // What is to be known of the names of its chords, if anything is.
  note: string | undefined
  // Whether to ask if it is closed with some of it not in the song.
  asksToClose: boolean
  onType: (text: string) => void
  onClose: () => void
  onCloseAnyway: () => void
}) {
  const { typed, problem, told } = props.text
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    box.current?.focus({ preventScroll: true })
    box.current?.setSelectionRange(0, 0)
    return keepOffKeyboard()
  }, [])
  return (
    <section className="song-text" aria-label="Text of the song">
      <header>
        <h2>Text</h2>
        <button onClick={props.onClose}>Close</button>
      </header>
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
