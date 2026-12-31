// What the screens of syncing share: the work of a press, and the fields for
// codes and words.

import { useState, type FormEvent } from 'react'
import { whyNot } from './standingWords.ts'

// What was typed in each field of that name, in order.
export function typedIn(
  event: FormEvent<HTMLFormElement>,
  name: string,
): string[] {
  event.preventDefault()
  return new FormData(event.currentTarget).getAll(name).map(String)
}

// How a field for a code or a word is typed in: as it is, with nothing
// corrected or remembered.
export const PLAIN = {
  autoCapitalize: 'off',
  autoComplete: 'off',
  spellCheck: false,
  required: true,
}

export function WordsField(props: { label: string }) {
  return (
    <label className="field">
      <span>{props.label}</span>
      <textarea name="words" rows={3} {...PLAIN} />
    </label>
  )
}

// The work of a press, one at a time, with why it was not done said under
// the buttons.
export function useWork() {
  const [problem, setProblem] = useState<string>()
  const [isBusy, setBusy] = useState(false)
  async function run(work: () => Promise<void>) {
    setProblem(undefined)
    setBusy(true)
    try {
      await work()
    } catch (error) {
      setProblem(whyNot(error))
    } finally {
      setBusy(false)
    }
  }
  const refusal = problem && (
    <p className="problem" role="alert">
      {problem}
    </p>
  )
  return { run, isBusy, refusal, forget: () => setProblem(undefined) }
}

// The 24 words, numbered.
export function WordList(props: { words: string[] }) {
  return (
    <ol className="words-to-save">
      {props.words.map((word, index) => (
        <li key={index}>{word}</li>
      ))}
    </ol>
  )
}
