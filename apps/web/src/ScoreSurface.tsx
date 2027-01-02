import { ScoreView, type Box, type Look, type Writing } from '@gakufu/render'
import { scaleOf } from '@gakufu/render/scale'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { flushSync } from 'react-dom'
import { setAtWork, workMoved } from './atWork.ts'
import type { Held } from './circle/circles.ts'
import { CommandInPlace } from './CommandField.tsx'
import { HoldRing } from './circle/HoldRing.tsx'
import { byApp, EVENT_PLACE, type ModeName } from './editor.ts'
import { startFollowing, type Follower } from './following.ts'
import { isReading, toNormal, untouch } from './modes.ts'
import { drawOverlay, place } from './overlay.ts'
import { setLooker } from './placeInSight.ts'
import { PassageMarks } from './PassageMarks.tsx'
import { passageLines, type PassageLine } from './passageMarks.ts'
import { enlargeByPinch } from './larger.ts'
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
import { goToMeasure, openedAt } from './selection.ts'
import { SCORE_SCALE, useScoreDress, useSettings } from './settings.ts'
import { isFingerTaken } from './stillPage.ts'
import { usePreviewed } from './preview.ts'
import { getEditor, isBrought, update, useEditor } from './store.ts'
import { useSwipe } from './swiping.ts'
import { commandById } from './lookup.ts'
import { placeStarts, StartOpeners } from './StartOpeners.tsx'
import { TextEntry } from './TextEntry.tsx'
import type { Run } from './Tool.tsx'
import type { Issue } from './issues.ts'
import type { Covered } from './windowBox.ts'
import { lastScreen, turnedBack, turnedOn } from './turning.ts'
import { useWindowSize } from './useWindowSize.ts'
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

// How much larger than the size chosen in Options the music is while a measure of
// it is compared with the original page: at most this, and less in a window that is
// lower than this many pixels for each time, where a piano's staves would not fit.
const COMPARED = 1.4
const COMPARED_HEIGHT = 640

// How far the line that follows the sound reaches past the staff, in CSS
// pixels.
const PAST_STAFF = 8

// The marks where nothing repeats: one list, so that an edit then draws the
// surface no second time.
const NOT_REPEATING: PassageLine[] = []

// The modes that nothing comes up for over the page: no keys, and no keyboard.
const KEEPS_ROOM = new Set<ModeName>(['view', 'normal', 'measures'])

// The mark on what is worked on: the selected measure or note, or the cursor.
export const WORKED_ON = '.comparing, .measure, .selected, .cursor'

// How much of the page is under a window or a bar, at its top and at its foot,
// for which it has a scroll padding. Where there is none that is `auto`.
function coveredOf(scroller: HTMLElement): { over: number; under: number } {
  const { scrollPaddingTop, scrollPaddingBottom } = getComputedStyle(scroller)
  return {
    over: Number.parseFloat(scrollPaddingTop) || 0,
    under: Number.parseFloat(scrollPaddingBottom) || 0,
  }
}

const TITLE = commandById('title')
const COMPOSER = commandById('composer')

