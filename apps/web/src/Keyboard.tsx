import { refuse } from './editor.ts'
import { FINGERS_OF } from './fingers.ts'
import { FootBar } from './FootBar.tsx'
import { keepFocus } from './keepFocus.ts'
import { keepingTyped } from './keepingTyped.ts'
import { commandById, whereOf } from './lookup.ts'
import { MoreSelectedOpener } from './more/SelectedSheet.tsx'
import { enterMarks, isStacking } from './modes.ts'
import { Pictures } from './PictureMenu.tsx'
import { PlayTool } from './PlayTool.tsx'
import { update, useEditor } from './store.ts'
import { FingerKeys, LengthKeys } from './tabKeys.tsx'
import { TABS, type Tab } from './tabs.ts'
import { Tool, type Run } from './Tool.tsx'
import { WordTools } from './WordTools.tsx'

// What writes with the tab that is on, where that is neither the piano, which
// stands over the keyboard, nor the phone's own keys.
function TabKeys(props: { run: Run; tab: Tab; hasPiano: boolean }) {
  const { run, tab } = props
  if (tab === 'marks') {
    return (
      <div className="tab-marks">
        <Pictures menu="marks" run={run} />
      </div>
    )
  }
  if (tab === 'chords' || (tab === 'notes' && props.hasPiano)) return null
  const keys = {
    notes: <LengthKeys run={run} />,
    lyrics: <WordTools run={run} />,
    fingers: <FingerKeys run={run} />,
  }
  return (
    <div className="tab-keys" role="toolbar" aria-label="Keys">
      {keys[tab]}
    </div>
  )
}

// The tabs. One that the staff's instrument has nothing for is dimmed, and a
// press says why.
function Tabs(props: { run: Run; tab: Tab }) {
  const { run, tab: on } = props
  const isRecorder = useEditor(
    (editor) => whereOf(editor).instrument === 'recorder',
  )
  function open(tab: Tab) {
    if (tab === on) return
    if (isRecorder && tab === 'fingers') {
      update((editor) => refuse(editor, FINGERS_OF.recorder))
    } else if (tab === 'marks') keepingTyped(enterMarks)
    else run(commandById(tab))
  }
  return (
    <div className="tabs" role="group" aria-label="What to write">
      {TABS.map(({ tab, word }) => (
        <button
          key={tab}
          className="tool"
          aria-pressed={tab === on}
          aria-disabled={(isRecorder && tab === 'fingers') || undefined}
          onPointerDown={keepFocus}
          onClick={() => open(tab)}
        >
          <span>{word}</span>
        </button>
      ))}
    </div>
  )
}

// What goes from note to note, or for notes writes on.
function Ways(props: { run: Run; tab: Tab }) {
  const { run, tab } = props
  const stacking = useEditor(isStacking)
  if (tab === 'notes') {
    return (
      <>
        <Tool id="next" run={run} icon="right" text="Next" />
        <Tool
          id="stacking"
          run={run}
          icon="chord"
          text="Chord"
          pressed={stacking}
        />
        <Tool id="delete" run={run} icon="erase" text="Erase" />
        <MoreSelectedOpener />
      </>
    )
  }
  const isWords = tab === 'lyrics'
  return (
    <>
      <Tool
        id={isWords ? 'textBack' : 'previous'}
        run={run}
        icon="left"
        text="Back"
      />
      <Tool
        id={isWords ? 'wordsOn' : 'next'}
        run={run}
        icon="right"
        text="Next"
      />
      {isWords && (
        <Tool id="verseText" run={run} icon="paste" text="Paste a verse" />
      )}
    </>
  )
}

// What a finger writes the score with, at the foot of the screen: the keys of the
// tab that is on, the five tabs, which stay where they are whichever that is, and
// the bar, with Done at its end. What the note at hand can be given besides is in
// •••.
export function Keyboard(props: {
  run: Run
  tab: Tab
  // Whether the piano is shown, over it or floating.
  hasPiano: boolean
}) {
  const { tab, run } = props
  return (
    <div className="writing">
      <TabKeys run={run} tab={tab} hasPiano={props.hasPiano} />
      <Tabs run={run} tab={tab} />
      <FootBar label="Writing">
        <PlayTool run={run} hasWord fromHere />
        <Ways run={run} tab={tab} />
        <Tool id="view" run={run} icon="check" text="Done" isMain />
      </FootBar>
    </div>
  )
}
