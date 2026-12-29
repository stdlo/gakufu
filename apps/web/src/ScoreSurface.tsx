import { ScoreView, type Box, type Look } from '@gakufu/render'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EVENT_PLACE } from './editor.ts'
import { setVerse, toNormal } from './modes.ts'
import { drawOverlay, place } from './overlay.ts'
import { isPlaying, playhead } from './playback.ts'
import { takePlayhead } from './playInTake.ts'
import { PrintedScore } from './PrintedScore.tsx'
import { SCORE_SCALE, useSettings } from './settings.ts'
import { useSource } from './source.ts'
import { getEditor, update, useEditor } from './store.ts'
import { TextEntry } from './TextEntry.tsx'
import { useScorePointer } from './useScorePointer.ts'

export function ScoreSurface() {
  const score = useEditor((editor) => editor.score)
  const selection = useEditor((editor) => editor.selection)
  const cursor = useEditor((editor) => editor.cursor)
  const mode = useEditor((editor) => editor.mode)
  // A passed measure loses its tint.
  const source = useSource()
  const sheet = useRef<HTMLDivElement>(null)
  const systems = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const playheadMark = useRef<HTMLDivElement>(null)
  const view = useRef<ScoreView>(undefined)
  const [width, setWidth] = useState(0)
  const settings = useSettings()
  const look = useMemo(
    (): Look => ({
      scale: SCORE_SCALE[settings.scoreSize],
      measureNumbers: settings.measureNumbers === 'shown',
      octaveMarks: settings.octaveMarks === 'shown',
    }),
    [settings.scoreSize, settings.measureNumbers, settings.octaveMarks],
  )
  const title = useEditor((editor) => editor.score.title)
  const composer = useEditor((editor) => editor.score.composer)
  // A ghost note is for Notes, which a key may leave with the pointer still
  // over the staff.
  useEffect(() => {
    if (mode.name !== 'notes' && ghost.current) ghost.current.hidden = true
  }, [mode.name])
  // Where the lyric or chord symbol box goes: the selected note's place,
  // read after the score is drawn.
  const [textBox, setTextBox] = useState<Box>()

  useLayoutEffect(() => {
    const root = systems.current
    const scroller = sheet.current
    if (!root || !scroller) return
    const created = new ScoreView(root, scroller, () => {
      if (overlay.current) {
        drawOverlay(created, overlay.current, getEditor(), false)
      }
    })
    view.current = created
    const observer = new ResizeObserver(() => setWidth(root.clientWidth))
    observer.observe(root)
    return () => {
      observer.disconnect()
      created.destroy()
    }
  }, [])

  useLayoutEffect(() => {
    if (width > 0) view.current?.update(score, width, look)
  }, [score, width, look])

  useLayoutEffect(() => {
    if (width > 0 && view.current && overlay.current) {
      drawOverlay(view.current, overlay.current, getEditor(), true)
    }
  }, [score, width, look, selection, cursor, mode, source])

  useLayoutEffect(() => {
    const isTyping = mode.name === 'lyrics' || mode.name === 'chords'
    const at = isTyping ? selection?.head : undefined
    setTextBox(at && width > 0 ? view.current?.eventBox(at) : undefined)
  }, [mode, selection, score, width, look])

  // While the score plays, a line follows the sound across the staff,
  // and while a take is played in, the click.
  useEffect(() => {
    let frame = requestAnimationFrame(function follow() {
      const mark = playheadMark.current
      const at = takePlayhead() ?? (isPlaying() ? playhead() : undefined)
      const box = at && view.current?.cursorBox(at)
      if (mark) {
        mark.hidden = !box
        if (box) {
          place(mark, box, 8)
          mark.scrollIntoView({ block: 'nearest' })
        }
      }
      frame = requestAnimationFrame(follow)
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  const pointer = useScorePointer({ view, systems, ghost })
  const head = selection?.head
  const verse = mode.name === 'lyrics' ? mode.verse : 1

  return (
    <div className="sheet" ref={sheet}>
      <div className="page">
        <header className="heading">
          <h2>{title}</h2>
          {composer && <p>{composer}</p>}
        </header>
        <div
          className={mode.name === 'notes' ? 'music entry' : 'music'}
          {...pointer}
        >
          <div className="systems" ref={systems} />
          <div className="overlay" ref={overlay} />
          <div className="ghost" ref={ghost} hidden />
          <div className="playhead" ref={playheadMark} hidden />
          {(mode.name === 'lyrics' || mode.name === 'chords') &&
            head &&
            textBox && (
              <TextEntry
                key={[
                  mode.name,
                  verse,
                  ...EVENT_PLACE.map((field) => head[field]),
                ].join()}
                kind={mode.name}
                at={head}
                box={textBox}
                verse={verse}
                onVerse={(next) => update((editor) => setVerse(editor, next))}
                onDone={() => update(toNormal)}
              />
            )}
        </div>
        <PrintedScore score={score} look={look} />
      </div>
    </div>
  )
}
