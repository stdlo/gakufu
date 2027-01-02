import { useMemo, useState } from 'react'
import { ChordLookUp } from './chords/ChordLookUp.tsx'
import { InstrumentsShown } from './InstrumentsShown.tsx'
import { shownOf, useNotesShown } from './notesShown.ts'
import { Popover } from './Popover.tsx'
import { recorderOf, useGuitarOf, useShownOn } from './shownOn.ts'
import { useEditor } from './store.ts'
import { hear, putIn } from './trying.ts'

export const LOOK_UP = 'look-up'
// The button of the fingering window's menu, which has the way to it.
export const FINGERING_MENU = 'fingering-menu'

function LookedUp({ isOpen }: { isOpen: boolean }) {
  const score = useEditor((editor) => editor.score)
  const editing = useEditor((editor) => editor.mode.name !== 'view')
  const shownOn = useShownOn()
  const notes = useNotesShown()
  const partOf = (instrument: string) =>
    score.parts.find((part) => part.instrument === instrument)
  const guitar = useGuitarOf(partOf('guitar'))
  // While it is closed no shapes are worked out for what is selected.
  const shown = useMemo(
    () => (isOpen ? shownOf(score, notes, guitar) : undefined),
    [isOpen, score, notes, guitar],
  )
  return (
    <>
      <ChordLookUp
        shown={shown}
        guitar={guitar}
        recorder={recorderOf(partOf('recorder'))}
        instruments={shownOn.map(({ instrument }) => instrument)}
        onPlay={(played, instrument) =>
          hear(played, instrument, partOf(instrument))
        }
        onInsert={editing ? putIn : undefined}
      />
      <InstrumentsShown />
    </>
  )
}

// A chord by its name, and how it is played on the instruments the score's
// fingering is shown on.
export function LookUp() {
  const [isOpen, setOpen] = useState(false)
  return (
    <Popover
      id={LOOK_UP}
      title="Look up a chord"
      about="hands"
      standsUnder={FINGERING_MENU}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
    >
      <LookedUp isOpen={isOpen} />
    </Popover>
  )
}
