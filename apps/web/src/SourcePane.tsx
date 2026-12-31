import type { EventRef, Score } from '@gakufu/core'
import { useEffect, useRef } from 'react'
import type { Side } from './desk.ts'
import { useInSight } from './inSight.ts'
import { enlargeWithFingers } from './larger.ts'
import { select } from './selection.ts'
import { turnToScore, type OpenSource } from './source.ts'
import { issuesOf } from './issues.ts'
import { update, useEditor } from './store.ts'

function firstEventOf(score: Score, measure: number): EventRef | undefined {
  const has = score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events[0]
  return has ? { part: 0, staff: 0, measure, voice: 0, event: 0 } : undefined
}

function percent(part: number, whole: number): string {
  return `${(part / whole) * 100}%`
}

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
    const ref = index === -1 ? undefined : firstEventOf(score, index)
    if (!ref) return
    update((editor) => select(editor, ref))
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
          <div
            className="source-page"
            key={source.urls[number]}
            style={{ aspectRatio: `${page.width} / ${page.height}` }}
          >
            <img
              src={source.urls[number]}
              alt={`Original page ${number + 1}`}
            />
            {page.measures.map((box) => (
              <div
                key={box.measure}
                className={
                  (box.measure === recognized ? 'current ' : '') +
                  (unsure.has(box.measure) ? 'unsure' : '')
                }
                title={unsure.get(box.measure)}
                style={{
                  left: percent(box.left, page.width),
                  top: percent(box.top, page.height),
                  width: percent(box.right - box.left, page.width),
                  height: percent(box.bottom - box.top, page.height),
                }}
                onClick={() => goTo(box.measure)}
              />
            ))}
          </div>
        ))}
      </div>
    </aside>
  )
}
