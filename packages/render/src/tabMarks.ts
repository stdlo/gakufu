// How a guitarist's fretting hand goes along the strings, drawn on a
// tablature: an arc from one fret to the next, with the letter of a hammer-on
// or a pull-off over it, and the line of a slide or a glissando.

import {
  legatoPairs,
  midiNumber,
  type Event,
  type Legato,
  type LegatoPair,
  type Neck,
  type Note,
  type Score,
} from '@gakufu/core'
import { TabTie, type RenderContext, type TabNote } from 'vexflow/bravura'
import { drawLine, LINE_GAP, type Edges, type Head } from './figures.ts'

// An event of a voice with its frets on a tablature, when the neck has any of
// its notes.
export type OnTab = {
  event: Event
  note: TabNote | undefined
}

const LETTERS: Record<Legato, string | undefined> = {
  hammerOn: 'H',
  pullOff: 'P',
  slide: undefined,
}

// How far over or under the middle of its string a line along the string
// starts and ends.
const SLANT = 3

function fretOn(note: TabNote | undefined, string: number): number {
  return note?.getPositions().findIndex(({ str }) => str === string) ?? -1
}

// Where a fret is on a tablature, by its place among those of its event.
function headAt(note: TabNote | undefined, fret: number): Head | undefined {
  const y = note?.getYs()[fret]
  if (!note || y === undefined) return undefined
  return { y, left: note.getTieLeftX(), right: note.getTieRightX() }
}

// A line from one fret to another, slanted the way the pitch goes where both
// are on one string. With one of them on another system it goes to the edge.
function drawSlide(
  ctx: RenderContext,
  from: Head | undefined,
  to: Head | undefined,
  { rises, isWavy, edges }: { rises: boolean; isWavy: boolean; edges: Edges },
): void {
  const startY = from?.y ?? to?.y
  const endY = to?.y ?? from?.y
  if (startY === undefined || endY === undefined) return
  const left = from ? from.right + LINE_GAP : edges.left
  const right = to ? to.left - LINE_GAP : edges.right
  if (right <= left) return
  const slant = startY === endY ? (rises ? SLANT : -SLANT) : 0
  drawLine(
    ctx,
    { x: left, y: startY + slant },
    { x: right, y: endY - slant },
    isWavy,
  )
}

// The arcs over the notes of one event that lead to the next. Those of a chord
// that lead there in one way have one arc, over the highest string of them.
function arcsOf(
  pairs: LegatoPair[],
  from: TabNote | undefined,
  to: TabNote | undefined,
): TabTie[] {
  const ways = Map.groupBy(pairs, ({ legato }) => legato)
  return [...ways].map(([legato, along]) => {
    const string = Math.min(...along.map((pair) => pair.string))
    const [first, last] = [fretOn(from, string), fretOn(to, string)]
    return new TabTie(
      {
        firstNote: from ?? null,
        lastNote: to ?? null,
        firstIndexes: [from ? first : last],
        lastIndexes: [to ? last : first],
      },
      // Where an arc goes on from the system before, its letter is there.
      from ? LETTERS[legato] : undefined,
    )
  })
}

// Whether a string has a fret in an event, or the event is on another system.
function isOn(note: TabNote | undefined, string: number): boolean {
  return note === undefined || fretOn(note, string) >= 0
}

function drawLegatos(
  ctx: RenderContext,
  all: LegatoPair[],
  from: TabNote | undefined,
  to: TabNote | undefined,
  edges: Edges,
): TabTie[] {
  // A file can have a note that says no string of its own, which is then on
  // another string here for what the other voice strikes with it.
  const pairs = all.filter(
    ({ string }) => isOn(from, string) && isOn(to, string),
  )
  for (const { legato, string, frets } of pairs) {
    if (legato !== 'slide') continue
    drawSlide(
      ctx,
      headAt(from, fretOn(from, string)),
      headAt(to, fretOn(to, string)),
      { rises: frets.to > frets.from, isWavy: false, edges },
    )
  }
  return arcsOf(pairs, from, to)
}

function isHigher(note: Note | undefined, than: Note | undefined): boolean {
  return note !== undefined && than !== undefined
    ? midiNumber(note) > midiNumber(than)
    : false
}

function drawGlissando(
  ctx: RenderContext,
  from: OnTab | undefined,
  to: OnTab | undefined,
  { rises, isWavy, edges }: { rises: boolean; isWavy: boolean; edges: Edges },
): void {
  // The highest note is the last of an event, and the last with a fret.
  const topOf = (one: OnTab | undefined) =>
    (one?.note?.getPositions().length ?? 0) - 1
  drawSlide(ctx, headAt(from?.note, topOf(from)), headAt(to?.note, topOf(to)), {
    rises,
    isWavy,
    edges,
  })
}

// Draws what leads along the strings in one voice of a system's tablature.
// `before` and `after` are the voice's events beside the system, for what
// comes in from the one and goes out to the other.
export function drawAlongStrings(
  ctx: RenderContext,
  played: OnTab[],
  beside: { before: Event | undefined; after: Event | undefined },
  neck: Neck,
  edges: Edges,
): void {
  const events = [beside.before, ...played.map(({ event }) => event)]
  const arcs = events.flatMap((event, at) => {
    // The event at a place of `events` is drawn at the one before it.
    const [from, to] = [played[at - 1], played[at]]
    const next = to?.event ?? beside.after
    if (!event || !next) return []
    if (event.glissando) {
      drawGlissando(ctx, from, to, {
        rises: isHigher(next.notes.at(-1), event.notes.at(-1)),
        isWavy: event.glissando === 'wavy',
        edges,
      })
    }
    const pairs = legatoPairs(event, next, neck)
    return drawLegatos(ctx, pairs, from?.note, to?.note, edges)
  })
  TabTie.layoutLabels(arcs)
  for (const arc of arcs) {
    ctx.openGroup('legato')
    arc.setContext(ctx).draw()
    ctx.closeGroup()
  }
}

// Where the glissandos, hammer-ons, pull-offs, and slides that go out of a
// system lead, as a text: the notes of the measure it ends before are not on
// it, and which way such a line leaves it follows from them.
export function leadingOut(score: Score, end: number): string {
  const led = score.parts.flatMap(({ staves }) =>
    staves.flatMap(({ measures }) =>
      (measures[end - 1]?.voices ?? []).map(({ events }, voice) => {
        const last = events.at(-1)
        const leads =
          last?.glissando !== undefined ||
          last?.notes.some(({ legato }) => legato) === true
        const next = measures[end]?.voices[voice]?.events[0]
        return leads && next
          ? next.notes.map((note) => [midiNumber(note), note.string])
          : []
      }),
    ),
  )
  return JSON.stringify(led)
}
