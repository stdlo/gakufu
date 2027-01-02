import { Transpose } from '../chords/Transpose.tsx'
import { choicesFor, kindSelected, type HeldKind } from '../circle/circles.ts'
import { closingFirst, CommandGroup, commandsAt } from '../CommandMenu.tsx'
import type { Editor } from '../editor.ts'
import { Icon } from '../icons.tsx'
import { keepFocus } from '../keepFocus.ts'
import { KIND_WORD } from '../kinds.ts'
import { commandById, isOffered, whereOf } from '../lookup.ts'
import { MENUS } from '../menus.ts'
import { DotTool, LengthTools } from '../noteTools.tsx'
import { Pictures } from '../PictureMenu.tsx'
import { Opener } from '../Popover.tsx'
import { useEditor } from '../store.ts'
import { tabOf, TABS } from '../tabs.ts'
import { CommandRow, Tool, type Run } from '../Tool.tsx'
import { Onward, Tiles } from './rows.tsx'
import { MORE, Sheet } from './Sheet.tsx'

// The sheet about what is selected: a note, several, or a measure.
export const MORE_SELECTED = 'more-selected'

// The pages it goes on to. The marks have the name of their tab, as everywhere.
const MARKS = MENUS.marks.title
const MEASURE = 'This measure'
const REST = MENUS.more.title

// What it has in rows of its own. What else a note can be given, which is wanted
// less often, has a page.
const IN_SIGHT = ['octaveUp', 'octaveDown', 'addAbove', 'cut', 'repeat']
const ON_TILES = ['copy', 'paste']
const STEPPED = ['transpose']

const ABOUT: Partial<Record<HeldKind, string>> = {
  rest: 'This rest',
  several: 'These notes',
  measure: MEASURE,
}

function aboutOf(editor: Editor): string {
  const kind = kindSelected(editor)?.kind
  return (kind && ABOUT[kind]) ?? 'This note'
}

// The button for it beside what most is done with what is selected. It is named in
// full, since the one about the piece is on the same screen.
export function MoreSelectedOpener() {
  const about = useEditor(aboutOf)
  return (
    <Opener
      popover={MORE_SELECTED}
      className="tool"
      label={`More for ${about.toLowerCase()}`}
      onPointerDown={keepFocus}
    >
      <Icon name="more" />
      <span>More</span>
    </Opener>
  )
}

// What is wanted less often: the pictures of it, and under them the rest by its
// plain name, where the mode has it. What is beside the button of the sheet is left
// out, which a tab has other things in place of.
function TheRest({ run }: { run: Run }) {
  const editor = useEditor((editor) => editor)
  const where = whereOf(editor)
  const chosen = kindSelected(editor)
  const isInTab = tabOf(editor.mode) !== undefined
  const beside = new Set(
    !isInTab && chosen
      ? choicesFor(editor, chosen).map(({ command }) => command)
      : [],
  )
  const offered = commandsAt('more').filter(
    (command) =>
      !command.group &&
      !beside.has(command) &&
      ![...IN_SIGHT, ...ON_TILES, ...STEPPED].includes(command.id ?? '') &&
      isOffered(command, where),
  )
  return (
    <Pictures
      menu="more"
      run={run}
      over={
        <div className="joined lengths" role="group" aria-label="Length">
          <LengthTools run={run} />
          <DotTool run={run} />
        </div>
      }
    >
      {[...Map.groupBy(offered, ({ kind }) => kind)].map(([kind, commands]) => (
        <CommandGroup
          key={kind}
          legend={KIND_WORD[kind]}
          commands={commands}
          onRun={run}
        />
      ))}
    </Pictures>
  )
}

// What is done to what is selected, for which the circle and the row of tools
// have no room. What can be written at a note is a row each, and goes to its tab.
// A choice closes it, but for what is gone on with a step at a time.
export function SelectedSheet({ run }: { run: Run }) {
  const about = useEditor(aboutOf)
  const isMeasure = about === MEASURE
  const choosing = closingFirst(MORE_SELECTED, run)
  const row = (id: string) => (
    <CommandRow key={id} command={commandById(id)} run={choosing} />
  )
  const tiles = (
    <Tiles>
      <Tool id="copy" run={choosing} icon="copy" text="Copy" />
      <Tool id="paste" run={choosing} icon="paste" text="Paste" />
      {!isMeasure && <Tool id="tie" run={choosing} icon="tie" text="Tie" />}
      <Tool id="slur" run={choosing} icon="slur" text="Slur" />
    </Tiles>
  )
  const rows = (
    <div className="settings">
      {!isMeasure && (
        <>
          {TABS.flatMap(({ tab }) =>
            tab === 'marks' ? (
              []
            ) : (
              <CommandRow
                key={tab}
                command={commandById(tab)}
                run={choosing}
                isOnward
              />
            ),
          )}
          <Onward page={MARKS} detail="short, loud, held…" />
        </>
      )}
      <Transpose
        named="Half a step"
        onChange={(semitones) =>
          run(commandById('transpose'), String(semitones))
        }
      />
      {IN_SIGHT.map(row)}
      <Onward page={REST} />
      {!isMeasure && <Onward page={MEASURE} />}
      <Opener popover={MORE} className="setting apart">
        <span>The whole piece</span>
        <Icon name="opensOn" />
      </Opener>
    </div>
  )
  return (
    <Sheet
      id={MORE_SELECTED}
      title={about}
      pages={[
        { name: MARKS, holds: <Pictures menu="marks" run={run} /> },
        { name: REST, holds: <TheRest run={choosing} /> },
        ...(isMeasure
          ? []
          : [
              {
                name: MEASURE,
                holds: <Pictures menu="measure" run={run} />,
              },
            ]),
      ]}
    >
      <Pictures menu={isMeasure ? 'measure' : undefined} run={run} over={tiles}>
        {rows}
      </Pictures>
    </Sheet>
  )
}
