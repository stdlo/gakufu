import { ScoreView, type Box, type Look } from '@gakufu/render'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EVENT_PLACE } from './editor.ts'
import { isReading, setReading, toNormal } from './modes.ts'
import { drawOverlay, place } from './overlay.ts'
import { isPlaying, playhead } from './playback.ts'
import { takePlayhead } from './playInTake.ts'
import { PrintedScore } from './PrintedScore.tsx'
import { setTurner } from './reading.ts'
import { goToMeasure } from './selection.ts'
import { SCORE_SCALE, useScoreDress, useSettings } from './settings.ts'
import { getEditor, update, useEditor } from './store.ts'
import { TextEntry } from './TextEntry.tsx'
import type { Check } from './toCheck.ts'
import { turnedBack, turnedOn } from './turning.ts'
import { useScorePointer } from './useScorePointer.ts'
import { openText, shownScore } from './verseText.ts'

// How wide the lines of a full sheet are: the sheet's greatest width in
// `score.css`, less its padding. While reading, the music is drawn larger by
// as much as the screen is wider than that, so a line holds what it holds on
// the sheet and is as large as the screen's width allows.
const FULL_LINE = 1036

export function ScoreSurface(props: {
  // A press on a mark for a thing to check.
  onCheck: (check: Check) => void
  // A tap on a side of the page while reading: a turn on, or back.
  onTurn: (direction: 1 | -1) => void
}) {
  // With the words of an open text laid on it, to show what they will do.
  const score = useEditor(shownScore)
  const isTextOpen = useEditor((editor) => openText(editor) !== undefined)
  const selection = useEditor((editor) => editor.selection)
  const cursor = useEditor((editor) => editor.cursor)
  const mode = useEditor((editor) => editor.mode)
  const reading = useEditor(isReading)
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
  // The first measure of the line at the top of the screen, or nothing while
  // the page's own top is there.
  const top = useRef<number>(undefined)
  const wasReading = useRef(reading)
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
      // phone's keyboard, what is worked on stays in sight. While reading,
      // the line at the top of the screen stays there instead.
      const isLower = scroller.clientHeight < height
      height = scroller.clientHeight
      if (!isLower || !overlay.current || isReading(getEditor())) return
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

  // The width is read from the page as it is now: reading gives the page
  // the screen's width in this same pass, before the observer has said so.
  useLayoutEffect(() => {
    const wide = systems.current?.clientWidth ?? 0
    if (wide === 0) return
    const larger = reading ? Math.max(1, wide / FULL_LINE) : 1
    view.current?.update(score, wide, { ...look, scale: look.scale * larger })
  }, [score, width, look, reading])

  useLayoutEffect(() => {
    if (width > 0 && view.current && overlay.current) {
      drawOverlay(
        view.current,
        overlay.current,
        getEditor(),
        !reading,
        pressCheck,
      )
    }
  }, [score, width, look, selection, cursor, mode, checking, reading])

  // How far down the page the view's own coordinates start.
  function viewTop(scroller: HTMLElement, root: HTMLElement): number {
    const above =
      root.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    return above + scroller.scrollTop - scroller.clientTop
  }

  // Brings a line of the score to the top of the screen, drawn before it is
  // there.
  function showFrom(lineTop: number): void {
    const scroller = sheet.current
    const root = systems.current
    if (!scroller || !root) return
    view.current?.drawBetween(lineTop, lineTop + scroller.clientHeight)
    scroller.scrollTop = viewTop(scroller, root) + lineTop
  }

  // While reading, and as reading starts or stops, the line that was at the
  // top of the screen stays there, however the page is laid out anew. As
  // reading stops, that line's first note is selected, so that playing and
  // editing go on from what was being read.
  useLayoutEffect(() => {
    const hasStopped = wasReading.current && !reading
    wasReading.current = reading
    const at = top.current
    if ((!reading && !hasStopped) || at === undefined) return
    const line = view.current?.lines().findLast(({ first }) => first <= at)
    if (line) showFrom(line.top)
    if (hasStopped) update((editor) => goToMeasure(editor, at))
  }, [score, width, look, reading])

  // A key or a button turns the page from what is laid out: nothing is laid
  // out again, and only lines never yet in sight are drawn.
  useEffect(() => {
    setTurner((direction) => {
      const scroller = sheet.current
      const root = systems.current
      const lines = view.current?.lines()
      if (!scroller || !root || !lines) return false
      const above = viewTop(scroller, root)
      const turned = direction === 1 ? turnedOn : turnedBack
      const to = turned(
        lines,
        scroller.scrollTop - above,
        scroller.clientHeight,
      )
      if (to === undefined) return false
      showFrom(to)
      return true
    })
    return () => setTurner(undefined)
  })

  // The line the top of the screen is in, by its first measure. A line that
  // starts a pixel or two under the top is that line, since a browser rounds
  // where it scrolls to.
  function noteTop(): void {
    const scroller = sheet.current
    const root = systems.current
    if (!scroller || !root) return
    const at = scroller.scrollTop - viewTop(scroller, root)
    top.current = view.current?.firstOfLineAt(at + 2)
  }

  // While reading, a tap on either side turns the page, and one in the
  // middle brings the bars back.
  function tapToRead(event: React.MouseEvent<HTMLDivElement>): void {
    const { target, currentTarget, clientX } = event
    if (target instanceof Element && target.closest('button, a')) return
    const { left, width: across } = currentTarget.getBoundingClientRect()
    const third = Math.floor(((clientX - left) / across) * 3)
    if (third === 1) update((editor) => setReading(editor, false))
    else props.onTurn(third < 1 ? -1 : 1)
  }

  useLayoutEffect(() => {
    const isTyping = mode.name === 'lyrics' || mode.name === 'chords'
    const at = isTyping ? selection?.head : undefined
    setTextBox(at && width > 0 ? view.current?.eventBox(at) : undefined)
  }, [mode, selection, score, width, look])

  // While reading, the page turns as the sound leaves the screen: the line
  // that sounds goes to the top, with what follows it under it.
  function turnTo(mark: HTMLElement, box: Box): void {
    const scroller = sheet.current
    if (!scroller) return
    const screen = scroller.getBoundingClientRect()
    const { top: markTop, bottom } = mark.getBoundingClientRect()
    if (markTop >= screen.top && bottom <= screen.bottom) return
    const line = view.current?.lines().findLast((one) => one.top <= box.top)
    if (line) showFrom(line.top)
  }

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
          if (isReading(getEditor())) turnTo(mark, box)
          else mark.scrollIntoView({ block: 'nearest' })
        }
      }
      frame = requestAnimationFrame(follow)
    })
    return () => cancelAnimationFrame(frame)
  }, [])

  const head = selection?.head
  const verse = mode.name === 'lyrics' ? mode.verse : 1

  return (
    <div
      className="sheet"
      ref={sheet}
      onScroll={noteTop}
      onClick={reading ? tapToRead : undefined}
    >
      <div className="page" {...dress}>
        <header className="heading">
          <h2>{title}</h2>
          {composer && <p>{composer}</p>}
        </header>
        <div
          className={mode.name === 'notes' ? 'music entry' : 'music'}
          // While reading, a press on the music is a tap on the page.
          {...(!reading && handlers)}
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
