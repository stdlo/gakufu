// What the screens of syncing share: the work of a press, why it was not
// done, and the fields for codes and words.

import {
  AddressError,
  CodeError,
  OtherProtocol,
  PhraseError,
  PlaceError,
  PlaceLies,
} from '@gakufu/place'
import { useState, type FormEvent } from 'react'
import { NotFetched } from '../lazy.ts'
import { wordsOf } from './standingWords.ts'

export function whyNot(error: unknown): string {
  if (
    error instanceof AddressError ||
    error instanceof CodeError ||
    error instanceof NotFetched ||
    error instanceof PhraseError
  ) {
    return error.message
  }
  if (error instanceof OtherProtocol) {
    return wordsOf(error.isLater ? 'newer' : 'older')
  }
  if (error instanceof PlaceLies) return wordsOf('wrong')
  if (error instanceof PlaceError) {
    const { status, reason } = error
    if (status === undefined) {
      return 'The server wasn’t reached. Check the network.'
    }
    if (reason) return wordsOf(reason)
    if (status >= 500) return 'The server is down. Try again later.'
    // A place from before it was asked such a thing knows nothing of it.
    if (status === 404) return wordsOf('older')
    return wordsOf('refused')
  }
  // Nothing foreseen: what it was is in the browser's log, and its name here.
  console.error(error)
  return `It failed: ${error instanceof Error ? error.name : 'no reason given'}.`
}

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
