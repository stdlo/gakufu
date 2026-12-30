import { ScoreView, type Box, type Look } from '@gakufu/render'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EVENT_PLACE } from './editor.ts'
import { startFollowing, type Follower } from './following.ts'
import { isReading, setReading, toNormal } from './modes.ts'
import { drawOverlay, place } from './overlay.ts'
import { PassageMarks } from './PassageMarks.tsx'
import { passageLines, type PassageLine } from './passageMarks.ts'
import { keepPlace, leftAt } from './places.ts'
import { playhead, usePlaying } from './playback.ts'
import {
  isHandheld,
  onPointerChange,
  pressedBy,
  usePointer,
} from './pointer.ts'
import { takePlayhead, useTakeUnderWay } from './playInTake.ts'
import { PrintedScore } from './PrintedScore.tsx'
import { setTurner } from './reading.ts'
import { goToMeasure } from './selection.ts'
import { SCORE_SCALE, useScoreDress, useSettings } from './settings.ts'
import { getEditor, isBrought, update, useEditor } from './store.ts'
import { TextEntry } from './TextEntry.tsx'
import type { Issue } from './issues.ts'
import { turnedBack, turnedOn } from './turning.ts'
import { useScorePointer } from './useScorePointer.ts'
import { openText, shownScore } from './verseText.ts'

// How wide the lines of a full sheet are: the sheet's greatest width in
// `score.css`, less its padding. While reading, the music is drawn larger by
// as much as the screen is wider than that, so a line holds what it holds on
// the sheet and is as large as the screen's width allows.
const FULL_LINE = 1036

// The smallest the music is drawn on a screen, as a share of the size chosen in
// Options, for a line to hold the measures that the score says it holds: a
// staff is then as high as in a pocket score on a phone held as a book is.
const SMALLEST = 2 / 3

// How far a finger goes sideways, in CSS pixels, and how much further than
// up or down, to go to another score of a list and not turn the page.
const SWIPE = 60
const SWIPE_SLANT = 2

// How far the line that follows the sound reaches past the staff, in CSS
// pixels.
const PAST_STAFF = 8

// The marks where nothing repeats: one list, so that an edit then draws the
// surface no second time.
const NOT_REPEATING: PassageLine[] = []

