import {
  holdsChordSheet,
  holdsTab,
  importGuitarText,
  type ImportReport,
} from '@gakufu/core'
import { chordSemitones, parseChord } from '@gakufu/theory'
import { useEffect, useRef, useState } from 'react'
import { newId, saveScore } from './db.ts'

function chordTones(name: string): number[] | undefined {
  const chord = parseChord(name)
  return chord ? [...chordSemitones(chord)] : undefined
}

function isTextBox(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
  )
}

// Calls back with a tab or a chord sheet pasted anywhere on the page but
// into a text box.
export function usePastedTab(onTab: (text: string) => void): void {
  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData('text/plain') ?? ''
      if (isTextBox(event.target)) return
      if (!holdsTab(text) && !holdsChordSheet(text, chordTones)) return
      event.preventDefault()
      onTab(text)
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  })
}

// Makes a score of a guitar tab or a chord sheet in plain text, as tab
// sites have them.
export function PasteTab(props: {
  text: string
  onImported: (id: string, report: ImportReport) => void
}) {
  const [problem, setProblem] = useState<string>()
  const title = useRef<HTMLInputElement>(null)

  async function make(text: string, typedTitle: string) {
    setProblem(undefined)
    try {
      const { score, report } = importGuitarText(text, newId(), chordTones)
      const titled = { ...score, title: typedTitle || score.title }
      if (!titled.title) {
        setProblem('The text gives no title. Type one above.')
        title.current?.focus()
        return
      }
      await saveScore(titled)
      props.onImported(titled.id, report)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error))
    }
  }

  return (
    <form
      className="form"
      aria-label="Paste a tab"
      // Not an action, which would empty the boxes when a tab is refused.
      onSubmit={(event) => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        void make(String(form.get('tab')), String(form.get('title')).trim())
      }}
    >
      <p>
        Paste a tab, or words with chords over them. A tab is a line of dashes
        for each string, with the frets on them; a chord sheet has its chord
        names on a line over the words, or in brackets among them. Neither says
        how long anything lasts, so the rhythm, and a chord sheet's measures,
        will be a guess for you to put right.
      </p>
      <label className="tab-text">
        Tab
        <textarea
          name="tab"
          rows={14}
          wrap="off"
          spellCheck={false}
          autoFocus
          defaultValue={props.text}
        />
      </label>
      <label>
        Title
        <input name="title" ref={title} placeholder="From the text" />
      </label>
      <button type="submit" className="primary">
        Make a score
      </button>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
    </form>
  )
}
