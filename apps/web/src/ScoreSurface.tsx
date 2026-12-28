import {
  cursorAt,
  eventAt,
  nextEvent,
  previousEvent,
  setChordSymbol,
  setLyric,
  type EventRef,
} from '@gakufu/core'
import { ScoreView, type Box, type Hit, type Look } from '@gakufu/render'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  apply,
  select,
  selectMeasure,
  selected,
  type Editor,
} from './editor.ts'
import { placeNote } from './entry.ts'
import { isPlaying, playhead } from './playback.ts'
import { takePrintRequest } from './print.ts'
import { SCORE_SCALE, useSettings } from './settings.ts'
import { getSource, unsureMeasures, useSource } from './source.ts'
import { getEditor, update, useEditor } from './store.ts'

export type TextKind = 'lyrics' | 'chord'

// A place on the screen, as a mouse or pointer event gives it.
type Point = { clientX: number; clientY: number }

// A finger on the score, from when it comes down.
type Touch = { x: number; y: number; isSelecting: boolean }

// The narrowest a line is printed, in CSS pixels: what an A4 page has
// between its margins.
const PAPER_WIDTH = 700

// How far, in CSS pixels, a finger goes sideways before it is selecting
// notes and not tapping one.
const DRAG_START = 10
// Two taps this near each other, in milliseconds and CSS pixels, are a
// double tap.
const DOUBLE_TAP_MS = 350
const DOUBLE_TAP_REACH = 30

function place(element: HTMLElement, box: Box, pad = 0): void {
  element.style.left = `${box.left - pad}px`
  element.style.top = `${box.top - pad}px`
  element.style.width = `${box.width + 2 * pad}px`
  element.style.height = `${box.height + 2 * pad}px`
}

function marker(className: string, box: Box, pad = 0): HTMLDivElement {
  const element = document.createElement('div')
  element.className = className
  place(element, box, pad)
  return element
}