export function ScoreSurface(props: {
  run: Run
  // A press on the mark of an issue.
  onIssue: (issue: Issue) => void
  // Whether the place the page is left at is kept, and opened at again, as
  // for a score of the library.
  keepsPlace: boolean
  // How much of the page's height is under a window that floats over it.
  covered: Covered | undefined
  // Given while a finger that rests on the music opens the circle of choices
  // for what it is on. A finger then moves the note that is selected, too.
  onHold: ((held: Held | undefined) => void) | undefined
  // Given what a right click is on.
  onRightClick: (held: Held) => void
  // A tap on a side of the page while reading: a turn on, or back.
  onTurn: (direction: 1 | -1) => void
  // A tap in its middle while reading: the bars go, or come back.
  onFullScreen: () => void
  // A finger drawn sideways across the page while reading: on to the next
  // score of a list, or back.
  onSwipe: (direction: 1 | -1) => void
}) {
  // With the words of an open text laid on it, or with what is looked at in a
  // menu, to show what they will do.
  const kept = useEditor(shownScore)
  const score = usePreviewed() ?? kept
  const isTextOpen = useEditor((editor) => openText(editor) !== undefined)
  const selection = useEditor((editor) => editor.selection)
  const cursor = useEditor((editor) => editor.cursor)
  const mode = useEditor((editor) => editor.mode)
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
  const { top: coveredTop = 0, bottom: coveredFoot = 0 } = props.covered ?? {}
  const isPlaying = usePlaying()
  const isTaking = useTakeUnderWay()
  const sheet = useRef<HTMLDivElement>(null)
  const systems = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const starts = useRef<HTMLDivElement>(null)
  const textUnder = useRef<HTMLParagraphElement>(null)
  const playheadMark = useRef<HTMLDivElement>(null)
  const view = useRef<ScoreView>(undefined)
  // The first measure of the line at the top of the screen, or nothing while
  // the page's own top is there.
  const top = useRef<number>(undefined)
  // Where the score was left, until the page is brought there.
  const [leftAtOpening] = useState(() =>
    props.keepsPlace ? leftAt(id) : undefined,
  )
  const opensAt = useRef(leftAtOpening)
  const wasReading = useRef(reading)
  // On a phone or a tablet the page is laid out as for reading all the time,
  // so that the bars come and go with nothing drawn anew.
  const [isAlwaysFull] = useState(isHandheld)
  const isFull = reading || isAlwaysFull
  const pointer = usePointer()
  // How far down the window the music was as the bars were about to change
  // from one pointer's to the other's.
  const heldAt = useRef<number>(undefined)
  // Whether the page stays where it is until the next key or press, since the
  // last one only went to another mode: what goes with the mode, as the
  // fingering of both hands does, may take room from the page a moment later.
  const isStill = useRef(false)
  // Whether the last press was of a finger on the page, which has in sight what
  // it is on.
  const isOnPage = useRef(false)
  useEffect(() => {
    const letGo = () => {
      isStill.current = false
      isOnPage.current = false
    }
    const options = { capture: true }
    window.addEventListener('keydown', letGo, options)
    window.addEventListener('pointerdown', letGo, options)
    return () => {
      window.removeEventListener('keydown', letGo, options)
      window.removeEventListener('pointerdown', letGo, options)
    }
  }, [])
  const swipeHandlers = useSwipe(props.onSwipe)
  const [width, setWidth] = useState(0)
  const [height, setHeight] = useState(0)
  // What keeps the sound in sight, while there is one to follow.
  const follower = useRef<Follower>(undefined)
  const settings = useSettings()
  const dress = useScoreDress()
  const chosenLook = useMemo(
    (): Look => ({
      scale: SCORE_SCALE[settings.scoreSize],
      smallest: SMALLEST,
      measureNumbers: settings.measureNumbers === 'shown',
      octaveMarks: settings.octaveMarks === 'shown',
    }),
    [settings.scoreSize, settings.measureNumbers, settings.octaveMarks],
  )
  // Beside the page that it is compared with, the music is larger, and its lines
  // break where they are full and not where the page's do.
  const fits = useWindowSize().height / COMPARED_HEIGHT
  const larger = Math.min(COMPARED, Math.max(1, fits))
  const isComparing = useEditor((editor) => editor.comparing === 'on')
  const look = useMemo(
    (): Look =>
      isComparing
        ? { ...chosenLook, scale: chosenLook.scale * larger, smallest: 1 }
        : chosenLook,
    [isComparing, chosenLook, larger],
  )
  // Where notes are being written, so that what is there stays where it is.
  const isWriting = mode.name === 'notes'
  const last = selection?.head.measure ?? cursor.measure
  const next = cursor.measure
  const writing = useMemo(
    (): Writing | undefined => (isWriting ? { last, next } : undefined),
    [isWriting, last, next],
  )
  const title = useEditor((editor) => editor.score.title)
  const composer = useEditor((editor) => editor.score.composer)
  const { ghost, passing, holding, handlers, askAtPointer } = useScorePointer(
    { view, systems },
    props.onHold,
    props.onRightClick,
  )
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
      placeStarts(created, starts.current, editor.score)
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
      if (isStill.current) return
      const isIdle = follower.current === undefined && !isFingerTaken()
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
    const size = { ...look, scale: look.scale * larger }
    view.current?.update(score, wide, size, writing)
  }, [score, width, look, isFull, writing])

  // A score that another device's change was put in leaves the page where the
  // reader has it, which may be far from what is selected. So does a page laid
  // out anew while the score plays: what sounds is kept in sight then. Going
  // from mode to mode with keys or a mouse, and what is begun or ended in a
  // mode at one place, as selecting is, move nothing on the screen. By touch
  // neither does what a finger selects on the page, nor going on from viewing to
  // changing it and back, whatever row that has at the foot. Nor does it move
  // under a finger that is changing what is there.
  const drawn = useRef({
    score,
    kept,
    width,
    look,
    issue,
    mode,
    selection,
    cursor,
  })
  useLayoutEffect(() => {
    const before = drawn.current
    drawn.current = {
      score,
      kept,
      width,
      look,
      issue,
      mode,
      selection,
      cursor,
    }
    // What is only looked at, in a menu or on the Find line, moves no page.
    const isLookedAt = before.score !== score && before.kept === kept
    const isSamePlace =
      before.selection?.head === selection?.head && before.cursor === cursor
    const keepsRoom = [before.mode, mode].every(({ name }) =>
      KEEPS_ROOM.has(name),
    )
    const staysThere =
      before.score === score &&
      before.issue === issue &&
      ((isOnPage.current && keepsRoom) ||
        (before.mode.name === mode.name
          ? isSamePlace
          : pressedBy() === 'keys' || keepsRoom))
    // The verses' text takes so much room that its note may be under it.
    const isPassing =
      staysThere &&
      (before.mode !== mode || before.selection !== selection) &&
      openText(getEditor()) === undefined
    if (isPassing) isStill.current = true
    const isBroughtNow = before.score !== score && isBrought(score)
    const isLaidOutAnew = before.width !== width || before.look !== look
    const isSoundKept = isLaidOutAnew && follower.current !== undefined
    if (width > 0 && view.current && overlay.current) {
      const isBarely = keepsRoom && pressedBy() === 'touch'
      overlay.current.toggleAttribute('data-barely', isBarely)
      drawOverlay(
        view.current,
        overlay.current,
        getEditor(),
        !reading &&
          !isBroughtNow &&
          !isLookedAt &&
          !isSoundKept &&
          !isFingerTaken() &&
          (isLaidOutAnew || !staysThere),
        pressIssue,
      )
      workMoved()
    }
  }, [score, kept, width, look, selection, cursor, mode, issue, reading])

  useEffect(
    () =>
      setAtWork(() => {
        const mark = follower.current
          ? playheadMark.current
          : overlay.current?.querySelector(WORKED_ON)
        const box = mark?.checkVisibility() && mark.getBoundingClientRect()
        const root = systems.current
        const lines = view.current?.lines() ?? []
        const highest = Math.max(0, ...lines.map((l) => l.bottom - l.top))
        return {
          box: box || undefined,
          line: root ? highest * scaleOf(root) : 0,
        }
      }),
    [],
  )

  // What is worked on comes out from under a window that opens over it, or that
  // is put or grows there. What the reader has scrolled
  // away from stays where it is, and so does all of it while the score plays:
  // what sounds is kept in sight then.
  useEffect(() => {
    const scroller = sheet.current
    const mark = overlay.current?.querySelector(WORKED_ON)
    if (coveredTop === 0 && coveredFoot === 0) return
    if (follower.current || isStill.current || !scroller || !mark) return
    const { top, bottom } = mark.getBoundingClientRect()
    const screen = scroller.getBoundingClientRect()
    if (bottom > screen.top && top < screen.bottom) {
      mark.scrollIntoView({ block: 'nearest' })
      workMoved()
    }
  }, [coveredTop, coveredFoot, pointer])

  useEffect(
    () =>
      sheet.current ? enlargeByPinch(sheet.current, isFingerTaken) : undefined,
    [],
  )

  // How far down the page something on it starts, as far as the page has to be
  // scrolled to it: the score's lines, whose own coordinates start there, or
  // the text under them.
  function viewTop(scroller: HTMLElement, root: HTMLElement): number {
    const above =
      root.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    return above + scroller.scrollTop - scroller.clientTop
  }

  // The lines laid out so far and where the page ends, with the text under the
  // last, as a turn goes by them: by how far the page is scrolled for each to
  // start at the top of what is seen of it.
  function turnedLines(
    scroller: HTMLElement,
    root: HTMLElement,
    drawn: ScoreView,
  ) {
    const { over, under: covered } = coveredOf(scroller)
    const above = viewTop(scroller, root) - over
    const scale = scaleOf(root)
    const seen = scroller.clientHeight - over - covered
    const lines = drawn.lines().map(({ top, bottom }) => ({
      top: above + top * scale,
      bottom: above + bottom * scale,
    }))
    const under = textUnder.current
    const end = under
      ? viewTop(scroller, under) - over + under.offsetHeight * scale
      : (lines.at(-1)?.bottom ?? 0)
    return { lines, end, above, scale, seen }
  }

  // Brings the last screen of a score up whose lines are all laid out.
  function showLastScreen(): void {
    const scroller = sheet.current
    const root = systems.current
    if (!scroller || !root || !view.current) return
    const { lines, end, above, scale, seen } = turnedLines(
      scroller,
      root,
      view.current,
    )
    showFrom((lastScreen(lines, seen, end) - above) / scale)
  }

  // Brings a line of the score to the top of the screen, or of what a window or a
  // bar leaves of it, drawn before it is there.
  function showFrom(lineTop: number): void {
    const scroller = sheet.current
    const root = systems.current
    if (!scroller || !root) return
    view.current?.drawBetween(lineTop, lineTop + scroller.clientHeight)
    const { over } = coveredOf(scroller)
    const top = viewTop(scroller, root) + lineTop * scaleOf(root)
    scroller.scrollTop = top - over
  }

  // What of the score is on the screen, down its own lines: all but what is
  // under a window or a bar over the page, for which the page has a scroll
  // padding.
  function screen(): { top: number; bottom: number } {
    const scroller = sheet.current
    const root = systems.current
    if (!scroller || !root) return { top: 0, bottom: 0 }
    const { scrollTop, clientHeight } = scroller
    const { over, under } = coveredOf(scroller)
    const scale = scaleOf(root)
    const top = scrollTop - viewTop(scroller, root)
    return {
      top: (top + over) / scale,
      bottom: (top + clientHeight - under) / scale,
    }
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

  // The page opens where it was left as soon as it has a width to be laid out
  // for. While viewing, its first line there has the selection, which would
  // else bring the page's top back. A score that opens to be written is at its
  // start.
  useLayoutEffect(() => {
    const at = opensAt.current
    const drawn = view.current
    if (at === undefined || !drawn || !systems.current?.clientWidth) return
    opensAt.current = undefined
    if (getEditor().mode.name !== 'view') return
    const last = score.measures.length - 1
    const line = drawn.lineWith(at === 'end' ? last : Math.min(at, last))
    if (at === 'end') showLastScreen()
    else if (line) showFrom(line.top)
    noteTop()
    const measure = top.current
    if (!reading && measure !== undefined) {
      update((editor) => openedAt(editor, measure))
    }
  }, [score, width, reading])

  // While reading, and as reading starts or stops, the line that was at the
  // top of the screen stays there, however the page is laid out anew. As
  // reading stops, that line's first note is selected, so that playing and
  // editing go on from what was being read. Where the page is laid out as for
  // reading all the time, starting to read moves nothing.
  useLayoutEffect(() => {
    const hasStopped = wasReading.current && !reading
    const hasStarted = !wasReading.current && reading
    wasReading.current = reading
    const at = top.current
    if ((!reading && !hasStopped) || at === undefined) return
    if (hasStarted && isAlwaysFull) return
    const line = view.current?.lineWith(Math.min(at, score.measures.length - 1))
    if (line) showFrom(line.top)
    if (hasStopped) update((editor) => byApp(goToMeasure(editor, at)))
  }, [score, width, look, reading, isAlwaysFull])

  useEffect(() => {
    if (!props.keepsPlace) return
    // One that is left before it was drawn is where it was.
    const keep = () => keepPlace(id, opensAt.current ?? top.current)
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
    const turn = (direction: 1 | -1): boolean => {
      const scroller = sheet.current
      const root = systems.current
      if (!scroller || !root || !view.current) return false
      view.current.layOutAroundScreen()
      const { lines, end, above, scale, seen } = turnedLines(
        scroller,
        root,
        view.current,
      )
      const { scrollTop } = scroller
      const to =
        direction === 1
          ? turnedOn(lines, scrollTop, seen, end)
          : turnedBack(lines, scrollTop, seen)
      if (to === undefined) return false
      showFrom((to - above) / scale)
      return true
    }
    setTurner({ turn, topMeasure: () => top.current })
    return () => setTurner(undefined)
  })

  // A mode begins at the first line that is whole on the screen, where what the
  // editor is at is not on it.
  useEffect(() => {
    setLooker((editor) => {
      const drawn = view.current
      if (!drawn) return undefined
      const { top, bottom } = screen()
      const head = editor.selection?.head
      const at = head
        ? drawn.eventBox(head, true)
        : drawn.cursorBox(editor.cursor, true)
      if (at && at.top + at.height > top && at.top < bottom) return undefined
      const lines = drawn.lines()
      const whole = lines.find(
        (line) => line.top >= top && line.bottom <= bottom,
      )
      return (whole ?? lines.find((line) => line.bottom > top))?.first
    })
    return () => setLooker(undefined)
  })

  // The line the top of the screen is in, by its first measure. A line that
  // starts a pixel or two under the top is that line, since a browser rounds
  // where it scrolls to.
  function noteTop(): void {
    const scroller = sheet.current
    const root = systems.current
    if (!scroller || !root) return
    // The page's margins are room for what floats over it only at its top.
    scroller.toggleAttribute('data-scrolled', scroller.scrollTop > 0)
    const { top: at } = screen()
    top.current = view.current
      ?.lines()
      .findLast((line) => line.top <= at + 2)?.first
  }

  // While viewing, a tap on the page round the music lets go of what is picked. A
  // tap on the music goes no further than the music.
  function tapToLetGo(): void {
    if (pressedBy() === 'touch') update(untouch)
  }

  // While reading, a tap on either side turns the page, and one in the
  // middle takes the bars away or brings them back.
  function tapToRead(event: React.MouseEvent<HTMLDivElement>): void {
    const { target, currentTarget, clientX } = event
    if (target instanceof Element && target.closest('button, a')) return
    const { left, width: across } = currentTarget.getBoundingClientRect()
    const third = Math.floor(((clientX - left) / across) * 3)
    if (third === 1) props.onFullScreen()
    else props.onTurn(third < 1 ? -1 : 1)
  }

  useLayoutEffect(() => {
    if (view.current && width > 0) {
      placeStarts(view.current, starts.current, score)
    }
  }, [mode, score, width, look])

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
  }, [width, height, look, coveredTop, coveredFoot])
  useEffect(() => {
    const mark = playheadMark.current
    if (!isFollowing || !mark) return
    let frame = requestAnimationFrame(function follow() {
      const at = takePlayhead() ?? playhead()
      if (at && !isDrawingEnd) follower.current?.follow(at.measure)
      const box = at && view.current?.soundBox(at)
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
        // A window goes out of its way in the frame that has the line there.
        flushSync(workMoved)
      }
      frame = requestAnimationFrame(follow)
    })
    return () => {
      cancelAnimationFrame(frame)
      mark.hidden = true
    }
  }, [isFollowing, isDrawingEnd])

  const covering: CSSProperties & Record<`--covered-${string}`, string> = {
    '--covered-top': `${coveredTop}px`,
    '--covered-foot': `${coveredFoot}px`,
  }
  const head = selection?.head
  const verse = mode.name === 'lyrics' ? mode.verse : 1

  return (
    <>
      <div
        className={isFull ? 'sheet full' : 'sheet'}
        ref={sheet}
        data-read={reading || undefined}
        style={covering}
        onScroll={noteTop}
        onPointerDown={({ pointerType }) => {
          isOnPage.current = pointerType !== 'mouse'
        }}
        onClick={reading ? tapToRead : tapToLetGo}
        onContextMenu={askAtPointer}
        {...(reading && swipeHandlers)}
      >
        <div className="page" {...dress}>
          <header className="heading">
            <h2>
              <CommandInPlace command={TITLE} run={props.run}>
                {title}
              </CommandInPlace>
            </h2>
            {composer && (
              <p>
                <CommandInPlace command={COMPOSER} run={props.run}>
                  {composer}
                </CommandInPlace>
              </p>
            )}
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
            {mode.name !== 'view' && (
              <StartOpeners score={score} openers={starts} />
            )}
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
                  isStill={isStill}
                  onDone={() => update(toNormal)}
                />
              )}
          </div>
          <PrintedScore score={score} look={chosenLook} />
          {score.textBelow && (
            <p className="page-text" ref={textUnder}>
              {score.textBelow}
            </p>
          )}
        </div>
      </div>
      <div className="passing-name" ref={passing} hidden />
      <HoldRing ref={holding} />
    </>
  )
}
