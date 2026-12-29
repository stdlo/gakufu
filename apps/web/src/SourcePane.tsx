import type { EventRef, Score } from '@gakufu/core'
import { useEffect, useRef } from 'react'
import { select } from './selection.ts'
import type { OpenSource } from './source.ts'
import { toCheck } from './toCheck.ts'
import { update, useEditor } from './store.ts'

function firstEventOf(score: Score, measure: number): EventRef | undefined {
  const has = score.parts[0]?.staves[0]?.measures[measure]?.voices[0]?.events[0]
  return has ? { part: 0, staff: 0, measure, voice: 0, event: 0 } : undefined
}

function percent(part: number, whole: number): string {
  return `${(part / whole) * 100}%`
}

// The pages the score was recognized from, beside the score. The measure
// being edited is outlined on its page, the measures the engine was
// unsure of are tinted and say so when pointed at, and a click on a measure
// goes to it in the score.
export function SourcePane(props: { source: OpenSource }) {
  const { source } = props
  const score = useEditor((editor) => editor.score)
  const measure = useEditor((editor) => editor.selection?.head.measure)
  const currentBox = useRef<HTMLDivElement>(null)
  const recognized =
    measure === undefined ? undefined : score.measures[measure]?.recognized
  const unsure = new Map(
    toCheck(score)
      .filter(({ kind }) => kind === 'page')
      .map(({ first, says }) => [score.measures[first]?.recognized, says]),
  )

  useEffect(() => {
    currentBox.current?.scrollIntoView({ block: 'center' })
  }, [recognized])

  function goTo(recognizedMeasure: number) {
    const index = score.measures.findIndex(
      (meta) => meta.recognized === recognizedMeasure,
    )
    const ref = index === -1 ? undefined : firstEventOf(score, index)
    if (ref) update((editor) => select(editor, ref))
  }

  return (
    <aside className="source" aria-label="Original pages">
      {source.layout.pages.map((page, number) => (
        <div
          className="source-page"
          key={source.urls[number]}
          style={{ aspectRatio: `${page.width} / ${page.height}` }}
        >
          <img src={source.urls[number]} alt={`Original page ${number + 1}`} />
          {page.measures.map((box) => (
            <div
              key={box.measure}
              ref={box.measure === recognized ? currentBox : undefined}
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
    </aside>
  )
}
