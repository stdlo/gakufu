import { measureNumbers, passUnsure, type ImportReport } from '@gakufu/core'
import { useEffect, useState } from 'react'
import { useUnsaved } from './autosave.ts'
import { CommandMenu } from './CommandMenu.tsx'
import { Help } from './Help.tsx'
import { EditBar, MorePanel, TopBar, TransposePanel } from './Bars.tsx'
import type { Named } from './db.ts'
import { saveCopy, saveMidi, saveMusicXml } from './download.ts'
import { Options } from './Options.tsx'
import { useSettings } from './settings.ts'
import { SidePanel } from './SidePanel.tsx'
import type { Command, Shell } from './command.ts'
import {
  commandById,
  commandFor,
  isOffered,
  keyOf,
  keysOf,
  refuseUnoffered,
  whereOf,
} from './lookup.ts'
import { commit, holdsSelecting, refuse } from './editor.ts'
import { goToMeasure, select } from './selection.ts'
import { EntryPiano } from './EntryPiano.tsx'
import { ImportedChanges } from './ImportedChanges.tsx'
import { jumpNotice } from './jumps.ts'
import { keepOffKeyboard } from './keyboardRoom.ts'
import { keyInWords } from './keyNames.ts'
import { isShortcutElsewhere, unboundNotice, unboundOffer } from './keys.ts'
import { isCovered, staysOver } from './leaving.ts'
import { LinkedBar } from './LinkedBar.tsx'
import { Palette, type Listed } from './Palette.tsx'
import {
  fetchSound,
  isPlaying,
  stopPlayback,
  togglePlayback,
} from './playback.ts'
import { PlayIn } from './PlayIn.tsx'
import { dropPlayIn, stopPlayIn } from './playIn.ts'
import { isBusy, isTaking } from './playInState.ts'
import { takePrintRequest, usePrint } from './print.ts'
import { SharedNote } from './SharedNote.tsx'
import { prepareToShare, shareLink, type SharedAs } from './sharing.ts'
import { ScoreSurface } from './ScoreSurface.tsx'
import {
  detachSource,
  markChecked,
  problemMeasures,
  toggleSourceShown,
  useSource,
} from './source.ts'
import { SourcePane } from './SourcePane.tsx'
import { StatusLine } from './StatusLine.tsx'
import { ThisScore } from './ThisScore.tsx'
import { askBox } from './textBox.ts'
import { UnderBar } from './UnderBar.tsx'
import { VerseText } from './VerseText.tsx'
import { dropVerseText, keepVerseText, openText } from './verseText.ts'
import { TypedLine } from './TypedLine.tsx'
import { getEditor, update, useEditor } from './store.ts'
import { pressedBy } from './pointer.ts'

// The score and what was last said of its jumps, so the same is said once and
// not at every playing.
let saidOfJumps: string | undefined

// Says, where playing has started, that the score's jumps cannot be followed
// and it is played straight through.
function sayJumpNotice(): void {
  const { score } = getEditor()
  const notice = jumpNotice(score)
  if (!notice || saidOfJumps === `${score.id} ${notice}`) return
  saidOfJumps = `${score.id} ${notice}`
  update((editor) => refuse(editor, notice))
}

// Selects the first note of the next measure that wants a look, going
// round from the end to the start. While selecting is held on, the selection
// goes on to that measure.
function goToProblem(direction: 1 | -1): void {
  const editor = getEditor()
  const problems = problemMeasures(editor.score)
  const from = editor.selection?.head.measure ?? -1
  const measure =
    direction === 1
      ? (problems.find((problem) => problem > from) ?? problems[0])
      : (problems.findLast((problem) => problem < from) ?? problems.at(-1))
  if (measure === undefined) {
    update((current) => refuse(current, NO_PROBLEMS))
    return
  }
  update((current) =>
    holdsSelecting(current)
      ? goToMeasure(current, measure)
      : select(current, { part: 0, staff: 0, measure, voice: 0, event: 0 }),
  )
}

const NO_PROBLEMS = 'Nothing left to check.'

const ALWAYS_PIANO = 'On a touch screen the piano keys stay.'

const SLIDER_KEYS = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]

// Whether a key press belongs to the control that has the focus: text
// in a field, a choice in a menu, or Space and Enter on a button or link.
function belongsToControl(event: KeyboardEvent): boolean {
  const { target, key } = event
  // A slider takes only the keys that move it, so the score keeps its
  // own while the slider has the focus.
  if (target instanceof HTMLInputElement && target.type === 'range') {
    return SLIDER_KEYS.includes(key)
  }
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  ) {
    return true
  }
  const presses = key === ' ' || key === 'Enter'
  return (
    presses &&
    target instanceof Element &&
    target.closest('button, a, summary') !== null
  )
}

