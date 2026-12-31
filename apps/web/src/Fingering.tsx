import { useDeferredValue, useMemo, useState, type RefObject } from 'react'
import type { Desk, Side } from './desk.ts'
import { Hand } from './Hand.tsx'
import type { Looking } from './hands.ts'
import './hands.css'
import { useOtherInstruments } from './InstrumentsShown.tsx'
import { FINGERING_MENU, LOOK_UP } from './LookUp.tsx'
import { useNotesShown } from './notesShown.ts'
import { usePlaying } from './playback.ts'
import { chooseSetting, useSettings } from './settings.ts'
import { useShownOn, type ShownOn } from './shownOn.ts'
import { useLastHeard } from './sounding.ts'
import { useEditor } from './store.ts'
import { Window } from './Window.tsx'
import type { WindowSetting } from './WindowMenu.tsx'
import type { Covered } from './windowBox.ts'

// The window that shows how to play what is selected: the hand there and where
// it goes next, on each instrument it is shown on. While the score plays it
// follows the notes that are sounding.
export function Fingering(props: {
  room: RefObject<HTMLElement | null>
  isMovable: boolean
  desk: Desk
  deskWith: (side: Side) => Desk
  onCovers: (covered: Covered) => void
  onClose: () => void
}) {
  const score = useEditor((editor) => editor.score)
  const cursor = useEditor((editor) => editor.cursor)
  const passage = useEditor((editor) => editor.passage)
  const isEditing = useEditor((editor) => editor.mode.name !== 'view')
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
  // The hands that have their other ways shown.
  const [withWays, setWithWays] = useState<string[]>([])
  const toggleWays = (id: string) =>
    setWithWays((shown) =>
      shown.includes(id) ? shown.filter((one) => one !== id) : [...shown, id],
    )
  const hasNames = hands.some(({ instrument }) => instrument !== 'recorder')
  const showsNames = useSettings().panelNames === 'shown'
  const names: WindowSetting = {
    label: 'Names of the notes',
    icon: 'letter',
    isOn: showsNames,
    run: () => chooseSetting('panelNames', showsNames ? 'hidden' : 'shown'),
  }
  const lookUp: WindowSetting = {
    label: 'Look up a chord',
    icon: 'search',
    run: () => document.getElementById(LOOK_UP)?.showPopover(),
  }
  const others = useOtherInstruments()
  const isPassage = !isSounding && groups.length > 1
  return (
    <Window
      name="fingering"
      title="Fingering"
      menu={FINGERING_MENU}
      about="hands"
      room={props.room}
      isMovable={props.isMovable}
      desk={props.desk}
      deskWith={props.deskWith}
      onCovers={props.onCovers}
      onClose={props.onClose}
      drawn={hands.map(({ instrument }) => instrument)}
      shows={[
        ...hands.map(({ id }) => id),
        withWays,
        isPassage,
        isEditing,
      ].join()}
      settings={[...others, ...(hasNames ? [names] : []), lookUp]}
    >
      <div className="each-hand">
        {hands.map(({ id, ...on }) => (
          <Hand
            key={id}
            {...on}
            {...{ notes, looking }}
            showsWays={withWays.includes(id)}
            onWays={() => toggleWays(id)}
          />
        ))}
      </div>
    </Window>
  )
}
