// What is said of a typed title or composer's name that a file can't hold.

import { textThatFits } from '@gakufu/core'

// Why a typed name is not taken, when it is longer than a file holds.
export function tooLongFor(
  kind: 'title' | 'composer',
  typed: string,
): string | undefined {
  const fits = textThatFits(kind, typed)
  if (fits === typed) return undefined
  const most = fits.length.toLocaleString('en')
  return `${kind === 'title' ? 'Title' : 'Composer'} too long. At most ${most} characters.`
}

// What is called so until somebody names it.
export const UNNAMED = {
  score: 'New tune',
  song: 'New song',
  list: 'New list',
} as const

// A name as a field holds it, which one that the app gave gives way in to the first
// letter that is typed.
export function typedOver(name: string): {
  value: string
  placeholder?: string
} {
  const isGiven = Object.values<string>(UNNAMED).includes(name)
  return isGiven ? { value: '', placeholder: name } : { value: name }
}
