// Draws the time line of a take: its wave, the notes heard over it, its beats,
// and the line that plays.

import {
  beatAtTime,
  PEAKS_A_SECOND,
  timeOfBeat,
  type BeatMap,
  type TakeNote,
} from '@gakufu/tools'
import { RULER, type Viewport } from './viewport.ts'

const NAMES = 'C C♯ D E♭ E F F♯ G A♭ A B♭ B'.split(' ')
const BLACK = new Set([1, 3, 6, 8, 10])

// The name of a pitch with its octave, as in "F♯5".
export function pitchName(midi: number): string {
  return `${NAMES[midi % 12] ?? ''}${Math.floor(midi / 12) - 1}`
}

export type Colors = {
  ink: string
  paper: string
  accent: string
  soft: string
  font: string
}

// The time line's element carries every colour it is drawn in as one of its own
// styles, so they come as the look and the system have them.
export function colorsOf(element: Element): Colors {
  const style = getComputedStyle(element)
  return {
    ink: style.color,
    paper: style.backgroundColor,
    accent: style.caretColor,
    soft: style.columnRuleColor,
    font: style.fontFamily,
  }
}

export type Beats = {
  map: BeatMap
  // In a measure.
  count: number
  // Whether they are what is worked on, and the one that is chosen.
  isSet: boolean
  chosen: number | undefined
}

export type Scene = {
  view: Viewport
  colors: Colors
  peaks: Float32Array
  notes: TakeNote[]
  selected: ReadonlySet<number>
  beats: Beats | undefined
  // Where the line is, in seconds.
  line: number
  // A box that is drawn round notes, in pixels.
  box: { x: number; y: number; width: number; height: number } | undefined
  // The name of the pitch that a note is moved to, over it.
  isMoving: boolean
}

type Context = CanvasRenderingContext2D

const WAVE_SHARE = 0.44
// Beats closer than this on the screen are not drawn, but for each measure's
// first.
const LEAST_APART = 7
const LEAST_LABELS_APART = 46
// A note that is higher or lower than what is shown leaves a mark this thick at
// the edge it is beyond.
const BEYOND_EDGE = 3
const LEAST_TIMES_APART = 72
const GRIP = 5

function lanes(context: Context, { view, colors }: Scene): void {
  const { width, height, row } = view
  for (let midi = view.midi(height); midi <= view.top + 1; midi += 1) {
    const y = view.y(midi)
    context.fillStyle = colors.ink
    if (BLACK.has(midi % 12)) {
      context.globalAlpha = 0.045
      context.fillRect(0, y, width, row)
    }
    if (midi % 12 === 0) {
      context.globalAlpha = 0.25
      context.fillRect(0, Math.round(y + row) - 1, width, 1)
    }
  }
  context.globalAlpha = 1
}

function wave(context: Context, { view, colors, peaks }: Scene): void {
  if (peaks.length === 0) return
  const { width, height } = view
  const middle = RULER + (height - RULER) / 2
  const most = (height - RULER) * WAVE_SHARE
  context.fillStyle = colors.soft
  context.globalAlpha = 0.3
  context.beginPath()
  for (let x = 0; x < width; x += 2) {
    const from = Math.floor(view.time(x) * PEAKS_A_SECOND)
    const to = Math.max(from + 1, Math.floor(view.time(x + 2) * PEAKS_A_SECOND))
    let peak = 0
    for (let at = from; at < to; at += 1) peak = Math.max(peak, peaks[at] ?? 0)
    const half = Math.max(0.5, peak * most)
    context.rect(x, middle - half, 2, 2 * half)
  }
  context.fill()
  context.globalAlpha = 1
}

function beatLines(context: Context, scene: Scene): void {
  const { view, colors, beats } = scene
  if (!beats) return
  const { map, count, isSet, chosen } = beats
  const first = Math.ceil(beatAtTime(map, view.from))
  const last = Math.floor(beatAtTime(map, view.time(view.width)))
  const apart = view.width / Math.max(1, last - first)
  const pinned = new Set(map.marks.map(({ beat }) => beat))
  let labelled = -Infinity
  for (let beat = first; beat <= last; beat += 1) {
    const isDownbeat = beat % count === 0
    if (apart < LEAST_APART && !isDownbeat) continue
    const x = Math.round(view.x(timeOfBeat(map, beat)))
    const isChosen = isSet && beat === chosen
    const thick = isChosen ? 3 : isDownbeat ? 2 : 1
    context.fillStyle = isChosen ? colors.accent : colors.ink
    context.globalAlpha = isChosen ? 1 : isDownbeat ? 0.55 : 0.25
    context.fillRect(x - thick / 2, RULER, thick, view.height - RULER)
    context.globalAlpha = 1
    if (!isSet) continue
    if (isDownbeat && beat >= 0 && x - labelled > LEAST_LABELS_APART) {
      measureNumber(context, scene, x, beat / count + 1)
      labelled = x
    } else if (pinned.has(beat) || apart > 3 * LEAST_APART) {
      handle(context, colors, x, pinned.has(beat))
    }
  }
}

