import { ScoreView, type Box, type Look } from '@gakufu/render'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EVENT_PLACE } from './editor.ts'
import { toNormal } from './modes.ts'
import { drawOverlay, place } from './overlay.ts'
import { PassageMarks } from './PassageMarks.tsx'
import { passageLines, type PassageLine } from './passageMarks.ts'
import { playhead, usePlaying } from './playback.ts'
import { takePlayhead, useTakeUnderWay } from './playInTake.ts'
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
  const passage = useEditor((editor) => editor.passage)
  // The marks call what is given now, though they were made before.
  const onCheck = useRef(props.onCheck)
  useEffect(() => {
    onCheck.current = props.onCheck
  })
  const pressCheck = (check: Check) => onCheck.current(check)
  const isPlaying = usePlaying()
  const isTaking = useTakeUnderWay()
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
  // Where the passage that repeats is marked, read then too.
  const [repeating, setRepeating] = useState<PassageLine[]>([])
  const [isDrawingEnd, setDrawingEnd] = useState(false)
  // How many times the view has drawn or moved systems by itself while
  // that box or those marks were there: they are placed again each time.
  const [placings, setPlacings] = useState(0)

  useLayoutEffect(() => {
    const root = systems.current
    const scroller = sheet.current
    if (!root || !scroller) return
    const created = new ScoreView(root, scroller, () => {
      const editor = getEditor()
      if (overlay.current) {
        drawOverlay(created, overlay.current, editor, false, pressCheck)
      }
      const { name } = editor.mode
      if (name === 'lyrics' || name === 'chords' || editor.passage) {
        setPlacings((count) => count + 1)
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
  }, [mode, selection, score, width, look, placings])

  useLayoutEffect(() => {
    const drawn = isPlaying && passage && width > 0 ? view.current : undefined
    setRepeating(drawn ? passageLines(drawn, getEditor()) : [])
  }, [isPlaying, passage, score, width, look, placings])

  // While the score plays, a line follows the sound across the staff,
  // and while a take is played in, the click. It is placed each frame, and
  // no frame is asked for while neither plays. The page waits for a finger
  // that is drawing an end of the passage over it.
  const isFollowing = isPlaying || isTaking
  useEffect(() => {
    const mark = playheadMark.current
    if (!isFollowing || !mark) return
    let frame = requestAnimationFrame(function follow() {
      const at = takePlayhead() ?? playhead()
      const box = at && view.current?.cursorBox(at)
      mark.hidden = !box
      if (box) {
        place(mark, box, 8)
        if (!isDrawingEnd) mark.scrollIntoView({ block: 'nearest' })
      }
      frame = requestAnimationFrame(follow)
    })
    return () => {
      cancelAnimationFrame(frame)
      mark.hidden = true
    }
  }, [isFollowing, isDrawingEnd])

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
          {repeating.length > 0 && (
            <PassageMarks
              lines={repeating}
              view={view}
              systems={systems}
              onDrawing={setDrawingEnd}
            />
          )}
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
