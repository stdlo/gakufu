import { ScoreView, type Box, type Look } from '@gakufu/render'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EVENT_PLACE } from './editor.ts'
import { toNormal } from './modes.ts'
import { drawOverlay, place } from './overlay.ts'
import { isPlaying, playhead } from './playback.ts'
import { takePlayhead } from './playInTake.ts'
import { PrintedScore } from './PrintedScore.tsx'
import { SCORE_SCALE, useScoreDress, useSettings } from './settings.ts'
import { getEditor, update, useEditor } from './store.ts'
import { TextEntry } from './TextEntry.tsx'
import type { Check } from './toCheck.ts'
import { useScorePointer } from './useScorePointer.ts'
import { openText, shownScore } from './verseText.ts'

export function ScoreSurface(props: {
  // A press on a mark for a thing to check.
  onCheck: (check: Check) => void
}) {
  // With the words of an open text laid on it, to show what they will do.
  const score = useEditor(shownScore)
  const isTextOpen = useEditor((editor) => openText(editor) !== undefined)
  const selection = useEditor((editor) => editor.selection)
  const cursor = useEditor((editor) => editor.cursor)
  const mode = useEditor((editor) => editor.mode)
  const checking = useEditor((editor) => editor.checking)
  // The marks call what is given now, though they were made before.
  const onCheck = useRef(props.onCheck)
  useEffect(() => {
    onCheck.current = props.onCheck
  })
  const pressCheck = (check: Check) => onCheck.current(check)
  const sheet = useRef<HTMLDivElement>(null)
  const systems = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const playheadMark = useRef<HTMLDivElement>(null)
  const view = useRef<ScoreView>(undefined)
  const [width, setWidth] = useState(0)
  const settings = useSettings()
  const dress = useScoreDress()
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
  const { ghost, handlers } = useScorePointer({ view, systems })
  // Where the lyric or chord symbol box goes: the selected note's place,
  // read after the score is drawn.
  const [textBox, setTextBox] = useState<Box>()

  useLayoutEffect(() => {
    const root = systems.current
    const scroller = sheet.current
    if (!root || !scroller) return
    const created = new ScoreView(root, scroller, () => {
      if (overlay.current) {
        drawOverlay(created, overlay.current, getEditor(), false, pressCheck)
      }
    })
    view.current = created
    let height = scroller.clientHeight
    const observer = new ResizeObserver(() => {
      setWidth(root.clientWidth)
      // Where something else takes room from the score, such as a panel or a
      // phone's keyboard, what is worked on stays in sight.
      const isLower = scroller.clientHeight < height
      height = scroller.clientHeight
      if (!isLower || !overlay.current) return
      drawOverlay(created, overlay.current, getEditor(), true, pressCheck)
      const { activeElement } = document
      if (activeElement?.matches('.text-entry')) {
        activeElement.scrollIntoView({ block: 'nearest' })
      }
    })
    observer.observe(root)
    observer.observe(scroller)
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
      drawOverlay(view.current, overlay.current, getEditor(), true, pressCheck)
    }
  }, [score, width, look, selection, cursor, mode, checking])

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

  const head = selection?.head
  const verse = mode.name === 'lyrics' ? mode.verse : 1

  return (
    <div className="sheet" ref={sheet}>
      <div className="page" {...dress}>
        <header className="heading">
          <h2>{title}</h2>
          {composer && <p>{composer}</p>}
        </header>
        <div
          className={mode.name === 'notes' ? 'music entry' : 'music'}
          {...handlers}
        >
          <div className="systems" ref={systems} />
          <div className="overlay" ref={overlay} />
          <div className="ghost" ref={ghost} hidden />
          <div className="playhead" ref={playheadMark} hidden />
          {(mode.name === 'lyrics' || mode.name === 'chords') &&
            !isTextOpen &&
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
                onDone={() => update(toNormal)}
              />
            )}
        </div>
        <PrintedScore score={score} look={look} />
      </div>
    </div>
  )
}
