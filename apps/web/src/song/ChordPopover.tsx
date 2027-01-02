import {
  chordsOf,
  heldName,
  isChordName,
  renameChord,
  renameChordAt,
  sectionsPlayed,
  type ChordPlace,
  type Song,
} from '@gakufu/song'
import { useRef, useState } from 'react'
import { Popover } from '../Popover.tsx'
import { useTakenBefore } from '../takenBefore.ts'
import { ChordPicture } from './ChordPicture.tsx'
import { instrumentFor, namesFor, shapeOf, type Shapes } from './chordShapes.ts'

export const CHORD_POPOVER = 'chord'

// A chord of the sheet that was pressed: its button, where it stands in the
// song, and its name as the sheet has it.
export type ChordHeld = { id: string; place: ChordPlace; shownAs: string }

// The name the song holds the pressed chord under.
export function nameHeld(
  song: Song,
  { place }: Pick<ChordHeld, 'place'>,
): string | undefined {
  const line = song.sections[place.section]?.lines[place.line]
  return line && chordsOf(line)[place.chord]?.name
}

function timesOf(song: Song, name: string): number {
  return song.sections
    .flatMap(({ lines }) => lines.flatMap(chordsOf))
    .filter((chord) => chord.name === name).length
}

// Whether the lines of a chord are shown more than once: where they are written
// out, and where their section is only named again.
function isRepeated(song: Song, { place }: ChordHeld): boolean {
  const written = song.sections[place.section]
  const shown = sectionsPlayed(song).filter((played) => played === written)
  return shown.length > 1
}

// The box waits for Enter or a button, since the new name may be for this chord
// alone or for every one of its name, and a press outside or Escape leaves the
// chord as it was. What would take the box away unasked has the name taken as
// Enter has it.
function Rename(props: {
  song: Song
  held: ChordHeld
  name: string
  shapes: Shapes
  onChange: (change: (song: Song) => Song) => boolean
}) {
  const { song, held, name, shapes } = props
  const [problem, setProblem] = useState<string>()
  const input = useRef<HTMLInputElement>(null)
  const times = timesOf(song, name)
  const only = times > 1 ? 'Here' : 'Change'

  const typedNow = () => input.current?.value.trim() ?? ''

  // Whether the chord has the name that was typed.
  function rename(isEverywhere: boolean): boolean {
    const typed = typedNow()
    if (!isChordName(typed)) {
      setProblem(
        typed ? `“${typed}” is no chord’s name.` : 'Type the new name first.',
      )
      input.current?.focus()
      return false
    }
    const to = heldName(song, namesFor(shapes))(typed)
    const isRenamed = props.onChange((song) =>
      isEverywhere
        ? renameChord(song, name, to)
        : renameChordAt(song, held.place, to),
    )
    document.getElementById(CHORD_POPOVER)?.hidePopover()
    return isRenamed
  }
  useTakenBefore(() => typedNow() === '' || rename(false))

  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault()
        rename(false)
      }}
    >
      <label className="field">
        <span>Make it</span>
        <input
          ref={input}
          placeholder={`${held.shownAs}, or another`}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          onChange={() => setProblem(undefined)}
        />
      </label>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="tool">
          {isRepeated(song, held) ? 'Here and in the repeats' : only}
        </button>
        {times > 1 && (
          <button type="button" className="tool" onClick={() => rename(true)}>
            Everywhere, {times} times
          </button>
        )}
      </div>
    </form>
  )
}

// What a press on a chord opens: its shape, which plays it again, and under it
// the box that makes it another chord.
export function ChordPopover(props: {
  song: Song
  shapes: Shapes
  held: ChordHeld | undefined
  onPlay: (name: string) => void
  // Not given for a song from a link, whose chords stay as they are.
  onChange: ((change: (song: Song) => Song) => boolean) | undefined
  onClose: () => void
}) {
  const { song, shapes, held } = props
  const name = held && nameHeld(song, held)
  const shown =
    name === undefined ? undefined : shapeOf(song, name, instrumentFor(shapes))
  return (
    <Popover
      id={CHORD_POPOVER}
      title="Chord"
      about="song"
      onClose={props.onClose}
    >
      {held && name !== undefined && (
        <div className="chord-held" key={held.id}>
          <strong>{held.shownAs}</strong>
          {shown ? (
            <button
              className="play"
              aria-label={`Play ${held.shownAs}`}
              onClick={() => props.onPlay(name)}
            >
              <ChordPicture shown={shown} />
            </button>
          ) : (
            <p>No shape is known for it.</p>
          )}
          {props.onChange && (
            <Rename
              song={song}
              held={held}
              name={name}
              shapes={shapes}
              onChange={props.onChange}
            />
          )}
        </div>
      )}
    </Popover>
  )
}
