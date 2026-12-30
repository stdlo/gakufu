import { useRef } from 'react'
import { PlayInOpener, TransposeOpener } from './Bars.tsx'
import { commandsAt, MenuOpener } from './CommandMenu.tsx'
import type { Place } from './command.ts'
import { useLeaving } from './leaving.ts'
import { commandById, isOffered, whereOf } from './lookup.ts'
import { getEditor } from './store.ts'
import { buttonWord, Tool, type Run } from './Tool.tsx'

// What the sheet has, each a command by its name, or a menu by its place and
// what its button says.
type Item = string | { place: Place; says: string }

const PUT_ON: Item[] = [
  'fingers',
  'lyrics',
  'chords',
  'notes',
  { place: 'marks', says: 'Marks' },
  { place: 'octaves', says: 'Octave lines' },
  'tie',
  'slur',
  'crescendo',
  'diminuendo',
  'pedal',
  'triplet',
  'length-32nd',
  'length-64th',
  'addAbove',
  'pickDown',
  'previousVerse',
  'nextVerse',
]

const AROUND: Item[] = [
  'select',
  'copy',
  'cut',
  'paste',
  'octaveUp',
  'octaveDown',
  'voice1',
  'voice2',
  { place: 'rests', says: 'Rests' },
  'measures',
  'addMeasure',
  { place: 'measure', says: 'Measure' },
  'redo',
]

// What the kit has no room for, in a sheet over it: what can be put on what
// is selected, what can be done around it, and the search of every command
// for the rest. It has only what the mode offers, and closes at a choice.
export function PlusSheet(props: { run: Run; onClose: () => void }) {
  const { onClose } = props
  const box = useRef<HTMLDivElement>(null)
  useLeaving(box, true, onClose, onClose)
  const where = whereOf(getEditor())
  const run: Run = (command, answer) => {
    onClose()
    props.run(command, answer)
  }
  const isHere = (item: Item) =>
    typeof item === 'string'
      ? item !== where.mode && isOffered(commandById(item), where)
      : commandsAt(item.place).some((command) => isOffered(command, where))
  const buttons = (items: Item[]) =>
    items.filter(isHere).map((item) =>
      typeof item === 'string' ? (
        <Tool
          key={item}
          id={item}
          run={run}
          text={buttonWord(commandById(item))}
        />
      ) : (
        <MenuOpener key={item.place} place={item.place}>
          {item.says}
        </MenuOpener>
      ),
    )
  return (
    <div className="plus-sheet" role="dialog" aria-label="More" ref={box}>
      <section>
        <h2>Put on it</h2>
        <div>{buttons(PUT_ON)}</div>
      </section>
      <section>
        <h2>Around it</h2>
        <div>
          {buttons(AROUND)}
          <TransposeOpener />
          <PlayInOpener />
        </div>
      </section>
      <Tool id="palette" run={run} icon="search" text="Everything else" />
    </div>
  )
}