export function EditorScreen(props: {
  // Given for a score from a link that is not in the library.
  linked: { alreadyThere: Named | undefined } | undefined
  report: ImportReport | undefined
  onReportClosed: () => void
}) {
  const id = useEditor((editor) => editor.score.id)
  const title = useEditor((editor) => editor.score.title)
  const numbers = measureNumbers(useEditor((editor) => editor.score.measures))
  const mode = useEditor((editor) => editor.mode.name)
  const instrument = useEditor((editor) => whereOf(editor).instrument)
  const hasGuitar = useEditor((editor) =>
    editor.score.parts.some((part) => part.instrument === 'guitar'),
  )
  const isTextOpen = useEditor((editor) => openText(editor) !== undefined)
  const [palette, setPalette] = useState<Listed>()
  const [typedLine, setTypedLine] = useState(false)
  const [playing, setPlaying] = useState(false)
  // The fingering panel starts open on a guitar score, where it shows
  // the neck. On a narrow screen it would take half the music's room, so
  // there it waits to be asked for.
  const [sidePanel, setSidePanel] = useState(
    () => hasGuitar && window.matchMedia('(min-width: 801px)').matches,
  )
  // The piano keys for a mouse, when they are asked for. A finger has them
  // whenever notes are written, but where the guitar's neck, which writes
  // them too, is open.
  const [piano, setPiano] = useState(false)
  const isTouch = pressedBy() === 'touch'
  const showsPiano =
    mode === 'notes' &&
    (isTouch ? !(sidePanel && instrument === 'guitar') : piano)
  const source = useSource()
  const unsaved = useUnsaved()
  const settings = useSettings()
  const print = usePrint()
  // What came of the last “Share a link”, until something else is done.
  const [sharedAs, setSharedAs] = useState<SharedAs>()

  useEffect(() => {
    document.title = `${title} · Gakufu`
  }, [title])

  // A score opened by the library's "Export PDF" is printed at once.
  useEffect(() => {
    if (takePrintRequest(id)) print()
  }, [id, print])

  // The play button shows what the player is doing, which also changes
  // when the score reaches its end.
  useEffect(() => {
    const timer = window.setInterval(() => setPlaying(isPlaying()), 200)
    return () => window.clearInterval(timer)
  }, [])

  const shell: Shell = {
    togglePlayback: () => {
      togglePlayback()
      setPlaying(isPlaying())
      if (isPlaying()) sayJumpNotice()
    },
    fetchSound: (sound) => void fetchSound(sound),
    openPalette: () => {
      prepareToShare()
      setPalette('commands')
    },
    openKeys: () => setPalette('keys'),
    openLine: () => setTypedLine(true),
    toggleSidePanel: () => setSidePanel((shown) => !shown),
    togglePiano: () => {
      if (isTouch) update((editor) => refuse(editor, ALWAYS_PIANO))
      else setPiano((shown) => !shown)
    },
    openOptions: () => document.getElementById('options')?.showPopover(),
    openPlayIn: () => document.getElementById('play-in')?.showPopover(),
    print,
    goToProblem,
    passMeasure: () => {
      const { score, selection } = getEditor()
      const measure = selection?.head.measure
      const recognized =
        measure === undefined ? undefined : score.measures[measure]?.recognized
      if (recognized !== undefined) markChecked(recognized)
      // A measure a take was unsure of is marked in the score itself, so
      // passing it is a change like any other, with its step for Undo.
      const passed = measure === undefined ? score : passUnsure(score, measure)
      if (passed !== score) update((editor) => commit(editor, passed, {}))
      goToProblem(1)
    },
    toggleSource: toggleSourceShown,
    detachSource: () => void detachSource(),
    exportMusicXml: () => saveMusicXml(getEditor().score),
    exportMidi: () => saveMidi(getEditor().score),
    shareLink: () => {
      // What came of it is said over the score, where the menu would cover it.
      document.getElementById('this-score')?.hidePopover()
      void shareLink(getEditor().score).then(setSharedAs)
    },
    saveCopy: () => saveCopy(getEditor().score),
    closeScore: () => {
      location.hash = '#/'
    },
    openHelp: () => document.getElementById('help')?.showPopover(),
  }

  useEffect(keepOffKeyboard, [])

  // A take or step entry ends with the score it is played into.
  useEffect(() => dropPlayIn, [])

  // Where a key or a command is run: where the editor is, and how Options
  // has one note of a chord reached and the arrow keys read.
  const whereNow = () => ({
    ...whereOf(getEditor()),
    chordKeys: settings.chordKeys,
    arrows: settings.arrows,
  })
  function run(command: Command, answer = '') {
    setSharedAs(undefined)
    // The score is the take's until it ends, which `update` says.
    if (isTaking()) {
      update((editor) => editor)
      return
    }
    // A command the mode doesn't offer says why it did nothing.
    if (!isOffered(command, whereNow())) {
      update((editor) => refuseUnoffered(command, editor))
      return
    }
    const { edit, act } = command
    // What a lyric or chord box does at a key is done by the box, which
    // has the text: with no box open there is nothing to run.
    if (!edit && !act) {
      if (command.box && askBox(command.box)) return
      const keys = keysOf(command).map(keyInWords).join(' or ')
      const notice = `“${command.title}” is a key of the text box: ${keys}.`
      update((editor) => refuse(editor, notice))
      return
    }
    if (edit) {
      // A lyric or chord symbol being typed is kept before the command
      // changes the score or moves the selection from its note.
      const typing = document.activeElement
      if (typing instanceof HTMLElement && typing.matches('.text-entry')) {
        typing.blur()
      }
      // So are the words of an open text.
      update((editor) => edit(keepVerseText(editor), answer))
    }
    act?.(shell)
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // Saving a copy works wherever the keys are going, a text box
      // included, in place of the browser saving the page.
      const save = commandById('saveCopy')
      if (keyOf(event) === save.key) {
        event.preventDefault()
        run(save)
        return
      }
      // Escape does one thing. It ends a take or step entry, or one that is
      // starting, wherever the keys are going, and does nothing while a
      // recording is written down; or else what the control
      // with the focus has it do; or else it closes what stays open over
      // the score.
      if (event.key === 'Escape') {
        if (isBusy()) return stopPlayIn()
        // The browser closes what covers the score, and only that.
        const isTaken = event.defaultPrevented || isCovered()
        const over = isTaken ? null : staysOver()
        if (over) return over.hidePopover()
      }
      // No key reaches the score behind something that covers it, wherever
      // the focus is. What stays open while the score is worked on leaves
      // it its keys.
      if (belongsToControl(event) || isCovered()) return
      // Escape stops what is playing before it goes back a step.
      if (event.key === 'Escape' && isPlaying()) {
        stopPlayback()
        setPlaying(false)
        return
      }
      // It leaves the verses' text as Cancel does, with the focus on one of
      // the text's buttons too.
      if (event.key === 'Escape' && openText(getEditor())) {
        update(dropVerseText)
        return
      }
      const where = whereNow()
      const command = commandFor(event, where)
      if (!command) {
        // A key that does nothing here says so. Escape, which runs nothing
        // while viewing, still clears what was said before it.
        const notice = unboundNotice(event, where)
        const offer = unboundOffer(event, where)
        if (isShortcutElsewhere(event, where)) event.preventDefault()
        if (notice) update((editor) => refuse(editor, notice, offer))
        else if (event.key === 'Escape') update((editor) => editor)
        return
      }
      event.preventDefault()
      if (event.repeat && command.once) return
      run(command)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  return (
    <div className="editor" data-mode={mode}>
      <TopBar
        run={run}
        playing={playing}
        sidePanel={sidePanel}
        piano={piano}
        listing={palette !== undefined}
      />
      {mode !== 'view' && <EditBar run={run} lining={typedLine} />}
      {unsaved && (
        <div className="report" role="alert">
          <p className="problem">Not saved: the browser refused to store it.</p>
          <button onClick={() => saveCopy(getEditor().score)}>
            Save a copy
          </button>
        </div>
      )}
      {props.linked && <LinkedBar {...props.linked} />}
      {sharedAs && (
        <SharedNote
          shared={sharedAs}
          score={getEditor().score}
          onClose={() => setSharedAs(undefined)}
        />
      )}
      {props.report && props.report.items.length > 0 && (
        <ImportedChanges
          items={props.report.items}
          numbers={numbers}
          onClose={props.onReportClosed}
        />
      )}
      <div className="work">
        {source?.shown && <SourcePane source={source} />}
        <ScoreSurface />
        {sidePanel && <SidePanel />}
      </div>
      {isTextOpen && <VerseText />}
      {mode !== 'view' && !isTextOpen && (
        <div className="under-score">
          {showsPiano && <EntryPiano />}
          <UnderBar run={run} />
        </div>
      )}
      {typedLine && (
        <TypedLine
          onRun={run}
          onRefused={(why) => update((editor) => refuse(editor, why))}
          onClose={() => setTypedLine(false)}
        />
      )}
      <StatusLine
        hints={settings.hints === 'shown'}
        chordKeys={settings.chordKeys}
        playing={playing}
        linked={props.linked !== undefined}
        run={run}
      />
      {mode !== 'view' && <TransposePanel run={run} />}
      {mode !== 'view' && (
        <>
          <MorePanel run={run} />
          <CommandMenu place="measure" title="Measure" run={run} />
          <CommandMenu place="marks" title="Marks" run={run} />
          <CommandMenu place="rests" title="Rests" run={run} />
        </>
      )}
      <Help run={run} />
      <PlayIn />
      <ThisScore run={run} isLinked={props.linked !== undefined} />
      <Options standsUnder="this-score" />
      {palette && (
        <Palette
          listed={palette}
          where={{
            mode,
            instrument,
            chordKeys: settings.chordKeys,
            arrows: settings.arrows,
          }}
          onRun={run}
          onClose={() => setPalette(undefined)}
        />
      )}
    </div>
  )
}
