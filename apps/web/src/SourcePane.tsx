import { useEffect, useRef } from 'react'
import type { Side } from './desk.ts'
import { useInSight } from './inSight.ts'
import { enlargeWithFingers } from './larger.ts'
import { select } from './selection.ts'
import { SourcePage } from './SourcePage.tsx'
import { turnToScore, type OpenSource } from './source.ts'
import { issuesOf } from './issues.ts'
import { update, useEditor } from './store.ts'

function showCurrent(pane: HTMLElement): void {
  pane.querySelector('.current')?.scrollIntoView({ block: 'center' })
}

// The pages the score was recognized from, beside the score or, on a small
// screen, in its place. The measure being edited is outlined on its page and
// kept in sight, the measures the engine was unsure of are tinted and say so
// when pointed at, and a click on a measure goes to it in the score.
export function SourcePane(props: {
  source: OpenSource
  // The edge of the screen it is at.
  at: Side | 'top' | undefined
}) {
  const { source } = props
  const score = useEditor((editor) => editor.score)
  const measure = useEditor((editor) => editor.selection?.head.measure)
  const pane = useRef<HTMLElement>(null)
  const recognized =
    measure === undefined ? undefined : score.measures[measure]?.recognized
  const unsure = new Map(
    issuesOf(score)
      .filter(({ kind }) => kind === 'page')
      .map(({ first, says }) => [score.measures[first]?.recognized, says]),
  )

  useInSight(pane, showCurrent, recognized)
  useEffect(
    () => (pane.current ? enlargeWithFingers(pane.current) : undefined),
    [],
  )

  function goTo(recognizedMeasure: number) {
    const index = score.measures.findIndex(
      (meta) => meta.recognized === recognizedMeasure,
    )
    if (index === -1) return
    const first = { part: 0, staff: 0, measure: index, voice: 0, event: 0 }
    update((editor) => select(editor, first))
    turnToScore()
  }

  return (
    <aside
      className={source.isInFront ? 'source in-front' : 'source'}
      aria-label="Original pages"
      data-at={props.at}
      ref={pane}
    >
      <div>
        {source.layout.pages.map((page, number) => (
          <SourcePage
            key={source.urls[number]}
            page={page}
            url={source.urls[number]}
            number={number + 1}
            shows={({ measure }) => ({
              className:
                (measure === recognized ? 'current ' : '') +
                (unsure.has(measure) ? 'unsure' : ''),
              title: unsure.get(measure),
            })}
            onPress={goTo}
          />
        ))}
      </div>
    </aside>
  )
}
