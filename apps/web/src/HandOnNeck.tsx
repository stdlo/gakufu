import {
  measureMetaAt,
  neckPlaces,
  eventAt,
  pitchFromMidi,
  setChordSymbol,
  staffMeasureAt,
  STANDARD_GUITAR_TUNING,
  type Note,
  type Score,
  type TabPosition,
} from '@gakufu/core'
import {
  guitarHands,
  pitchClassName,
  staffMoments,
  type Guitar,
} from '@gakufu/theory'
import { useCallback, useMemo, type ReactNode } from 'react'
import { ShapeStrip } from './chords/ShapeStrip.tsx'
import { apply } from './editor.ts'
import { pickOnNeck } from './entry.ts'
import { Fretboard } from './Fretboard.tsx'
import { handAt, measuresAround, useHands, type Looking } from './hands.ts'
import { HandSection } from './HandSection.tsx'
import { placesOf } from './notesShown.ts'
import type { NoteGroup } from './playback.ts'
import { select } from './selection.ts'
import { useSettings } from './settings.ts'
import { update } from './store.ts'

// The note a string sounds at a fret, written in the key of a measure, with
// its place on the neck.
function noteAt(
  { tuning, capo }: Guitar,
  { string, fret }: TabPosition,
  score: Score,
  measure: number,
): Note {
  const open = tuning[tuning.length - string] ?? 0
  const { key } = measureMetaAt(score, measure)
  return { ...pitchFromMidi(open + capo + fret, key), string, fret }
}

// Writes the note a string sounds at a fret where the selection is.
function pick(place: TabPosition, guitar: Guitar): void {
  update((editor) => {
    const { score, selection, cursor } = editor
    const head = selection?.head
    const notes = head ? eventAt(score, head).notes : []
    const places = head
      ? neckPlaces(staffMeasureAt(score, head), head, guitar)
      : []
    const measure = head?.measure ?? cursor.measure
    return pickOnNeck(
      editor,
      noteAt(guitar, place, score, measure),
      (note) => places[notes.indexOf(note)]?.string === place.string,
    )
  })
}

// A guitar's neck, with the shape the hand holds at the notes shown and the
// one it goes to next, under the shapes of the measures around them.
export function HandOnNeck(props: {
  looking: Looking
  part: number
  staff: number
  guitar: Guitar
  // The notes shown.
  groups: NoteGroup[]
  // Whether a press on the neck writes a note.
  canPick: boolean
  name: string | undefined
  says: ReactNode
  // The other ways to play the notes than at the places marked on the neck.
  ways: ((onNeck: TabPosition[]) => ReactNode) | undefined
  showsWays: boolean
  onWays: () => void
  onHear: (notes: Note[]) => void
}) {
  const { looking, part, staff, guitar, groups, canPick, ways } = props
  const { score, from, to } = looking
  const showsNames = useSettings().panelNames === 'shown'
  const positions = useMemo(
    () =>
      groups
        .flatMap((group) => placesOf(group, guitar))
        .filter((place) => place !== undefined),
    [groups, guitar],
  )
  const around = measuresAround(from.measure)
  const shapesIn = useCallback(
    (inScore: Score, first: number, end: number) =>
      guitarHands(staffMoments(inScore, { part, staff }, first, end), guitar),
    [part, staff, guitar],
  )
  const { hands, present, next } = useHands(looking, shapesIn)
  // Such a guitar has a line for what a shape sounds as, filled or not.
  const isStandard =
    guitar.capo === 0 && guitar.tuning.join() === STANDARD_GUITAR_TUNING.join()
  // Notes of several shapes selected together are shown as they are, and no
  // one shape with them.
  const isOne = present === handAt(hands, to)
  const hand = isOne ? hands[present] : undefined
  const here = hands.filter(({ measure }) => measure < around.to)
  // A passage that is played round and round may begin in measures before
  // these: its first shape then stands after them, where the hand goes back.
  const goesBack = next !== undefined && next.measure < around.from
  // A chord is heard whole, and of anything else what is struck together.
  const struck = groups.length === 1 ? positions : []
  const heard = hand?.chord?.places ?? struck
  const noteOf = (place: TabPosition) =>
    noteAt(guitar, place, score, from.measure)
  return (
    <HandSection
      instrument="guitar"
      title={guitar.capo > 0 ? `Guitar, capo ${guitar.capo}` : 'Guitar'}
      name={props.name}
      says={
        <>
          {!isStandard && <p>{props.says}</p>}
          {canPick && <p>Press a string at a fret to put the note there.</p>}
        </>
      }
      showsWays={props.showsWays}
      onWays={props.onWays}
      onHear={
        heard.length > 0 ? () => props.onHear(heard.map(noteOf)) : undefined
      }
      over={
        <ShapeStrip
          hands={goesBack ? [...here, next] : here}
          present={hands[present]}
          next={next}
          strings={guitar.tuning.length}
          onGo={({ at }) => update((editor) => select(editor, at))}
          onWrite={
            canPick
              ? ({ at }, name) =>
                  update((editor) =>
                    apply(editor, (written) =>
                      setChordSymbol(written, at, name),
                    ),
                  )
              : undefined
          }
        />
      }
      ways={ways && (() => ways([...positions, ...(hand?.places ?? [])]))}
      waysName={groups.length > 1 ? 'Tablature' : 'Other shapes'}
    >
      <Fretboard
        tuning={guitar.tuning}
        capo={guitar.capo}
        positions={positions}
        hand={hand?.places}
        next={isOne ? next?.places : undefined}
        nameOf={
          showsNames ? (place) => pitchClassName(noteOf(place)) : undefined
        }
        onPick={canPick ? (place) => pick(place, guitar) : undefined}
      />
    </HandSection>
  )
}