// The first beat has a flag to take hold of it by.
function measureNumber(
  context: Context,
  { colors }: Scene,
  x: number,
  measure: number,
): void {
  const isFirst = measure === 1
  context.font = `600 13px ${colors.font}`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  if (isFirst) {
    context.fillStyle = colors.accent
    context.fillRect(x - 12, 3, 24, RULER - 6)
  }
  context.fillStyle = isFirst ? colors.paper : colors.ink
  context.fillText(String(measure), x, RULER / 2)
}

// A beat that somebody has set is filled.
function handle(
  context: Context,
  colors: Colors,
  x: number,
  isPinned: boolean,
): void {
  context.beginPath()
  context.arc(x, RULER - 9, 4.5, 0, 2 * Math.PI)
  context.lineWidth = 1.5
  context.strokeStyle = colors.ink
  context.fillStyle = isPinned ? colors.ink : colors.paper
  context.fill()
  context.stroke()
}

function seconds(context: Context, { view, colors, beats }: Scene): void {
  if (beats?.isSet) return
  const step =
    [0.5, 1, 2, 5, 10, 15, 30, 60].find(
      (length) => length * view.perSecond > LEAST_TIMES_APART,
    ) ?? 60
  context.font = `12px ${colors.font}`
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  context.fillStyle = colors.soft
  const last = view.time(view.width)
  for (let at = Math.ceil(view.from / step); at * step <= last; at += 1) {
    const time = at * step
    const x = Math.round(view.x(time))
    context.fillRect(x, RULER - 8, 1, 8)
    const whole = Math.floor(time)
    const rest = time - whole === 0 ? '' : '.5'
    const clock = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
    context.fillText(clock + rest, x + 4, RULER / 2)
  }
}

function noteBar(
  context: Context,
  { view, colors, selected, isMoving, beats }: Scene,
  note: TakeNote,
): void {
  const { row } = view
  const x = view.x(note.start)
  const width = Math.max(2, view.x(note.end) - x)
  const y = view.y(note.midi) + 1
  const height = row - 2
  const isSelected = selected.has(note.id)
  // While the beats are set the notes are only what they are set by.
  context.globalAlpha = beats?.isSet ? 0.5 : 1
  context.beginPath()
  context.roundRect(x, y, width, height, Math.min(4, width / 2))
  context.fillStyle = isSelected ? colors.ink : colors.accent
  if (note.isUnsure && !isSelected) context.fillStyle = colors.paper
  context.fill()
  if (note.isUnsure) {
    context.setLineDash([4, 3])
    context.lineWidth = 2
    context.strokeStyle = colors.accent
    context.stroke()
    context.setLineDash([])
  }
  const isRoomy = width >= 22 && height >= 11 && !beats?.isSet
  if (isRoomy || (isSelected && isMoving)) {
    const name = note.isUnsure && !isMoving ? '?' : pitchName(note.midi)
    const isBeside = !isRoomy
    context.font = `600 ${Math.min(13, Math.max(10, height - 2))}px ${colors.font}`
    context.textAlign = isBeside ? 'left' : 'center'
    context.textBaseline = 'middle'
    const isOnPaper = isBeside || (note.isUnsure && !isSelected)
    context.fillStyle = isOnPaper ? colors.ink : colors.paper
    const at = isBeside ? x + width + 6 : x + width / 2
    if (isBeside || context.measureText(name).width < width - 6) {
      context.fillText(name, at, y + height / 2 + 0.5)
    }
  }
  if (isSelected) {
    context.fillStyle = colors.ink
    for (const edge of [x - GRIP, x + width]) {
      context.beginPath()
      context.roundRect(edge, y - 3, GRIP, height + 6, 2)
      context.fill()
    }
  }
  context.globalAlpha = 1
}

function beyond(context: Context, { view, colors }: Scene, note: TakeNote) {
  const isOver = view.y(note.midi) < RULER
  const y = isOver ? RULER : view.height - BEYOND_EDGE
  const x = view.x(note.start)
  context.fillStyle = colors.accent
  context.fillRect(x, y, Math.max(2, view.x(note.end) - x), BEYOND_EDGE)
}

