import {
  beatIn,
  chordNames,
  remarksAside,
  sectionsPlayed,
  shownName,
  shownSong,
  stringNames,
  tempoOf,
  type PlacedChord,
  type Section,
  type Song,
} from '@gakufu/song'
import { STANDARD_GUITAR_TUNING } from '@gakufu/core'
import {
  Fragment,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { nameOfKey } from '../musicKeys.ts'
import { ChordPicture } from './ChordPicture.tsx'
import { namesFor, shapeOf, type Shapes } from './chordShapes.ts'
import type { ChordHeld } from './ChordPopover.tsx'
import { lettersAcross, SongLine } from './SongLine.tsx'
import { Strums, type PlayPattern } from './Strums.tsx'
import { TempoMark } from './TempoMark.tsx'
import { chordId } from './useSheet.ts'
import { placeSaid, type Picked } from './usePicking.ts'

// What a player sees to before the first chord.
function factsOf(song: Song, shapes: Shapes): ReactNode[] {
  const { capo, key, tuning } = song
  const tempo = tempoOf(song)
  const isForGuitar = namesFor(shapes) === 'shapes'
  const isTuned =
    tuning && tuning.join() !== STANDARD_GUITAR_TUNING.join() && isForGuitar
  return [
    ...(key ? [`Key of ${nameOfKey(key)}`] : []),
    ...(capo && isForGuitar ? [`Capo ${capo}`] : []),
    ...(isTuned ? [`Tuning ${stringNames(tuning)}`] : []),
    ...(tempo
      ? [<TempoMark key="tempo" beat={beatIn(song)} tempo={tempo} />]
      : []),
  ]
}

// The names of the chords the song has, those whose shapes it gives first.
function namesInOrder(song: Song): string[] {
  const names = chordNames(song)
  const given = (song.shapes ?? [])
    .map(({ name }) => name)
    .filter((name) => names.includes(name))
  return [...new Set([...given, ...names])]
}

// The most chords whose shapes stand over a song. Each takes a while to find
// and to draw, and a file or a link may name thousands. The rest are over the
// words as ever, and show their shapes when they are pressed.
const MOST_SHAPES = 50

function ChordShapes(props: {
  song: Song
  on: 'guitar' | 'piano'
  onPlay: (name: string) => void
}) {
  const { song, on } = props
  const nameShown = shownName(song, namesFor(on))
  // A shape is looked for all over the neck, which takes a while.
  const shapes = useMemo(
    () =>
      namesInOrder(song)
        .slice(0, MOST_SHAPES)
        .flatMap((name) => {
          const shown = shapeOf(song, name, on)
          return shown ? [{ name, shown }] : []
        }),
    [song, on],
  )
  if (shapes.length === 0) return null
  const style: CSSProperties & Record<'--chords', number> = {
    '--chords': shapes.length,
  }
  return (
    <ul
      className="chord-shapes"
      data-on={on}
      aria-label="Chord shapes"
      style={style}
    >
      {shapes.map(({ name, shown }) => (
        <li key={name}>
          <button
            aria-label={`Play ${nameShown(name)}`}
            onClick={() => props.onPlay(name)}
          >
            <strong>{nameShown(name)}</strong>
            <ChordPicture shown={shown} isSmall />
          </button>
        </li>
      ))}
    </ul>
  )
}

// The most letters of a remark that most screens show in one line.
const IN_ONE_LINE = 60

// What the sheet says of how to play it. More than a line of it is folded to
// one, and opens where it is pressed.
function HowToPlay({ remarks }: { remarks: string[] }) {
  const [isOpen, setOpen] = useState(false)
  const text = remarks.join('\n')
  if (!text) return null
  if (text.length <= IN_ONE_LINE) return <p className="how-to-play">{text}</p>
  return (
    <button
      className="how-to-play"
      aria-expanded={isOpen}
      onClick={() => setOpen(!isOpen)}
    >
      {text}
    </button>
  )
}

// The most letters across that can be read in one of two columns on paper.
const READ_IN_A_COLUMN = 84

// Whether a section has a riff too wide for that.
function isWide({ lines }: Section): boolean {
  return lines.some(
    (line) =>
      line.kind === 'riff' && lettersAcross(line.text) > READ_IN_A_COLUMN,
  )
}

function SectionName({ section }: { section: Section }) {
  const { name = '', times } = section
  return (
    <>
      {name}
      {times !== undefined && <small className="times"> ×{times}</small>}
    </>
  )
}

// A song as it is read: its name, what to see to first, its chords' shapes, how
// it is strummed, its sections, and last who typed it and what else they say.
export function SongSheet(props: {
  song: Song
  shapes: Shapes
  // The chord that is pressed, while its shape is shown.
  held: ChordHeld | undefined
  // What a finger has picked of it, a chord or a line.
  picked: Picked | undefined
  onHold: (chord: ChordHeld, button: HTMLButtonElement) => void
  onPlay: (name: string) => void
  onPlayPattern: PlayPattern
}) {
  const { song, shapes, held, picked } = props
  const shown = useMemo(() => shownSong(song, namesFor(shapes)), [song, shapes])
  const facts = factsOf(song, shapes)
  const readAt = sectionsPlayed(shown)
  const aside = useMemo(() => remarksAside(shown), [shown])

  // The lines of a section, which stand at a place of the song: a chord that is
  // changed is changed there.
  function lines(section: number, drawnIn: number): ReactNode {
    return shown.sections[section]?.lines.map((line, lineAt) => {
      if (aside.lines.has(line)) return null
      const isPicked = picked?.drawnIn === drawnIn && picked.line === lineAt
      return (
        <SongLine
          key={lineAt}
          line={line}
          marks={{
            'data-place': placeSaid(drawnIn, { section, line: lineAt }),
            'data-picked':
              (isPicked && picked.chord === undefined) || undefined,
          }}
          chord={(chord: PlacedChord, index: number) => {
            const place = { section, line: lineAt, chord: index }
            const id = chordId(drawnIn, place)
            return (
              <button
                id={id}
                className="chord"
                data-chord={index}
                data-picked={(isPicked && picked.chord === index) || undefined}
                aria-expanded={held?.id === id}
                onClick={(event) =>
                  props.onHold(
                    { id, place, shownAs: chord.name },
                    event.currentTarget,
                  )
                }
              >
                {chord.before}
                {chord.name}
                {chord.after}
              </button>
            )
          }}
        />
      )
    })
  }

  // One that has no name and only remarks stands elsewhere whole.
  const isAside = ({ name, lines }: Section) =>
    name === undefined && lines.every((line) => aside.lines.has(line))

  return (
    <>
      <div className="heading">
        <h2>{song.title}</h2>
        {song.artist && <p>{song.artist}</p>}
      </div>
      {facts.length > 0 && (
        <p className="facts">
          {facts.map((fact, index) => (
            <Fragment key={index}>
              {index > 0 && ' · '}
              {fact}
            </Fragment>
          ))}
        </p>
      )}
      <HowToPlay remarks={aside.howToPlay} />
      {shapes !== 'none' && (
        <ChordShapes song={song} on={shapes} onPlay={props.onPlay} />
      )}
      <Strums song={song} onPlay={props.onPlayPattern} />
      <div className="sections">
        {shown.sections.map((section, index) => {
          if (isAside(section)) return null
          const played = shown.sections.indexOf(readAt[index] ?? section)
          if (played !== index) {
            // One that is only named is read where it was written out.
            return (
              <section key={index}>
                <details>
                  <summary>
                    <SectionName section={section} />
                  </summary>
                  {lines(played, index)}
                </details>
              </section>
            )
          }
          return (
            <section key={index} data-wide={isWide(section) || undefined}>
              {section.name !== undefined && (
                <h3>
                  <SectionName section={section} />
                </h3>
              )}
              {lines(index, index)}
            </section>
          )
        })}
      </div>
      {aside.ofSheet.length > 0 && (
        <footer className="of-sheet">
          {aside.ofSheet.map((remark, index) => (
            <p key={index}>{remark}</p>
          ))}
        </footer>
      )}
    </>
  )
}
