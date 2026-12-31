import type { TabPosition } from '@gakufu/core'
import type { HandPlace } from '@gakufu/theory'
import { use, useEffect, useRef, useState } from 'react'
import { markClass, type HandMark } from './handMarks.ts'
import { usePointer } from './pointer.ts'
import { useRoom, type Room } from './width.ts'
import { WindowFits } from './windowFits.ts'

// The neck is drawn to the twelfth fret, or as far as the highest note.
const FRETS = 12
const INLAYS = [3, 5, 7, 9, 12]
// The frets with a number under them, counted from the capo as tablature is.
const NUMBERED = [1, 3, 5, 7, 9, 12]

type Size = {
  // How far the nut is from the left edge.
  nut: number
  // How wide the place to press an open string is, left of the nut.
  openWidth: number
  fretWidth: number
  stringGap: number
  // How far the highest string is from the top edge.
  top: number
  // The radius of a note's dot.
  dot: number
  // How high the row of fret numbers under the strings is.
  numbers: number
}

// Drawn whole, with the frets as wide as the room for them makes them, so that
// a longer neck is hardly higher.
const WHOLE: Omit<Size, 'fretWidth'> = {
  nut: 30,
  openWidth: 14,
  stringGap: 19,
  top: 14,
  dot: 7.5,
  numbers: 10,
}
// How wide the shortest neck is, and one that is drawn larger from there on.
const SHORTEST = 326
const LONG = 786
// How large it is drawn between the two.
const USUAL_SCALE = 1.05

// How much further apart than usual the strings go, and how wide the frets are at
// most, in a room that is higher or wider than the neck.
const WIDEST_GAP = 1.4 * WHOLE.stringGap
const WIDEST_FRET = 48

// Drawn at this size in pixels, whatever the window's width: every place on a
// string is as large as a fingertip, and the rest of the neck is slid to.
const FOR_FINGERS: Size = {
  nut: 64,
  openWidth: 44,
  fretWidth: 44,
  stringGap: 44,
  top: 22,
  dot: 13,
  numbers: 16,
}
// The same with room for a longer neck, which more of is in sight then.
const LONG_FOR_FINGERS: Size = { ...FOR_FINGERS, fretWidth: 60 }
const ROOM_FOR_LONG = 800

// What is past the last fret.
const PAST_FRETS = 8

function heightOf(
  { top, stringGap, numbers }: Omit<Size, 'fretWidth'>,
  strings: number,
) {
  return top * 2 + (strings - 1) * stringGap + numbers
}

// As high as its width makes it.
function sizeAcross(room: number, frets: number): Size {
  const scale = Math.min(room / SHORTEST, Math.max(USUAL_SCALE, room / LONG))
  const width = room > 0 ? room / scale : SHORTEST
  return { ...WHOLE, fretWidth: (width - WHOLE.nut - PAST_FRETS) / frets }
}

// As large as both its width and its height let it be, with what is left of
// either between the frets or the strings.
function sizeWithin(
  room: Room,
  frets: number,
  strings: number,
): Size & { scale: number } {
  const usual = heightOf(WHOLE, strings)
  const scale = Math.min(room.width / SHORTEST, room.height / usual)
  const across = room.width / scale - WHOLE.nut - PAST_FRETS
  const spare = room.height / scale - usual
  return {
    ...WHOLE,
    scale,
    fretWidth: Math.min(WIDEST_FRET, across / frets),
    stringGap: Math.min(WIDEST_GAP, WHOLE.stringGap + spare / (strings - 1)),
  }
}

const NOTE_NAMES = [
  'C',
  'C♯',
  'D',
  'E♭',
  'E',
  'F',
  'F♯',
  'G',
  'A♭',
  'A',
  'B♭',
  'B',
]

function isIn(places: TabPosition[], { string, fret }: TabPosition): boolean {
  return places.some((one) => one.string === string && one.fret === fret)
}

