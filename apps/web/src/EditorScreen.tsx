import {
  exportMidi,
  exportMusicXml,
  measureNumbers,
  passUnsure,
  type ImportReport,
} from '@gakufu/core'
import { useEffect, useState } from 'react'
import { useUnsaved } from './autosave.ts'
import { EditBar, TopBar, TransposePanel } from './Bars.tsx'
import { download, fileName, saveCopy } from './download.ts'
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
import { commit, partAtSelection, refuse } from './editor.ts'
import { select } from './selection.ts'
import { ImportedChanges } from './ImportedChanges.tsx'
import { jumpNotice } from './jumps.ts'
import { keyInWords } from './keyNames.ts'
import { unboundNotice } from './keys.ts'
import { isCovered, staysOver } from './leaving.ts'
import { Palette, type Listed } from './Palette.tsx'
import { isPlaying, togglePlayback } from './playback.ts'
import { PlayIn } from './PlayIn.tsx'
import { dropPlayIn, stopPlayIn } from './playIn.ts'
import { isBusy, isTaking } from './playInState.ts'
import { takePrintRequest, usePrint } from './print.ts'
import { SharedBar, type Shared } from './SharedBar.tsx'
import { shareLink } from './shareLink.ts'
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
import { TouchBar } from './TouchBar.tsx'
import { TypedLine } from './TypedLine.tsx'
import { getEditor, update, useEditor } from './store.ts'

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
// round from the end to the start.
function goToProblem(direction: 1 | -1): void {
  const editor = getEditor()
  const problems = problemMeasures(editor.score)
  const from = editor.selection?.head.measure ?? -1
  const measure =
    direction === 1
      ? (problems.find((problem) => problem > from) ?? problems[0])
      : (problems.findLast((problem) => problem < from) ?? problems.at(-1))
  if (measure === undefined) return
  update((current) =>
    select(current, { part: 0, staff: 0, measure, voice: 0, event: 0 }),
  )
}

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

const KEEP_FIRST =
  'Viewing only: keep the score, with the button above it, then edit it.'

export function EditorScreen(props: {
  // Given for a score from a link that is not in the library.
  shared: Shared | undefined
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
  const part = useEditor(
    (editor) => editor.score.parts[partAtSelection(editor)],
  )
  const [palette, setPalette] = useState<Listed>()
  const [typedLine, setTypedLine] = useState(false)
  const [playing, setPlaying] = useState(false)
  // The fingering panel starts open on a guitar score, where it shows
  // the neck. On a narrow screen it would take half the music's room, so
  // there it waits to be asked for.
  const [sidePanel, setSidePanel] = useState(
    () => hasGuitar && window.matchMedia('(min-width: 801px)').matches,
  )
  const source = useSource()
  const unsaved = useUnsaved()
  const settings = useSettings()
  const print = usePrint()
  // What came of the last “Share a link”, until something else is done.
  const [linkNote, setLinkNote] = useState<{
    text: string
    isProblem: boolean
  }>()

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
    openPalette: () => setPalette('commands'),
    openKeys: () => setPalette('keys'),
    openLine: () => setTypedLine(true),
    toggleSidePanel: () => setSidePanel((shown) => !shown),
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
    exportMusicXml: () => {
      const { score } = getEditor()
      download(
        `${fileName(score.title)}.musicxml`,
        exportMusicXml(score),
        'application/xml',
      )
    },
    exportMidi: () => {
      const { score } = getEditor()
      download(`${fileName(score.title)}.mid`, exportMidi(score), 'audio/midi')
    },
    shareLink: () => {
      shareLink(getEditor().score).then(
        (done) => done && setLinkNote({ text: done, isProblem: false }),
        (error: unknown) =>
          setLinkNote({
            text: error instanceof Error ? error.message : String(error),
            isProblem: true,
          }),
      )
    },
    saveCopy: () => saveCopy(getEditor().score),
    closeScore: () => {
      location.hash = '#/'
    },
  }

  // A take or step entry ends with the score it is played into.
  useEffect(() => dropPlayIn, [])

  function run(command: Command, answer = '') {
    setLinkNote(undefined)
    // The score is the take's until it ends, which `update` says.
    if (isTaking()) {
      update((editor) => editor)
      return
    }
    // A command the mode doesn't offer says why it did nothing.
    if (!isOffered(command, whereOf(getEditor()))) {
      update((editor) => refuseUnoffered(command, editor))
      return
    }
    const { edit, act } = command
    // What a lyric or chord box does at a key is done by the box, at the
    // key: there is nothing to run from a list or a button.
    if (!edit && !act) {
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
      update((editor) => {
        const next = edit(editor, answer)
        // Changes to a score that is kept nowhere would be lost.
        return props.shared && next.mode.name !== 'view'
          ? refuse(editor, KEEP_FIRST)
          : next
      })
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
        const over = event.defaultPrevented ? null : staysOver()
        if (over) return over.hidePopover()
      }
      // No key reaches the score behind something that covers it, wherever
      // the focus is. What stays open while the score is worked on leaves
      // it its keys.
      if (belongsToControl(event) || isCovered()) return
      const where = whereOf(getEditor())
      const command = commandFor(event, where)
      if (!command) {
        // A key that does nothing here says so. Escape, which runs nothing
        // while viewing, still clears what was said before it.
        const notice = unboundNotice(event, where)
        if (notice) update((editor) => refuse(editor, notice))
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
        listing={palette !== undefined}
      />
      {mode !== 'view' && <EditBar run={run} lining={typedLine} />}
      {unsaved && (
        <div className="report" role="alert">
          <p className="problem">
            The browser refused to store this score, so your changes are not
            saved. Save a copy to keep them. Leaving the score saves one too.
          </p>
          <button onClick={() => saveCopy(getEditor().score)}>
            Save a copy
          </button>
        </div>
      )}
      {props.shared && <SharedBar shared={props.shared} />}
      {linkNote && (
        <div
          className="report offers"
          role={linkNote.isProblem ? 'alert' : 'status'}
        >
          <p className={linkNote.isProblem ? 'problem' : undefined}>
            {linkNote.text}
          </p>
          <div className="choices">
            {linkNote.isProblem && (
              <button onClick={() => saveCopy(getEditor().score)}>
                Save a copy
              </button>
            )}
            <button onClick={() => setLinkNote(undefined)}>Close</button>
          </div>
        </div>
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
      {mode !== 'view' && <TouchBar run={run} />}
      {typedLine && (
        <TypedLine
          onRun={run}
          onRefused={(why) => update((editor) => refuse(editor, why))}
          onClose={() => setTypedLine(false)}
        />
      )}
      <StatusLine hints={settings.hints === 'shown'} />
      {mode !== 'view' && <TransposePanel run={run} />}
      <PlayIn />
      <Options
        rows={[
          {
            label: 'Guitar tablature under the staff',
            shown: part?.showTab === true,
            toggle: () => run(commandById('tablature')),
          },
          {
            label: 'Recorder fingerings under the notes',
            shown: part?.showFingerings === true,
            toggle: () => run(commandById('fingerings')),
          },
          {
            label: 'Note names under the notes',
            shown: part?.showNoteNames === true,
            toggle: () => run(commandById('noteNames')),
          },
        ]}
      />
      {palette && (
        <Palette
          listed={palette}
          where={{ mode, instrument }}
          onRun={run}
          onClose={() => setPalette(undefined)}
        />
      )}
    </div>
  )
}
