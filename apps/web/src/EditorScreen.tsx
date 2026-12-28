import {
  exportMidi,
  exportMusicXml,
  measureNumbers,
  scoreToFile,
  type ImportReport,
} from '@gakufu/core'
import { useEffect, useState } from 'react'
import { useUnsaved } from './autosave.ts'
import { EditBar, StatusLine, TopBar, TouchBar } from './Bars.tsx'
import { download, fileName } from './download.ts'
import { Options } from './Options.tsx'
import { useSettings } from './settings.ts'
import { SidePanel } from './SidePanel.tsx'
import {
  commandById,
  commandFor,
  isOffered,
  keyOf,
  refuseUnoffered,
  type Command,
  type Shell,
} from './commands.ts'
import {
  partAtSelection,
  refuse,
  refuseWhileViewing,
  select,
  setEditing,
  toggleEntry,
} from './editor.ts'
import { Palette } from './Palette.tsx'
import { isPlaying, togglePlayback } from './playback.ts'
import { PlayIn } from './PlayIn.tsx'
import {
  dropPlayIn,
  findInstruments,
  isBusy,
  isTaking,
  stopPlayIn,
} from './playIn.ts'
import { takePrintRequest, usePrint } from './print.ts'
import { ScoreSurface } from './ScoreSurface.tsx'
import {
  detachSource,
  markChecked,
  problemMeasures,
  toggleSourceShown,
  useSource,
} from './source.ts'
import { SourcePane } from './SourcePane.tsx'
import { getEditor, update, useEditor } from './store.ts'
import type { TextKind } from './TextEntry.tsx'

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

const TAKING = 'Playing in: press Stop, or Escape, to end the take.'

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
  report: ImportReport | undefined
  onReportClosed: () => void
}) {
  const id = useEditor((editor) => editor.score.id)
  const title = useEditor((editor) => editor.score.title)
  const numbers = measureNumbers(useEditor((editor) => editor.score.measures))
  const mode = useEditor((editor) => editor.mode)
  const hasGuitar = useEditor((editor) =>
    editor.score.parts.some((part) => part.instrument === 'guitar'),
  )
  const part = useEditor(
    (editor) => editor.score.parts[partAtSelection(editor)],
  )
  const [palette, setPalette] = useState(false)
  const [text, setText] = useState<TextKind>()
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
    },
    openPalette: () => setPalette(true),
    editLyrics: () => setText('lyrics'),
    editChordSymbol: () => setText('chord'),
    toggleSidePanel: () => setSidePanel((shown) => !shown),
    openOptions: () => {
      const options = document.getElementById('options')
      options?.showPopover()
      options?.querySelector('input')?.focus()
    },
    openPlayIn: () => {
      const panel = document.getElementById('play-in')
      panel?.showPopover()
      panel?.querySelector('select')?.focus()
      void findInstruments()
    },
    print,
    goToProblem,
    passMeasure: () => {
      const { score, selection } = getEditor()
      const measure = selection?.head.measure
      const recognized =
        measure === undefined ? undefined : score.measures[measure]?.recognized
      if (recognized !== undefined) markChecked(recognized)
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
    saveCopy: () => {
      const { score } = getEditor()
      download(
        `${fileName(score.title)}.gakufu`,
        scoreToFile(score),
        'application/json',
      )
    },
    closeScore: () => {
      location.hash = '#/'
    },
  }

  // A take or step entry ends with the score it is played into.
  useEffect(() => dropPlayIn, [])

  function run(command: Command, answer = '') {
    // The score is the take's until it ends.
    if (isTaking()) {
      update((editor) => refuse(editor, TAKING))
      return
    }
    // A command the mode doesn't offer says why it did nothing.
    if (!isOffered(command, getEditor().mode)) {
      update((editor) => refuseUnoffered(command, editor))
      return
    }
    const { edit, act } = command
    if (edit) update((editor) => edit(editor, answer))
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
      // Escape first ends a take or step entry, then closes the panel
      // it was started from, wherever the keys are going. A take ends
      // so even with the panel closed while it was starting.
      const playIn = document.getElementById('play-in')
      const isOpen = playIn?.matches(':popover-open') === true
      if (event.key === 'Escape' && (isBusy() || isOpen)) {
        if (isBusy()) stopPlayIn()
        else playIn?.hidePopover()
        return
      }
      if (belongsToControl(event)) return
      // An open popover has the keyboard: the browser closes it on
      // Escape, and no key reaches the score behind it. The ones for
      // transposing and for playing in work on the score while they are
      // open, so undo and the other keys still work under them.
      if (
        document.querySelector(':popover-open:not(.transpose-menu, .play-in)')
      ) {
        return
      }
      if (event.key === 'Escape') {
        // Escape steps back: from writing notes to editing, and from
        // editing to viewing.
        update((editor) =>
          editor.mode === 'entry'
            ? toggleEntry(editor)
            : setEditing(editor, false),
        )
        return
      }
      const { mode } = getEditor()
      const command = commandFor(event, mode)
      // A key that would change the score says why it didn't, while
      // viewing.
      if (!command && mode === 'view' && commandFor(event, 'select')) {
        update(refuseWhileViewing)
      }
      if (!command || command.ask) return
      event.preventDefault()
      run(command)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  return (
    <div className="editor">
      <TopBar run={run} playing={playing} sidePanel={sidePanel} />
      {mode !== 'view' && <EditBar run={run} />}
      {props.report && props.report.items.length > 0 && (
        <aside className="report" aria-label="Import report">
          <details>
            <summary>
              The import changed or left out {props.report.items.length} kinds
              of things.
            </summary>
            <ul>
              {props.report.items.map((item) => (
                <li key={`${item.what}-${item.outcome}`}>
                  {item.what}: {item.outcome} {item.count} time
                  {item.count === 1 ? '' : 's'}, first in{' '}
                  {numbers[item.firstMeasure] === 0
                    ? 'the pickup measure'
                    : `measure ${numbers[item.firstMeasure]}`}
                </li>
              ))}
            </ul>
          </details>
          <button onClick={props.onReportClosed}>Dismiss</button>
        </aside>
      )}
      <div className="work">
        {source?.shown && <SourcePane source={source} />}
        <ScoreSurface text={text} onTextDone={() => setText(undefined)} />
        {sidePanel && <SidePanel />}
      </div>
      {mode !== 'view' && <TouchBar run={run} />}
      <StatusLine unsaved={unsaved} hints={settings.hints === 'shown'} />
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
        <Palette mode={mode} onRun={run} onClose={() => setPalette(false)} />
      )}
    </div>
  )
}
