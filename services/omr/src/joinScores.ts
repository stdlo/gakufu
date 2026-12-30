import {
  childrenNamed,
  descendants,
  element,
  type XmlElement,
} from '@gakufu/core'
import { RecognitionError } from './recognitionError.ts'

// Puts the measures of the later scores after those of the first, part by
// part, under the first one's title and part names, each on a page of its own.
export function joinScores(scores: XmlElement[]): XmlElement {
  const [first, ...later] = scores
  if (!first) throw new Error('There is no score to join')
  const shape = staffCounts(first).join()
  if (later.some((score) => staffCounts(score).join() !== shape)) {
    throw new RecognitionError(
      'The pages hold pieces for different instruments. ' +
        'Import each piece on its own by choosing its pages.',
    )
  }
  const parts = childrenNamed(first, 'part').map((part, index) => ({
    ...part,
    children: [
      ...part.children,
      ...later.flatMap((score) =>
        onNewPage(childrenNamed(score, 'part')[index]),
      ),
    ],
  }))
  return {
    ...first,
    children: [
      ...first.children.filter(({ name }) => name !== 'part'),
      ...parts,
    ],
  }
}

// The measures of a part whose first one starts a page.
function onNewPage(part: XmlElement | undefined): XmlElement[] {
  const [first, ...others] = part?.children ?? []
  if (!first) return []
  const print = element('print', { 'new-page': 'yes' })
  return [{ ...first, children: [print, ...first.children] }, ...others]
}

// How many staves each part has. A part says so only when it is not one.
function staffCounts(score: XmlElement): number[] {
  return childrenNamed(score, 'part').map((part) =>
    Number(descendants(part, 'staves')[0]?.text ?? 1),
  )
}