// A guitar's neck seen as tablature is written: the highest string on
// top, the nut on the left. It shows where the selected notes are fingered,
// the rest of the shape the hand holds with them, and the shape it goes to
// next. A mark has the number of its finger, and the frets are numbered under
// the strings. A click on a string at a fret asks for that note. On a touch
// screen it is larger while notes can be asked for.
export function Fretboard(props: {
  // The open strings as MIDI notes, lowest first.
  tuning: number[]
  capo: number
  positions: TabPosition[]
  // Every place the hand holds, those of the selected notes too.
  hand: HandPlace[] | undefined
  next: HandPlace[] | undefined
  // What a mark says in place of its finger: with none, the finger.
  nameOf: ((position: TabPosition) => string) | undefined
  onPick: ((position: TabPosition) => void) | undefined
}) {
  const { tuning, capo, positions, hand = [], next = [], onPick } = props
  const { nameOf } = props
  const isForFingers = usePointer() === 'touch' && onPick !== undefined
  const sliding = useRef<HTMLDivElement>(null)
  const room = useRoom(sliding)
  const { isFilled } = use(WindowFits)
  // A fret is counted from the capo, and drawn where it is on the neck. A neck
  // that was made longer for a note stays so, for the frets to stay in place.
  const highestFret = Math.max(
    ...[...positions, ...hand, ...next].map((p) => p.fret + capo),
  )
  const [frets, setFrets] = useState(FRETS)
  if (highestFret > frets) setFrets(highestFret)
  const strings = tuning.length
  const forFingers =
    room.width >= ROOM_FOR_LONG ? LONG_FOR_FINGERS : FOR_FINGERS
  const within =
    isFilled && room.height > 0 ? sizeWithin(room, frets, strings) : undefined
  const size = isForFingers
    ? forFingers
    : (within ?? sizeAcross(room.width, frets))
  const { nut, openWidth, fretWidth, stringGap, top, dot } = size
  const fretX = (fret: number) => nut + fret * fretWidth
  const height = heightOf(size, strings)
  const stringY = (string: number) => top + (string - 1) * stringGap
  const width = fretX(frets) + PAST_FRETS
  const drawnScale = isForFingers ? 1 : within?.scale

  const numbersOf = (count: number) =>
    Array.from({ length: count }, (_, index) => index + 1)
  const fretLines = numbersOf(frets)
    .map((fret) => `M${fretX(fret)} ${stringY(1)}V${stringY(strings)}`)
    .join('')
  const stringLines = numbersOf(strings)
    .map((string) => `M${nut} ${stringY(string)}H${fretX(frets)}`)
    .join('')

  const fingerAt = ({ string, fret }: TabPosition) =>
    hand.find((one) => one.string === string && one.fret === fret)?.finger
  const drawMark = (mark: HandMark) => (place: HandPlace) => {
    const { string, fret, finger } = place
    const x =
      fret + capo === 0
        ? nut - openWidth / 2
        : fretX(fret + capo) - fretWidth / 2
    const y = stringY(string)
    const stays = mark !== 'next' && isIn(next, place)
    return (
      <g
        key={`${mark} ${string} ${fret}`}
        className={markClass(mark, stays)}
        transform={`translate(${x} ${y})`}
      >
        {stays && <circle className="ring" r={dot + 2} />}
        <circle r={mark === 'now' ? dot : dot - 1.5} />
        <text y={dot * 0.45}>
          {nameOf ? nameOf(place) : fret === 0 ? 0 : finger}
        </text>
      </g>
    )
  }

  // The selected notes are slid into sight when they are out of it.
  const places = positions.map(({ fret }) => fret + capo)
  const lowest = nut + (Math.min(...places) - 1) * fretWidth
  const highest = nut + Math.max(...places) * fretWidth
  useEffect(() => {
    const box = sliding.current
    if (!box || !Number.isFinite(lowest)) return
    const isInSight =
      lowest >= box.scrollLeft && highest <= box.scrollLeft + box.clientWidth
    if (!isInSight) box.scrollLeft = lowest
  }, [lowest, highest])

  return (
    <div
      className={isForFingers ? 'neck-slide for-fingers' : 'neck-slide'}
      ref={sliding}
    >
      <svg
        className="fretboard"
        viewBox={`0 0 ${width} ${height}`}
        width={drawnScale && width * drawnScale}
        height={drawnScale && height * drawnScale}
        role="img"
        aria-label={
          positions.length > 0
            ? 'Fretboard: ' +
              positions
                .map((p) => `string ${p.string} fret ${p.fret}`)
                .join(', ')
            : 'Fretboard: nothing selected'
        }
      >
        {INLAYS.filter((fret) => fret <= frets).map((fret) => (
          <circle
            key={fret}
            className="inlay"
            cx={fretX(fret) - fretWidth / 2}
            cy={height / 2}
            r="3"
          />
        ))}
        <path className="fret" d={fretLines} />
        <path className="nut" d={`M${nut} ${stringY(1)}V${stringY(strings)}`} />
        {capo > 0 && (
          <rect
            className="capo"
            x={fretX(capo) - fretWidth / 2 - 3}
            y={stringY(1) - 5}
            width="6"
            height={(strings - 1) * stringGap + 10}
            rx="3"
          />
        )}
        <path className="string" d={stringLines} />
        {Array.from({ length: strings }, (_, index) => {
          const string = index + 1
          const open = tuning[strings - string] ?? 0
          return (
            <g key={string}>
              <text className="open" x="4" y={stringY(string) + 4}>
                {NOTE_NAMES[open % 12]}
              </text>
              {Array.from({ length: frets + 1 }, (_, place) => {
                if (!onPick || place < capo) return null
                return (
                  <rect
                    key={place}
                    className="pick"
                    x={place === 0 ? nut - openWidth : fretX(place - 1)}
                    y={stringY(string) - stringGap / 2}
                    width={place === 0 ? openWidth : fretWidth}
                    height={stringGap}
                    onClick={() => onPick({ string, fret: place - capo })}
                  >
                    <title>{`String ${string}, fret ${place - capo}`}</title>
                  </rect>
                )
              })}
            </g>
          )
        })}
        {NUMBERED.filter((fret) => fret + capo <= frets).map((fret) => (
          <text
            key={fret}
            className="fret-number"
            x={fretX(fret + capo) - fretWidth / 2}
            y={height - 1}
          >
            {fret}
          </text>
        ))}
        {next.filter((place) => !isIn(hand, place)).map(drawMark('next'))}
        {hand.filter((place) => !isIn(positions, place)).map(drawMark('hand'))}
        {positions
          .filter((place, index) => !isIn(positions.slice(0, index), place))
          .map((place) => ({ ...place, finger: fingerAt(place) }))
          .map(drawMark('now'))}
      </svg>
    </div>
  )
}
