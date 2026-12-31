import {
  chordNames,
  sectionsPlayed,
  shownName,
  shownSong,
  stringNames,
  timeOf,
  type PlacedChord,
  type Section,
  type Song,
} from '@gakufu/song'
import { STANDARD_GUITAR_TUNING } from '@gakufu/core'
import { useMemo, type ReactNode } from 'react'
import { nameOfKey } from '../musicKeys.ts'
import { ChordPicture } from './ChordPicture.tsx'
import { namesFor, shapeOf, type Shapes } from './chordShapes.ts'
import type { ChordHeld } from './ChordPopover.tsx'
import { lettersAcross, SongLine } from './SongLine.tsx'
import { StrumArrows } from './StrumArrows.tsx'
import { chordId } from './useSheet.ts'

// What a player sees to before the first chord.
function factsOf(song: Song, shapes: Shapes): string[] {
  const { capo, key, tempo, tuning } = song
  const isForGuitar = namesFor(shapes) === 'shapes'
  const isTuned =
    tuning && tuning.join() !== STANDARD_GUITAR_TUNING.join() && isForGuitar
  return [
    ...(capo && isForGuitar ? [`Capo ${capo}`] : []),
    ...(isTuned ? [`Tuning ${stringNames(tuning)}`] : []),
    ...(key ? [`Key of ${nameOfKey(key)}`] : []),
    ...(tempo ? [`${tempo} bpm`] : []),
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
  return (
    <ul className="chord-shapes" data-on={on} aria-label="Chord shapes">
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

function Strums({ song }: { song: Song }) {
  const { strums = [], tempo: ofSong } = song
  if (strums.length === 0) return null
  return (
    <ul className="strums" aria-label="Strum patterns">
      {strums.map((pattern, index) => {
        const tempo = pattern.tempo ?? ofSong
        return (
          <li key={index}>
            <p className="detail">
              <span className="typed">{pattern.part || 'Strum'}</span>
              {tempo && ` · ${tempo} bpm`}
            </p>
            <StrumArrows pattern={pattern} time={timeOf(song)} />
          </li>
        )
      })}
    </ul>
  )
}

// The most letters across that can be read in one of two columns on paper.
const READ_IN_A_COLUMN = 70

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
// it is strummed, and its sections.
export function SongSheet(props: {
  song: Song
  shapes: Shapes
  // The chord that is pressed, while its shape is shown.
  held: ChordHeld | undefined
  onHold: (chord: ChordHeld, button: HTMLButtonElement) => void
  onPlay: (name: string) => void
}) {
  const { song, shapes, held } = props
  const shown = useMemo(() => shownSong(song, namesFor(shapes)), [song, shapes])
  const facts = factsOf(song, shapes)
  const readAt = sectionsPlayed(song)

  // The lines of a section, which stand at a place of the song: a chord that is
  // changed is changed there.
  function lines(section: number, drawnIn: number): ReactNode {
    return shown.sections[section]?.lines.map((line, lineAt) => (
      <SongLine
        key={lineAt}
        line={line}
        chord={(chord: PlacedChord, index: number) => {
          const place = { section, line: lineAt, chord: index }
          const id = chordId(drawnIn, place)
          return (
            <button
              id={id}
              className="chord"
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
    ))
  }

  return (
    <>
      <div className="heading">
        <h2>{song.title}</h2>
        {song.artist && <p>{song.artist}</p>}
      </div>
      {facts.length > 0 && <p className="facts">{facts.join(' · ')}</p>}
      {shapes !== 'none' && (
        <ChordShapes song={song} on={shapes} onPlay={props.onPlay} />
      )}
      <Strums song={song} />
      <div className="sections">
        {song.sections.map((section, index) => {
          const played = song.sections.indexOf(readAt[index] ?? section)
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
    </>
  )
}