export function ScoreSurface(props: {
  // A press on the mark of an issue.
  onIssue: (issue: Issue) => void
  // Whether the place the page is left at is kept, and opened at again, as
  // for a score read in a list.
  keepsPlace: boolean
  // Whether the foot of the page is under a panel that lies over it.
  isFootCovered: boolean
  // A tap on a side of the page while reading: a turn on, or back.
  onTurn: (direction: 1 | -1) => void
  // A finger drawn sideways across the page while reading: on to the next
  // score of a list, or back.
  onSwipe: (direction: 1 | -1) => void
}) {
  // With the words of an open text laid on it, to show what they will do.
  const score = useEditor(shownScore)
  const isTextOpen = useEditor((editor) => openText(editor) !== undefined)
  const selection = useEditor((editor) => editor.selection)
  const cursor = useEditor((editor) => editor.cursor)
  const mode = useEditor((editor) => editor.mode)
  const isViewing = mode.name === 'view'
  const reading = useEditor(isReading)
  const id = useEditor((editor) => editor.score.id)
  const issue = useEditor((editor) => editor.issue)
  const passage = useEditor((editor) => editor.passage)
  // The marks call what is given now, though they were made before.
  const onIssue = useRef(props.onIssue)
  useEffect(() => {
    onIssue.current = props.onIssue
  })
  const pressIssue = (issue: Issue) => onIssue.current(issue)
  const isPlaying = usePlaying()
  const isTaking = useTakeUnderWay()
  const sheet = useRef<HTMLDivElement>(null)
  const systems = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const textUnder = useRef<HTMLParagraphElement>(null)
  const playheadMark = useRef<HTMLDivElement>(null)
  const view = useRef<ScoreView>(undefined)
  // The first measure of the line at the top of the screen, or nothing while
  // the page's own top is there. It starts where the score was left.
  const [leftAtOpening] = useState(() =>
    props.keepsPlace ? leftAt(id) : undefined,
  )
  const top = useRef(leftAtOpening)
  const wasReading = useRef(reading)
  // On a phone or a tablet the page is laid out as for reading all the time,
  // so that the bars come and go with nothing drawn anew.
  const [isAlwaysFull] = useState(isHandheld)
  const isFull = reading || isAlwaysFull
  const pointer = usePointer()
  // How far down the window the music was as the bars were about to change
  // from one pointer's to the other's.
  const heldAt = useRef<number>(undefined)
  const swipe = useRef<{ pointerId: number; x: number; y: number }>(undefined)
  const [width, setWidth] = useState(0)
  const [height, setHeight] = useState(0)
  // What keeps the sound in sight, while there is one to follow.
  const follower = useRef<Follower>(undefined)
  const settings = useSettings()
  const dress = useScoreDress()
  const look = useMemo(
    (): Look => ({
      scale: SCORE_SCALE[settings.scoreSize],
      smallest: SMALLEST,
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
  const [repeating, setRepeating] = useState(NOT_REPEATING)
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
        drawOverlay(created, overlay.current, editor, false, pressIssue)
      }
      const { name } = editor.mode
      if (name === 'lyrics' || name === 'chords' || editor.passage) {
        setPlacings((count) => count + 1)
      }
    })
    view.current = created
    let lastHeight = scroller.clientHeight
    const observer = new ResizeObserver(() => {
      setWidth(root.clientWidth)
      setHeight(scroller.clientHeight)
      // Where something else takes room from the score, such as a panel or a
      // phone's keyboard, what is worked on stays in sight, or what sounds
      // where the score plays. While reading, the line at the top of the
      // screen stays there instead.
      const isLower = scroller.clientHeight < lastHeight
      lastHeight = scroller.clientHeight
      if (!isLower || !overlay.current || isReading(getEditor())) return
      const isIdle = follower.current === undefined
      drawOverlay(created, overlay.current, getEditor(), isIdle, pressIssue)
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
    const larger = isFull ? Math.max(1, wide / FULL_LINE) : 1
    view.current?.update(score, wide, { ...look, scale: look.scale * larger })
  }, [score, width, look, isFull])

  // A score that another device's change was put in leaves the page where the
  // reader has it, which may be far from what is selected. So does a page laid
  // out anew while the score plays: what sounds is kept in sight then.
  const drawn = useRef({ score, width, look })
  useLayoutEffect(() => {
    const before = drawn.current
    drawn.current = { score, width, look }
    const isBroughtNow = before.score !== score && isBrought(score)
    const isLaidOutAnew = before.width !== width || before.look !== look
    const isSoundKept = isLaidOutAnew && follower.current !== undefined
    if (width > 0 && view.current && overlay.current) {
      drawOverlay(
        view.current,
        overlay.current,
        getEditor(),
        !reading && !isBroughtNow && !isSoundKept,
        pressIssue,
      )
    }
  }, [score, width, look, selection, cursor, mode, issue, reading])

  // What is worked on comes out from under a panel that opens over it, and that
  // is higher once a finger can put notes on it. What the reader has scrolled
  // away from stays where it is, and so does all of it while the score plays:
  // what sounds is kept in sight then.
  useEffect(() => {
    const scroller = sheet.current
    const mark = overlay.current?.querySelector('.measure, .selected, .cursor')
    if (!props.isFootCovered || follower.current || !scroller || !mark) return
    const { top, bottom } = mark.getBoundingClientRect()
    const screen = scroller.getBoundingClientRect()
    if (bottom > screen.top && top < screen.bottom) {
      mark.scrollIntoView({ block: 'nearest' })
    }
  }, [props.isFootCovered, isViewing, pointer])

  // How far down the page something on it starts: the score's lines, whose own
  // coordinates start there, or the text under them.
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

  // What of the score is on the screen, down its own lines: all but what is
  // under a panel or a bar over the page's foot, for which `hands.css` and
  // `bars.css` give the page a padding, as a share of its height or in pixels.
  function screen(): { top: number; bottom: number } {
    const scroller = sheet.current
    const root = systems.current
    if (!scroller || !root) return { top: 0, bottom: 0 }
    const { scrollTop, clientHeight } = scroller
    const { scrollPaddingBottom } = getComputedStyle(scroller)
    const padding =
      scrollPaddingBottom === 'auto'
        ? 0
        : Number.parseFloat(scrollPaddingBottom)
    const covered = scrollPaddingBottom.endsWith('%')
      ? (clientHeight * padding) / 100
      : padding
    const top = scrollTop - viewTop(scroller, root)
    return { top, bottom: top + clientHeight - covered }
  }

  // The bars a mouse has are over the page and a finger's under it. The music
  // stays where it is on the screen as one gives way to the other, by as much
  // scrolling as there is, and by room over the page for the rest.
  useEffect(
    () =>
      onPointerChange(() => {
        heldAt.current = systems.current?.getBoundingClientRect().top
      }),
    [],
  )
  useLayoutEffect(() => {
    const scroller = sheet.current
    const root = systems.current
    if (!scroller || !root || heldAt.current === undefined) return
    const at = heldAt.current
    heldAt.current = undefined
    scroller.style.removeProperty('--held')
    scroller.scrollTop += root.getBoundingClientRect().top - at
    const short = at - root.getBoundingClientRect().top
    if (short > 0) scroller.style.setProperty('--held', `${short}px`)
  }, [pointer])

  // While reading, and as reading starts or stops, the line that was at the
  // top of the screen stays there, however the page is laid out anew. As
  // reading stops, that line's first note is selected, so that playing and
  // editing go on from what was being read.
  useLayoutEffect(() => {
    const hasStopped = wasReading.current && !reading
    wasReading.current = reading
    const at = top.current
    if ((!reading && !hasStopped) || at === undefined) return
    const line = view.current?.lineWith(Math.min(at, score.measures.length - 1))
    if (line) showFrom(line.top)
    if (hasStopped) update((editor) => goToMeasure(editor, at))
  }, [score, width, look, reading])

  useEffect(() => {
    if (!props.keepsPlace) return
    const keep = () => keepPlace(id, top.current)
    // A tab that is put away may be reloaded when it is come back to.
    window.addEventListener('pagehide', keep)
    return () => {
      window.removeEventListener('pagehide', keep)
      keep()
    }
  }, [id, props.keepsPlace])

  // A key or a button turns the page from what is laid out: only the lines a
  // turn may bring up are laid out where they are not yet, and only those
  // never yet in sight are drawn.
  useEffect(() => {
    setTurner((direction) => {
      const scroller = sheet.current
      const root = systems.current
      if (!scroller || !root || !view.current) return false
      view.current.layOutAroundScreen()
      // The lines are counted from the page's top, where the title is.
      const above = viewTop(scroller, root)
      const lines = view.current.lines().map(({ top, bottom }) => ({
        top: above + top,
        bottom: above + bottom,
      }))
      const { scrollTop, clientHeight } = scroller
      const under = textUnder.current
      const end = under
        ? viewTop(scroller, under) + under.offsetHeight
        : (lines.at(-1)?.bottom ?? 0)
      const to =
        direction === 1
          ? turnedOn(lines, scrollTop, clientHeight, end)
          : turnedBack(lines, scrollTop, clientHeight)
      if (to === undefined) return false
      showFrom(to - above)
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
    top.current = view.current
      ?.lines()
      .findLast((line) => line.top <= at + 2)?.first
  }

  // While viewing, a tap on the page round the music puts the bars away. A tap
  // on the music goes no further than the music.
  function tapToHide(): void {
    if (mode.name !== 'view' || pressedBy() !== 'touch') return
    update((editor) => setReading(editor, true))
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

  function endSwipe(event: React.PointerEvent): void {
    const from = swipe.current
    swipe.current = undefined
    if (from?.pointerId !== event.pointerId) return
    const across = event.clientX - from.x
    const along = event.clientY - from.y
    const isSideways =
      Math.abs(across) >= SWIPE &&
      Math.abs(across) > SWIPE_SLANT * Math.abs(along)
    // As a page is turned: drawn to the left, it goes on.
    if (isSideways) props.onSwipe(across < 0 ? 1 : -1)
  }

  const swipeHandlers = {
    onPointerDown: (event: React.PointerEvent) => {
      const isFinger = event.pointerType !== 'mouse' && event.isPrimary
      swipe.current = isFinger
        ? { pointerId: event.pointerId, x: event.clientX, y: event.clientY }
        : undefined
    },
    onPointerUp: endSwipe,
    onPointerCancel: () => {
      swipe.current = undefined
    },
  }

  useLayoutEffect(() => {
    const isTyping = mode.name === 'lyrics' || mode.name === 'chords'
    const at = isTyping ? selection?.head : undefined
    setTextBox(at && width > 0 ? view.current?.eventBox(at) : undefined)
  }, [mode, selection, score, width, look, placings])

  useLayoutEffect(() => {
    const drawn = isPlaying && passage && width > 0 ? view.current : undefined
    setRepeating(drawn ? passageLines(drawn, getEditor()) : NOT_REPEATING)
  }, [isPlaying, passage, score, width, look, placings])

  // A passage that starts to repeat has its first line brought to the top
  // unless all of it is in sight. Where it fits the screen the page then stays
  // there, also as an end of it is drawn along the music.
  const isRepeating = isPlaying && passage !== undefined
  useEffect(() => {
    const starting = getEditor().passage
    if (!isRepeating || !starting) return
    const first = view.current?.lineWith(starting.first)
    const last = view.current?.lineWith(starting.last)
    if (!first || !last) return
    const { top, bottom } = screen()
    if (first.top < top || last.bottom > bottom) showFrom(first.top)
  }, [isRepeating])

  // While the score plays, a line follows the sound across the staff,
  // and while a take is played in, the click. It is placed each frame, and
  // no frame is asked for while neither plays. The page waits for a finger
  // that is drawing an end of the passage over it.
  const isFollowing = isPlaying || isTaking
  useEffect(() => {
    if (!isFollowing || !sheet.current) return
    const started = startFollowing({
      scroller: sheet.current,
      screen,
      lineWith: (measure) => view.current?.lineWith(measure),
      showFrom,
    })
    follower.current = started
    return () => {
      started.stop()
      follower.current = undefined
    }
  }, [isFollowing])
  useEffect(() => {
    follower.current?.lookAgain()
  }, [width, height, look, props.isFootCovered])
  useEffect(() => {
    const mark = playheadMark.current
    if (!isFollowing || !mark) return
    let frame = requestAnimationFrame(function follow() {
      const at = takePlayhead() ?? playhead()
      if (at && !isDrawingEnd) follower.current?.follow(at.measure)
      const box = at && view.current?.cursorBox(at)
      mark.hidden = !box
      if (box) {
        const { left, top, height: high } = box
        place(mark, {
          left,
          top: top - PAST_STAFF,
          width: 0,
          height: high + 2 * PAST_STAFF,
        })
        if (!isDrawingEnd) follower.current?.followZoomed(mark)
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
    <div
      className={isFull ? 'sheet full' : 'sheet'}
      ref={sheet}
      onScroll={noteTop}
      onClick={reading ? tapToRead : tapToHide}
      {...(reading && swipeHandlers)}
    >
      <div className="page" {...dress}>
        <header className="heading">
          <h2>{title}</h2>
          {composer && <p>{composer}</p>}
        </header>
        {score.textAbove && <p className="page-text">{score.textAbove}</p>}
        <div
          className={mode.name === 'notes' ? 'music entry' : 'music'}
          // While reading, a press on the music is a tap on the page.
          {...(!reading && handlers)}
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
        {score.textBelow && (
          <p className="page-text" ref={textUnder}>
            {score.textBelow}
          </p>
        )}
      </div>
    </div>
  )
}
