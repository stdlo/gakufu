import { fingersOf, PLUCKING_FINGERS, STEPS } from '@gakufu/core'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { pickNeeds } from './chordNotes.ts'
import { invertNeeds } from './chordShapes.ts'
import { NOTE_CHANGING } from './command.ts'
import { NOTHING_COPIED, NOTHING_SELECTED } from './clipboard.ts'
import { MenuOpener } from './CommandMenu.tsx'
import { whereOf } from './lookup.ts'
import { holdsSelecting, pickedNote } from './editor.ts'
import { isStacking } from './modes.ts'
import { useEditor } from './store.ts'
import { REPEAT_SIGNS, REST } from './noteTools.tsx'
import { Tool, type Run } from './Tool.tsx'

const HELD_KEYS = ['Shift', 'Control', 'Alt', 'Meta']

// Whether a mouse was pressed on the music and no key since, all while editing,
// which says that the mouse alone is in use. A key that is held while the mouse
// is pressed is part of that press.
export function useAtMouse(isEditing: boolean): boolean {
  const [isAtMouse, setAtMouse] = useState(false)
  useEffect(() => {
    if (!isEditing) return
    // The press is over by then, so that nothing moves under it.
    const onPointerUp = ({ pointerType, target }: PointerEvent) => {
      const isOnMusic = target instanceof Element && target.closest('.music')
      if (pointerType === 'mouse' && isOnMusic) setAtMouse(true)
    }
    const onKeyDown = ({ key }: KeyboardEvent) => {
      if (!HELD_KEYS.includes(key)) setAtMouse(false)
    }
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => {
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('keydown', onKeyDown, { capture: true })
      setAtMouse(false)
    }
  }, [isEditing])
  return isAtMouse
}

