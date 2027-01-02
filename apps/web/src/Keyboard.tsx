import { fingersOf, PLUCKING_FINGERS } from '@gakufu/core'
import { useState } from 'react'
import { refuse } from './editor.ts'
import { FINGERS_OF } from './fingers.ts'
import { FootBar, FootButton } from './FootBar.tsx'
import { keepFocus } from './keepFocus.ts'
import { keepingTyped } from './keepingTyped.ts'
import { commandById, whereOf } from './lookup.ts'
import { enterMarks, isStacking } from './modes.ts'
import { DotTool, LengthTools } from './noteTools.tsx'
import { Pictures } from './PictureMenu.tsx'
import { REST } from './pictures.ts'
import { PlayTool } from './PlayTool.tsx'
import { PlusSheet } from './PlusSheet.tsx'
import { update, useEditor } from './store.ts'
import { TABS, type Tab } from './tabs.ts'
import { Tool, type Run } from './Tool.tsx'
import { WordTools } from './WordTools.tsx'

// What the next note gets, over a guitar's neck or the piano in a window, where
// those have none of it.
function LengthKeys({ run }: { run: Run }) {
  return (
    <>
      <LengthTools run={run} />
      <DotTool run={run} />
      <Tool id="rest" run={run} glyph={REST} glyphKind="centred" />
    </>
  )
}

// The fingers of the staff's instrument: a hand's five on a piano, and on a
// guitar the fretting hand's and then the plucking hand's. None takes off the one
// that a note has.
function FingerKeys({ run }: { run: Run }) {
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const isOtherSide = useEditor(
    ({ mode }) => mode.name === 'fingers' && mode.otherSide,
  )
  const isGuitar = instrument === 'guitar'
  return (
    <>
      {fingersOf(instrument).map((finger) => (
        <Tool
          key={finger}
          id={`${isGuitar ? 'fret' : 'finger'}-${finger}`}
          run={run}
          symbol={String(finger)}
        />
      ))}
      {isGuitar ? (
        PLUCKING_FINGERS.map((pluck) => (
          <Tool key={pluck} id={`pluck-${pluck}`} run={run} symbol={pluck} />
        ))
      ) : (
        <Tool
          id="otherSide"
          run={run}
          text="Other side"
          pressed={isOtherSide}
        />
      )}
      <Tool id="noFinger" run={run} text="None" />
    </>
  )
}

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
function Ways(props: { run: Run; tab: Tab; onMore: () => void }) {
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
        <FootButton icon="more" word="More" onPress={props.onMore} />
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
// the bar, with Done at its end. The note that is written next has a few things
// more, which “More” has.
export function Keyboard(props: {
  run: Run
  tab: Tab
  // Whether the piano is shown, over it or floating.
  hasPiano: boolean
}) {
  const { tab, run } = props
  const [hasMore, setHasMore] = useState(false)
  return (
    <div className="writing">
      {hasMore && <PlusSheet run={run} onClose={() => setHasMore(false)} />}
      <TabKeys run={run} tab={tab} hasPiano={props.hasPiano} />
      <Tabs run={run} tab={tab} />
      <FootBar label="Writing">
        <PlayTool run={run} hasWord fromHere />
        <Ways run={run} tab={tab} onMore={() => setHasMore(true)} />
        <Tool id="view" run={run} icon="check" text="Done" isMain />
      </FootBar>
    </div>
  )
}
