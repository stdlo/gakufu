import type { Score } from '@gakufu/core'
import type { ScoreView } from '@gakufu/render'
import type { RefObject } from 'react'
import { goToWrite } from './chordNotes.ts'
import { menuId, MENUS } from './menus.ts'
import { place } from './overlay.ts'
import { Opener } from './Popover.tsx'
import { select } from './selection.ts'
import { update } from './store.ts'

const MENU = 'start'

function stavesOf({ parts }: Score): { part: number; staff: number }[] {
  return parts.flatMap(({ staves }, part) =>
    staves.map((_, staff) => ({ part, staff })),
  )
}

// Puts each opener over the clef, the key, and the time of its staff, where the
// view has them drawn.
export function placeStarts(
  view: ScoreView,
  openers: HTMLElement | null,
  score: Score,
): void {
  if (!openers) return
  for (const [index, at] of stavesOf(score).entries()) {
    const opener = openers.children[index]
    if (!(opener instanceof HTMLElement)) continue
    const first = { ...at, measure: 0 }
    const measure = view.measureBox(first, true)
    const notes = measure && view.markLeft(first)
    opener.hidden = notes === undefined
    if (!measure || notes === undefined) continue
    const { left, top, height } = measure
    place(opener, { left, top, height, width: notes - left })
  }
}

// What the first line starts with, its clef, its key, and its time, is changed by a
// press on it, which goes to the first measure of its staff and opens what can
// stand there. `placeStarts` puts them where they stand.
export function StartOpeners(props: {
  score: Score
  openers: RefObject<HTMLDivElement | null>
}) {
  return (
    <div ref={props.openers} className="starts">
      {stavesOf(props.score).map(({ part, staff }) => (
        <div
          key={`${part} ${staff}`}
          // No press on the music under it.
          onPointerDown={(event) => event.stopPropagation()}
          onClickCapture={() =>
            update((editor) => {
              const first = { part, staff, measure: 0 }
              const { voice } = editor.cursor
              return editor.mode.name === 'notes'
                ? goToWrite(editor, { ...first, voice, tick: 0 })
                : select(editor, { ...first, voice: 0, event: 0 })
            })
          }
          onClick={(event) => event.stopPropagation()}
        >
          <Opener popover={menuId(MENU)} label={MENUS[MENU].title}>
            {undefined}
          </Opener>
        </div>
      ))}
    </div>
  )
}
