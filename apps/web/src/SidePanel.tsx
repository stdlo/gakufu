import { useDeferredValue, useMemo } from 'react'
import { DockChoice } from './DockChoice.tsx'
import type { Dock } from './dock.ts'
import { Hand } from './Hand.tsx'
import type { Looking } from './hands.ts'
import './hands.css'
import { Icon } from './icons.tsx'
import { InstrumentsShown } from './InstrumentsShown.tsx'
import { LOOK_UP } from './LookUp.tsx'
import { useNotesShown } from './notesShown.ts'
import { usePlaying } from './playback.ts'
import { Opener } from './Popover.tsx'
import { useShownOn, type ShownOn } from './shownOn.ts'
import { useLastHeard } from './sounding.ts'
import { useEditor } from './store.ts'
import { keepFocus } from './keepFocus.ts'

// The panel that shows how to play what is selected: the hand there and where
// it goes next, on each instrument it is shown on. While the score plays it
// follows the notes that are sounding.
export function SidePanel(props: { dock: Dock; onClose: () => void }) {
  const { dock } = props
  const score = useEditor((editor) => editor.score)
  const cursor = useEditor((editor) => editor.cursor)
  const passage = useEditor((editor) => editor.passage)
  const isPlaying = usePlaying()
  const notes = useNotesShown()
  const { groups, isSounding } = notes

  // The shapes of the hand are worked out and drawn a moment after everything
  // else, so that they hold back neither a key nor the notes shown.
  const heard = useLastHeard(isSounding ? groups : undefined)
  const round = isPlaying ? passage : undefined
  const now = useMemo((): Looking => {
    // A measure can be deleted while it sounds.
    if (heard && heard.measure < score.measures.length) {
      return { score, from: heard, to: heard, round }
    }
    const [from = cursor, ...others] = isSounding
      ? []
      : groups.map(({ time }) => time)
    return { score, from, to: others.at(-1) ?? from, round }
  }, [score, groups, isSounding, heard, cursor, round])
  const looking = useDeferredValue(now)

  // A piano's two staves selected together have a hand each, the left first.
  const hands = useShownOn().flatMap((on): (ShownOn & { id: string })[] => {
    const one = { ...on, id: on.instrument }
    const isPiano = on.isOwn && on.instrument === 'piano'
    if (!isPiano || isSounding) return [one]
    const staves = groups
      .filter(({ at }) => at.part === on.part)
      .map(({ at }) => at.staff)
    const both = [...new Set(staves)].toSorted((a, b) => b - a)
    return both.length > 1
      ? both.map((staff) => ({ ...on, staff, id: `piano ${staff}` }))
      : [one]
  })
  const octaves = hands.length > 1 ? 2 : dock.octaves
  return (
    <aside
      className="side hands"
      aria-label="Fingering"
      data-help="hands"
      data-side={dock.side}
      data-lies={dock.lies}
    >
      <div className="dock">
        <DockChoice dock={dock} />
        <button
          className="tool"
          aria-label="Hide"
          title="Hide"
          onPointerDown={keepFocus}
          onClick={props.onClose}
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="each-hand">
        {hands.map(({ id, ...on }) => (
          <Hand key={id} {...on} {...{ notes, looking, octaves }} />
        ))}
      </div>
      <div className="more">
        <InstrumentsShown />
        <Opener
          popover={LOOK_UP}
          label="Look up a chord"
          title="Look up a chord"
        >
          <Icon name="search" />
          <span>Chord</span>
        </Opener>
      </div>
    </aside>
  )
}
