import { keepFocus } from './keepFocus.ts'
import { Opener, Popover } from './Popover.tsx'
import { DISTANCES } from './scoreCommands.ts'
import { Tool, type Run } from './Tool.tsx'

export function TransposeOpener() {
  return (
    <Opener
      popover="transpose"
      className="tool"
      title="Transpose"
      onPointerDown={keepFocus}
    >
      Transpose
    </Opener>
  )
}

// Transposing by the usual distances, which stays open to go on from one to
// the next and to select something else to move. So it stands where a panel of
// the editing bar does, and not over that bar as Options does.
export function TransposePanel(props: { run: Run }) {
  const { run } = props
  return (
    <Popover id="transpose" title="Transpose" staysOpen standsUnder="menu-more">
      <p>What is selected, or the whole score.</p>
      {[...DISTANCES.keys()].map((semitones) => (
        <div key={semitones} className="segmented">
          <Tool
            id={`transpose-${semitones}`}
            run={run}
            text={`Down ${DISTANCES.get(semitones)}`}
          />
          <Tool
            id={`transpose+${semitones}`}
            run={run}
            text={`Up ${DISTANCES.get(semitones)}`}
          />
        </div>
      ))}
    </Popover>
  )
}