// The bar over the foot of the page, which does to the selection what a
// keyboard's keys do, for a mouse: it goes from note to note, moves the
// selected notes, deletes, copies, and pastes them, where the mode does, holds
// selecting on, picks one note of a chord, turns a chord, opens what can be
// done to their rests, and holds a mode's own keys: the letters, a rest, and
// Stack in Notes, the fingers in Fingers, and in Measures a chord held longer
// or shorter, the repeat signs, and the endings. In Lyrics it has the hyphen
// that carries a word on, the verses, a verse's words moved a note, and the
// verses as text. What is selected is brought from under it as it comes. On a
// narrow page it has two lines, so it says how high it is to what must keep
// clear of it.
export function UnderBar(props: { run: Run }) {
  const { run } = props
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = bar.current
    const place = element?.parentElement
    if (!element || !place) return
    const say = () =>
      place.style.setProperty('--under-bar', `${element.offsetHeight}px`)
    say()
    const observer = new ResizeObserver(say)
    observer.observe(element)
    return () => {
      observer.disconnect()
      place.style.removeProperty('--under-bar')
    }
  }, [])
  useEffect(() => {
    document
      .querySelector('.overlay .selected')
      ?.scrollIntoView({ block: 'nearest' })
  }, [])
  const mode = useEditor((editor) => editor.mode.name)
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const stacking = useEditor(isStacking)
  const selecting = useEditor(holdsSelecting)
  const isOneNote = useEditor((editor) => pickedNote(editor) !== undefined)
  const noChord = useEditor(pickNeeds)
  const oneNote = (
    <Tool
      id="pickDown"
      run={run}
      text="One note"
      pressed={isOneNote}
      idle={noChord}
    />
  )
  const nothingToInvert = useEditor(invertNeeds)
  const inverting = instrument === 'piano' && (
    <>
      <Tool
        id="invertUp"
        run={run}
        icon="up"
        text="Invert"
        label="Next inversion"
        idle={nothingToInvert}
      />
      <Tool
        id="invertDown"
        run={run}
        icon="down"
        text="Invert"
        label="Previous inversion"
        idle={nothingToInvert}
      />
    </>
  )
  const otherSide = useEditor(
    (editor) => editor.mode.name === 'fingers' && editor.mode.otherSide,
  )
  const fingering = mode === 'fingers' && instrument !== 'recorder'
  // In Measures the arrows go from measure to measure, as its keys do.
  // In Lyrics they go from one note that takes a word to the next, and
  // keep what the box has.
  const arrows = {
    measures: ['previousMeasure', 'nextMeasure'],
    lyrics: ['textBack', 'wordsOn'],
  }
  const [back = 'previous', on = 'next'] =
    mode === 'measures' || mode === 'lyrics' ? arrows[mode] : []
  const named = mode === 'lyrics' ? ['Previous note', 'Next note'] : []
  const isSelected = useEditor((editor) => editor.selection !== undefined)
  const isCopied = useEditor((editor) => editor.clipboard.length > 0)
  const noSelection = isSelected ? undefined : NOTHING_SELECTED
  const copying = (
    <>
      <Tool id="copy" run={run} text="Copy" idle={noSelection} />
      <Tool id="cut" run={run} text="Cut" idle={noSelection} />
      <Tool
        id="paste"
        run={run}
        text="Paste"
        idle={isCopied ? undefined : NOTHING_COPIED}
      />
    </>
  )
  return (
    <div className="bar under" role="toolbar" aria-label="Notes" ref={bar}>
      {mode === 'notes' && (
        <div className="keys">
          {STEPS.map((step) => (
            <Tool key={step} id={`note-${step}`} run={run} symbol={step} />
          ))}
        </div>
      )}
      {mode === 'notes' && (
        <div className="keys">
          {oneNote}
          {copying}
        </div>
      )}
      {fingering && (
        <div className="keys">
          {fingersOf(instrument).map((finger) => (
            <Tool
              key={finger}
              id={`${instrument === 'piano' ? 'finger' : 'fret'}-${finger}`}
              run={run}
              symbol={String(finger)}
            />
          ))}
          <Tool id="noFinger" run={run} symbol="–" />
          {instrument === 'piano' && (
            <Tool id="otherSide" run={run} symbol="~" pressed={otherSide} />
          )}
        </div>
      )}
      {mode === 'measures' && (
        <div className="keys">
          <Tool id="holdLonger" run={run} text="Longer" />
          <Tool id="holdShorter" run={run} text="Shorter" />
          <Tool id="repeats" run={run} glyph={REPEAT_SIGNS} />
          <Tool id="firstEnding" run={run} symbol="1." />
          <Tool id="secondEnding" run={run} symbol="2." />
        </div>
      )}
      {(mode === 'normal' || mode === 'measures') && (
        <div className="keys">
          {/* From Normal it changes the mode, so there it says so. */}
          <Tool
            id="selectAll"
            run={run}
            text={mode === 'measures' ? 'All' : 'Measures: all'}
          />
          {mode === 'normal' && oneNote}
          <Tool id="select" run={run} text="Select" pressed={selecting} />
          {copying}
          {mode === 'normal' && (
            <Tool id="addAbove" run={run} text="Add note" />
          )}
          <MenuOpener place="rests">Rests</MenuOpener>
        </div>
      )}
      {mode === 'lyrics' && (
        <div className="keys">
          <Tool id="previousVerse" run={run} icon="up" label="Previous verse" />
          <Tool id="nextVerse" run={run} icon="down" label="Next verse" />
          <Tool id="wordsEarlier" run={run} text="Earlier" />
          <Tool id="wordsLater" run={run} text="Later" />
          <Tool id="verseText" run={run} text="As text" />
        </div>
      )}
      <div className="keys">
        {mode === 'lyrics' && <Tool id="carryOn" run={run} symbol="-" />}
        {fingering &&
          instrument === 'guitar' &&
          PLUCKING_FINGERS.map((pluck) => (
            <Tool key={pluck} id={`pluck-${pluck}`} run={run} symbol={pluck} />
          ))}
        <Tool id={back} run={run} icon="left" label={named[0]} />
        <Tool id={on} run={run} icon="right" label={named[1]} />
        {fingering && <Tool id="removeFingers" run={run} icon="erase" />}
        {mode === 'notes' && (
          <>
            <Tool id="rest" run={run} glyph={REST} glyphKind="centred" />
            <Tool id="stacking" run={run} text="Stack" pressed={stacking} />
          </>
        )}
        {NOTE_CHANGING.includes(mode) && (
          <>
            <Tool id="up" run={run} icon="up" />
            <Tool id="down" run={run} icon="down" />
            <Tool id="octaveUp" run={run} icon="up" symbol="8" />
            <Tool id="octaveDown" run={run} icon="down" symbol="8" />
            <Tool id="delete" run={run} icon="erase" />
          </>
        )}
        {(mode === 'normal' || mode === 'notes') && inverting}
      </div>
    </div>
  )
}
