import type { ReactNode } from 'react'
import { BUILD_NAME, BUILD_SHORT_DAY } from './buildName.ts'
import { useIsUnseen } from './news.ts'
import { NewsMark } from './NewsMark.tsx'
import { Opener } from './Popover.tsx'
import { KANJI_BOX, KANJI_PATH } from './wordmark/kanji.ts'

// What names this copy of the app, as a record's round label does, in the
// form the look gives it. All of it is the button that opens what changed, and
// what may stand beside it is apart from it.
export function RoundLabel({ children }: { children?: ReactNode }) {
  const isUnseen = useIsUnseen()
  return (
    <aside className="sticker" aria-label="This copy of Gakufu">
      <Opener
        popover="changelog"
        label={`Pressing ${BUILD_NAME}${isUnseen ? ', new' : ''}`}
        title="What changed"
      >
        <svg viewBox={KANJI_BOX} aria-hidden="true">
          <path d={KANJI_PATH} />
        </svg>
        <span>Gakufu sheet music</span>
        <span>Piano, recorder, guitar</span>
        <u>
          <span>Pressing </span>
          <b>{__BUILD__}</b>
          {BUILD_SHORT_DAY && <time>{BUILD_SHORT_DAY}</time>}
        </u>
        <NewsMark />
      </Opener>
      {children}
    </aside>
  )
}
