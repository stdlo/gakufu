// The music as it would be with what is looked at in a menu or on the typed
// line, which is drawn in place of the score until it is run or left. Nothing
// of it is kept.

import type { Score } from '@gakufu/core'
import { useEffect, useSyncExternalStore } from 'react'
import { isQuestion, type Choice } from './choices.ts'
import type { Editor } from './editor.ts'
import { useEditor } from './store.ts'
import { tryOut } from './tryOut.ts'

let previewed: Score | undefined
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function preview(score: Score | undefined): void {
  if (score === previewed) return
  previewed = score
  for (const listener of listeners) listener()
}

export function usePreviewed(): Score | undefined {
  return useSyncExternalStore(subscribe, () => previewed)
}

// How many notes and rests each voice of each measure has.
function shapeOf({ parts }: Score): string {
  return parts
    .flatMap(({ staves }) => staves.flatMap(({ measures }) => measures))
    .map(({ voices }) => voices.map(({ events }) => events.length).join())
    .join(' ')
}

// The score as a choice would leave it, where that is something put on the
// music that is there. What adds or takes away notes or measures is not shown,
// as the place that is selected would be another.
function scoreWith(choice: Choice, editor: Editor): Score | undefined {
  if (isQuestion(choice) || !choice.command.group) return undefined
  const { isDone, editor: tried } = tryOut(choice, editor)
  return isDone && shapeOf(tried.score) === shapeOf(editor.score)
    ? tried.score
    : undefined
}

// How long something is looked at before it is drawn, in milliseconds, so that
// going past others on the way to it draws none of them.
const LOOKED_AT = 120

// Draws the music with a choice for as long as it is the one looked at.
export function usePreviewOf(choice: Choice | undefined): void {
  const editor = useEditor((editor) => editor)
  useEffect(() => {
    const timer = setTimeout(
      () => preview(choice && scoreWith(choice, editor)),
      LOOKED_AT,
    )
    return () => clearTimeout(timer)
  }, [choice, editor])
  useEffect(() => () => preview(undefined), [])
}
