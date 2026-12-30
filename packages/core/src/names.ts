// A score's title, its composer's name, and the text over and under its music,
// held to what a file holds of them. A score with a longer one is saved and
// shared as what can't be opened again, so what is typed too long is refused
// and what is read is cut.

import { LONGEST_TEXT } from './fileValues.ts'
import type { Score } from './model.ts'
import type { Reporter } from './musicxml/report.ts'

type Named = 'title' | 'composer'

// A text as a file holds it: whole, or cut to the longest one a file holds.
// A character that takes two places is kept whole or left out.
export function textThatFits(kind: Named | 'scoreText', text: string): string {
  const longest = LONGEST_TEXT[kind]
  if (text.length <= longest) return text
  const cut = text.slice(0, longest)
  return /[\ud800-\udbff]$/.test(cut) ? cut.slice(0, -1) : cut
}

type Names = Pick<Score, Named>

// The names an import read, each as a file holds it, with a line in the
// import's report when one was cut.
export function namesThatFit(names: Names, reporter: Reporter): Names {
  const title = textThatFits('title', names.title)
  const composer =
    names.composer === undefined
      ? undefined
      : textThatFits('composer', names.composer)
  if (title !== names.title || composer !== names.composer) {
    reporter.changed('A title or a composer’s name, cut: it was too long', 0)
  }
  return composer === undefined ? { title } : { title, composer }
}
