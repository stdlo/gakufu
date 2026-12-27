import {
  exportMusicXml,
  type DurationBase,
  type ImportReport,
} from '@gakufu/core'
import { useEffect, useState } from 'react'
import { useUnsaved } from './autosave.ts'
import { ChordDock } from './ChordDock.tsx'
import { commandFor, type Command, type Shell } from './commands.ts'
import { select, toggleEntry } from './editor.ts'
import { setBase, toggleDot, toggleTriplet, typeRest } from './entry.ts'
import { Palette } from './Palette.tsx'
import { isPlaying, setSpeed, togglePlayback } from './playback.ts'
import { ScoreSurface, type TextKind } from './ScoreSurface.tsx'
import {
  detachSource,
  markChecked,
  problemMeasures,
  toggleSourceShown,
  useSource,
} from './source.ts'
import { SourcePane } from './SourcePane.tsx'
import { getEditor, update, useEditor } from './store.ts'

// Each length's note in the music font, shortest first as the number
// keys have them.
const LENGTHS: [DurationBase, string, string][] = [
  ['64th', '\uE1DD', '64th note'],
  ['32nd', '\uE1DB', '32nd note'],
  ['16th', '\uE1D9', '16th note'],
  ['eighth', '\uE1D7', 'Eighth note'],
  ['quarter', '\uE1D5', 'Quarter note'],
  ['half', '\uE1D3', 'Half note'],
  ['whole', '\uE1D2', 'Whole note'],
]

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/xml' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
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

// Whether a key press belongs to the control that has the focus: text
// in a field, a choice in a menu, or Space and Enter on a button or link.
function belongsToControl(event: KeyboardEvent): boolean {
  const { target, key } = event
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
  const title = useEditor((editor) => editor.score.title)
  const mode = useEditor((editor) => editor.mode)
  const duration = useEditor((editor) => editor.duration)
  const notice = useEditor((editor) => editor.notice)
  const [palette, setPalette] = useState(false)
  const [text, setText] = useState<TextKind>()
  const [playing, setPlaying] = useState(false)
  const [chords, setChords] = useState(false)
  const source = useSource()
  const unsaved = useUnsaved()

  useEffect(() => {
    document.title = `${title} · Gakufu`
  }, [title])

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
    toggleChordPanel: () => setChords((shown) => !shown),
    print: () => window.print(),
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
      download(`${score.title}.musicxml`, exportMusicXml(score))
    },
    closeScore: () => {
      location.hash = '#/'
    },
  }

  function run(command: Command, answer = '') {
    const { edit, act } = command
    if (edit) update((editor) => edit(editor, answer))
    act?.(shell)
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (belongsToControl(event)) return
      if (event.key === 'Escape') {
        update((editor) =>
          editor.mode === 'entry' ? toggleEntry(editor) : editor,
        )
        return
      }
      const command = commandFor(event)
      if (!command || command.ask) return
      event.preventDefault()
      run(command)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  return (
    <div className="editor">
      <header className="bar" role="toolbar" aria-label="Score">
        <a href="#/" aria-label="Back to the library" title="Library">
          ←
        </a>
        <span className="score-title">{title}</span>
        {notice && (
          <span className="notice" role="status">
            {notice}
          </span>
        )}
        {unsaved && (
          <span className="problem" role="alert">
            Not saved: the browser refused to store the score.
          </span>
        )}
        <button
          onClick={shell.togglePlayback}
          aria-label={playing ? 'Pause' : 'Play'}
          title="Play or pause (Space)"
        >
          {playing ? '❚❚' : '▶'}
        </button>
        <select
          aria-label="Playback speed"
          defaultValue="1"
          onChange={(event) => {
            setSpeed(Number(event.target.value))
            // The keyboard goes back to the score once a speed is picked.
            event.target.blur()
          }}
        >
          <option value="0.5">50%</option>
          <option value="0.75">75%</option>
          <option value="1">100%</option>
          <option value="1.25">125%</option>
        </select>
        <span className="gap" />
        <button
          aria-pressed={mode === 'entry'}
          onClick={() => update(toggleEntry)}
          title="Note entry (N)"
        >
          Notes
        </button>
        {LENGTHS.map(([base, glyph, name], index) => (
          <button
            key={base}
            className="glyph"
            aria-label={name}
            aria-pressed={duration.base === base}
            title={`${name} (${index + 1})`}
            onClick={() => update((editor) => setBase(editor, base))}
          >
            {glyph}
          </button>
        ))}
        <button
          aria-label="Dotted"
          aria-pressed={duration.dots > 0}
          title="Dot (.)"
          onClick={() => update(toggleDot)}
        >
          •
        </button>
        <button
          aria-label="Triplet"
          aria-pressed={duration.tuplet !== undefined}
          title="Triplet (Ctrl+3)"
          onClick={() => update(toggleTriplet)}
        >
          3
        </button>
        <button
          className="glyph"
          aria-label="Rest"
          title="Rest (0)"
          onClick={() => update(typeRest)}
        >
          {'\uE4E5'}
        </button>
        <span className="gap" />
        <button
          aria-pressed={chords}
          onClick={shell.toggleChordPanel}
          title="Chord panel (P)"
        >
          Chords
        </button>
        <button onClick={() => setPalette(true)} title="Every command (Ctrl+K)">
          Commands
        </button>
      </header>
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
                  {item.count === 1 ? '' : 's'}, first in measure{' '}
                  {item.firstMeasure + 1}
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
        {chords && <ChordDock />}
      </div>
      {palette && <Palette onRun={run} onClose={() => setPalette(false)} />}
    </div>
  )
}