// Lays the selection and the entry cursor over the drawn score. The
// notation itself is not touched, so moving through a score draws
// nothing but these boxes.
function drawOverlay(
  view: ScoreView,
  overlay: HTMLElement,
  editor: Editor,
  reveal: boolean,
): void {
  const marks: HTMLElement[] = []
  const head = editor.selection?.head
  let focus: HTMLElement | undefined
  for (const ref of selected(editor)) {
    const isHead = ref.measure === head?.measure && ref.event === head.event
    const box = view.eventBox(ref, !isHead)
    if (!box) continue
    const mark = marker('selected', box, 3)
    if (isHead) focus = mark
    marks.push(mark)
  }
  if (editor.mode === 'entry') {
    const box = view.cursorBox(editor.cursor)
    if (box) {
      focus = marker('cursor', box, 6)
      marks.push(focus)
    }
  }
  const source = getSource()
  for (const measure of source ? unsureMeasures(editor.score, source) : []) {
    const box = view.measureBox({ part: 0, staff: 0, measure }, true)
    if (box) marks.push(marker('unsure', box, 4))
  }
  overlay.replaceChildren(...marks)
  if (reveal) focus?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

// The event a pointer is on: in entry mode the nearest one in the voice
// being written, and otherwise the nearest one in any voice.
function refAt(hit: Hit, entryVoice: number | undefined): EventRef | undefined {
  const found = hit.events
    .map((nearest, voice) => nearest && { ...nearest, voice })
    .filter((nearest) => nearest !== undefined)
    .filter(
      (nearest) => entryVoice === undefined || nearest.voice === entryVoice,
    )
    .toSorted((a, b) => a.distance - b.distance)[0]
  if (!found) return undefined
  const { part, staff, measure } = hit
  return { part, staff, measure, voice: found.voice, event: found.event }
}

export function ScoreSurface(props: {
  text: TextKind | undefined
  onTextDone: () => void
}) {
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
  // Where the lyric or chord symbol box goes: the selected note's place,
  // read after the score is drawn.
  const [textBox, setTextBox] = useState<Box>()
  // The verse being typed, kept while the box moves from note to note.
  const [verse, setVerse] = useState(1)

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

  // Every line is drawn for printing, and on a screen narrower than paper
  // the lines are made as long as paper is wide.
  useEffect(() => {
    const layOut = (lineWidth: number) => {
      if (width > 0) view.current?.update(score, lineWidth, look)
    }
    const beforePrint = () => {
      layOut(Math.max(width, PAPER_WIDTH))
      view.current?.drawAll()
    }
    const afterPrint = () => layOut(width)
    window.addEventListener('beforeprint', beforePrint)
    window.addEventListener('afterprint', afterPrint)
    return () => {
      window.removeEventListener('beforeprint', beforePrint)
      window.removeEventListener('afterprint', afterPrint)
    }
  }, [score, width, look])

  // A score opened by the library's "Export PDF" is printed once it has
  // been laid out, which is when there is something to print.
  useEffect(() => {
    if (width > 0 && takePrintRequest(score.id)) window.print()
  }, [width, score.id])

  useLayoutEffect(() => {
    if (width > 0 && view.current && overlay.current) {
      drawOverlay(view.current, overlay.current, getEditor(), true)
    }
  }, [score, width, look, selection, cursor, mode, source])

  useLayoutEffect(() => {
    const at = props.text ? selection?.head : undefined
    setTextBox(at && width > 0 ? view.current?.eventBox(at) : undefined)
  }, [props.text, selection, score, width, look])

  // While the score plays, a line follows the sound across the staff.
  useEffect(() => {
    let frame = requestAnimationFrame(function follow() {
      const mark = playheadMark.current
      const at = isPlaying() ? playhead() : undefined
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

  function hitAt(point: Point): Hit | undefined {
    const root = systems.current
    if (!root) return undefined
    const rect = root.getBoundingClientRect()
    return view.current?.hit(
      point.clientX - rect.left,
      point.clientY - rect.top,
    )
  }

  const touch = useRef<Touch>(undefined)
  const lastTap = useRef({ x: 0, y: 0, time: -Infinity })

  // Selects the note at a click or a tap, or in entry mode writes one.
  function press(event: React.MouseEvent) {
    // A lyric or chord symbol being typed is kept before the click moves
    // the selection away from its note.
    if (document.activeElement instanceof HTMLInputElement) {
      document.activeElement.blur()
    }
    const hit = hitAt(event)
    if (!hit) return
    const editor = getEditor()
    if (editor.mode === 'entry') {
      const ref = refAt(hit, editor.cursor.voice)
      const { part, staff, measure } = hit
      const at = ref
        ? cursorAt(editor.score, ref)
        : { part, staff, measure, voice: editor.cursor.voice, tick: 0 }
      update((current) => placeNote(current, at, hit.staffLine))
      return
    }
    const ref = refAt(hit, undefined)
    if (ref) update((current) => select(current, ref, event.shiftKey))
  }

  // Selects the whole measure of the note at a double click or tap.
  function pressTwice(event: React.MouseEvent) {
    const hit = hitAt(event)
    const ref = hit && refAt(hit, undefined)
    if (!ref || getEditor().mode === 'entry') return
    update((current) => selectMeasure(select(current, ref)))
  }

  function onPointerDown(event: React.PointerEvent) {
    if (event.button !== 0) return
    // A finger that comes down may be about to scroll, so it does nothing
    // until the browser calls it a click.
    touch.current =
      event.pointerType === 'touch'
        ? { x: event.clientX, y: event.clientY, isSelecting: false }
        : undefined
    if (!touch.current) press(event)
  }

  function onClick(event: React.MouseEvent) {
    // A mouse has already pressed, and a drag has selected.
    if (!touch.current || touch.current.isSelecting) return
    // The second of two taps is found here and not left to a double click,
    // since a phone's browser may keep double taps for zooming.
    const { clientX: x, clientY: y, timeStamp: time } = event
    const last = lastTap.current
    const isSecond =
      time - last.time < DOUBLE_TAP_MS &&
      Math.hypot(x - last.x, y - last.y) < DOUBLE_TAP_REACH
    lastTap.current = { x, y, time }
    if (isSecond && getEditor().mode !== 'entry') pressTwice(event)
    else press(event)
  }

  // A finger drawn sideways selects from the note it came down on to the
  // one it is over. Up and down, it scrolls the page.
  function onTouchMove(event: React.PointerEvent, from: Touch) {
    if (getEditor().mode === 'entry') return
    const across = Math.abs(event.clientX - from.x)
    const along = Math.abs(event.clientY - from.y)
    if (!from.isSelecting) {
      if (across < DRAG_START || across < along) return
      const start = hitAt({ clientX: from.x, clientY: from.y })
      const ref = start && refAt(start, undefined)
      if (!ref) return
      from.isSelecting = true
      update((current) => select(current, ref))
    }
    extendTo(event)
  }

  function extendTo(point: Point) {
    const hit = hitAt(point)
    const anchor = getEditor().selection?.anchor
    const to = hit && anchor && refAt(hit, anchor.voice)
    if (to) update((current) => select(current, to, true))
  }

  function onPointerMove(event: React.PointerEvent) {
    if (event.pointerType === 'touch') {
      if (touch.current) onTouchMove(event, touch.current)
      return
    }
    const editor = getEditor()
    const mark = ghost.current
    if (!mark) return
    const hit = hitAt(event)
    // In entry mode, a ghost note shows where a click would put one.
    const ref =
      editor.mode === 'entry' && hit
        ? refAt(hit, editor.cursor.voice)
        : undefined
    const box = ref && view.current?.eventBox(ref)
    const y = hit && view.current?.staffLineY(hit, hit.staffLine)
    mark.hidden = !box || y === undefined
    if (box && y !== undefined) {
      mark.style.left = `${box.left + box.width / 2}px`
      mark.style.top = `${y}px`
    }
    // Dragging with the button down selects a run of notes in the voice
    // the drag started in.
    if (editor.mode !== 'entry' && event.buttons === 1) extendTo(event)
  }

  const head = selection?.head

  return (
    <div className="sheet" ref={sheet}>
      <div className="page">
        <header className="heading">
          <h2>{title}</h2>
          {composer && <p>{composer}</p>}
        </header>
        <div
          className={mode === 'entry' ? 'music entry' : 'music'}
          onPointerDown={onPointerDown}
          onClick={onClick}
          onDoubleClick={pressTwice}
          onPointerMove={onPointerMove}
          onPointerLeave={() => {
            if (ghost.current) ghost.current.hidden = true
          }}
        >
          <div className="systems" ref={systems} />
          <div className="overlay" ref={overlay} />
          <div className="ghost" ref={ghost} hidden />
          <div className="playhead" ref={playheadMark} hidden />
          {props.text && head && textBox && (
            <TextEntry
              key={`${props.text}-${head.measure}-${head.voice}-${head.event}-${verse}`}
              kind={props.text}
              at={head}
              box={textBox}
              verse={verse}
              onVerse={setVerse}
              onDone={() => {
                setVerse(1)
                props.onTextDone()
              }}
            />
          )}
        </div>
      </div>
    </div>
  )
}

// The next or previous event that has notes, which is where a syllable
// or a chord symbol goes.
function soundingNeighbour(
  editor: Editor,
  from: EventRef,
  direction: 1 | -1,
): EventRef | undefined {
  const step = direction === 1 ? nextEvent : previousEvent
  let ref = step(editor.score, from)
  while (ref && eventAt(editor.score, ref).notes.length === 0) {
    ref = step(editor.score, ref)
  }
  return ref
}

// A small box under a note for its lyric, or over it for its chord
// symbol. Space or a hyphen moves on to the next note, as words are
// typed under a melody; Down and Up change verse. Leaving the box any
// other way than Escape keeps what was typed.
function TextEntry(props: {
  kind: TextKind
  at: EventRef
  box: Box
  verse: number
  onVerse: (verse: number) => void
  onDone: () => void
}) {
  const { verse } = props
  // Set once the box has saved its text or been cancelled, so that
  // losing the focus afterwards doesn't save it again.
  const settled = useRef(false)
  const event = eventAt(getEditor().score, props.at)
  const lyric = event.lyrics?.find((l) => l.verse === verse)
  const existing =
    props.kind === 'chord'
      ? (event.chordSymbol ?? '')
      : lyric
        ? lyric.text + (lyric.hyphenAfter ? '-' : '')
        : ''

  function save(text: string, go: 1 | -1 | 0) {
    settled.current = true
    const to =
      go === 0 ? undefined : soundingNeighbour(getEditor(), props.at, go)
    // Text left as it was is not a change to undo.
    if (text.trim() === existing) {
      if (to) update((editor) => select(editor, to))
      return
    }
    update((editor) => {
      const written = apply(editor, (score) =>
        props.kind === 'chord'
          ? setChordSymbol(score, props.at, text)
          : setLyric(score, props.at, verse, text),
      )
      return to ? select(written, to) : written
    })
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const lyrics = props.kind === 'lyrics'
    const moveOn =
      event.key === 'Tab' ||
      (event.key === ' ' && (lyrics || input.value.trim() === ''))
    if (moveOn) {
      event.preventDefault()
      save(input.value, event.shiftKey ? -1 : 1)
    } else if (event.key === '-' && lyrics) {
      event.preventDefault()
      save(`${input.value}-`, 1)
    } else if (event.key === 'Enter') {
      save(input.value, 0)
      props.onDone()
    } else if (event.key === 'Escape') {
      settled.current = true
      props.onDone()
    } else if (event.key === 'Backspace' && input.value === '') {
      event.preventDefault()
      save('', -1)
    } else if (
      lyrics &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp')
    ) {
      event.preventDefault()
      save(input.value, 0)
      props.onVerse(Math.max(1, verse + (event.key === 'ArrowDown' ? 1 : -1)))
    }
  }

  const above = props.kind === 'chord'
  return (
    <input
      className="text-entry"
      aria-label={above ? 'Chord symbol' : `Lyric, verse ${verse}`}
      placeholder={above ? 'Am7' : verse > 1 ? `verse ${verse}` : 'lyric'}
      defaultValue={existing}
      autoFocus
      autoCapitalize="none"
      autoComplete="off"
      autoCorrect="off"
      onKeyDown={onKeyDown}
      // The box stays open after some keys; what is typed next is new.
      onInput={() => {
        settled.current = false
      }}
      onBlur={(event) => {
        if (settled.current) return
        save(event.currentTarget.value, 0)
        props.onDone()
      }}
      style={{
        // Never over the edge of the page, where a phone would slide it.
        left: `min(${props.box.left - 6}px, 100% - 9ch)`,
        top: above ? props.box.top - 10 : props.box.top + props.box.height + 8,
        translate: above ? '0 -100%' : undefined,
      }}
    />
  )
}