function notes(context: Context, scene: Scene): void {
  const { view } = scene
  const last = view.time(view.width)
  const now = scene.notes.filter(
    ({ start, end }) => end >= view.from && start <= last,
  )
  const isSeen = ({ midi }: TakeNote) =>
    view.y(midi) + view.row > RULER && view.y(midi) < view.height
  const seen = now.filter(isSeen)
  for (const note of now) if (!isSeen(note)) beyond(context, scene, note)
  for (const note of seen) {
    if (!scene.selected.has(note.id)) noteBar(context, scene, note)
  }
  for (const note of seen) {
    if (scene.selected.has(note.id)) noteBar(context, scene, note)
  }
}

function pitchNames(context: Context, { view, colors }: Scene): void {
  context.font = `11px ${colors.font}`
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  for (let midi = view.midi(view.height); midi <= view.top; midi += 1) {
    const y = view.y(midi) + view.row / 2
    if (midi % 12 !== 0 || y < RULER) continue
    context.fillStyle = colors.paper
    context.globalAlpha = 0.8
    context.fillRect(0, y - 7, 24, 14)
    context.globalAlpha = 1
    context.fillStyle = colors.soft
    context.fillText(pitchName(midi), 3, y)
  }
}

function playLine(context: Context, { view, colors, line }: Scene): void {
  const x = view.x(line)
  if (x < -6 || x > view.width + 6) return
  context.fillStyle = colors.ink
  context.fillRect(x - 1, 0, 2, view.height)
  context.beginPath()
  context.moveTo(x - 7, 0)
  context.lineTo(x + 7, 0)
  context.lineTo(x, 10)
  context.fill()
}

export function drawTimeline(context: Context, scene: Scene): void {
  const { view, colors, box } = scene
  const { width, height } = view
  context.fillStyle = colors.paper
  context.fillRect(0, 0, width, height)
  context.save()
  context.beginPath()
  context.rect(0, RULER, width, height - RULER)
  context.clip()
  lanes(context, scene)
  wave(context, scene)
  context.restore()
  beatLines(context, scene)
  context.save()
  context.beginPath()
  context.rect(0, RULER, width, height - RULER)
  context.clip()
  notes(context, scene)
  pitchNames(context, scene)
  context.restore()
  seconds(context, scene)
  context.fillStyle = colors.soft
  context.fillRect(0, RULER - 1, width, 1)
  playLine(context, scene)
  if (!box) return
  context.strokeStyle = colors.accent
  context.lineWidth = 1.5
  context.setLineDash([5, 4])
  context.strokeRect(box.x, box.y, box.width, box.height)
  context.setLineDash([])
}

// The whole take in a strip, with a frame round what the time line shows.
export function drawOverview(
  context: Context,
  scene: Pick<Scene, 'view' | 'colors' | 'peaks' | 'notes' | 'line'>,
  width: number,
  height: number,
): void {
  const { view, colors, peaks, notes: all, line } = scene
  const scale = width / view.seconds
  context.fillStyle = colors.paper
  context.fillRect(0, 0, width, height)
  context.fillStyle = colors.soft
  context.globalAlpha = 0.6
  context.beginPath()
  for (let x = 0; x < width; x += 1) {
    const from = Math.floor((x / scale) * PEAKS_A_SECOND)
    const to = Math.floor(((x + 1) / scale) * PEAKS_A_SECOND)
    let peak = 0
    for (let at = from; at <= to; at += 1) peak = Math.max(peak, peaks[at] ?? 0)
    const half = peak * height * WAVE_SHARE
    if (half > 0) context.rect(x, height / 2 - half, 1, 2 * half)
  }
  context.fill()
  context.globalAlpha = 1
  if (peaks.length === 0) {
    const pitches = all.map(({ midi }) => midi)
    const lowest = Math.min(...pitches)
    const span = Math.max(1, Math.max(...pitches) - lowest)
    for (const { midi, start, end } of all) {
      const y = 4 + (1 - (midi - lowest) / span) * (height - 10)
      context.fillRect(start * scale, y, Math.max(1, (end - start) * scale), 2)
    }
  }
  const from = view.from * scale
  const shown = (view.width / view.perSecond) * scale
  context.strokeStyle = colors.accent
  context.lineWidth = 3
  context.strokeRect(from + 1.5, 1.5, Math.max(6, shown - 3), height - 3)
  context.fillStyle = colors.ink
  context.fillRect(line * scale - 1, 0, 2, height)
}
