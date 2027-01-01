import {
  joined,
  moved,
  split,
  stretched,
  without,
  withNote,
  withSure,
  type TakeNote,
} from '@gakufu/tools'
import { useState } from 'react'
import { Icon } from '../../icons.tsx'
import { useToolKeys } from '../useToolKeys.ts'
import { pitchName } from './drawTimeline.ts'
import type { StepProps } from './steps.ts'
import { Overview, Timeline } from './Timeline.tsx'
import { beatsInMeasure } from './writing.ts'

const OCTAVE = 12
// How far a key moves a note in time, or stretches it.
const NUDGE_SECONDS = 0.01
const ADDED_SECONDS = 0.4
const ZOOM = 1.5

const IS_TOUCHED = matchMedia('(pointer: coarse)').matches

function inWords(chosen: TakeNote[], count: number): string {
  const [first] = chosen
  if (!first) return `${count} ${count === 1 ? 'note' : 'notes'}`
  if (chosen.length > 1) return `${chosen.length} notes selected`
  const length = (first.end - first.start).toFixed(2)
  const doubt = first.isUnsure ? ', not sure' : ''
  return `${pitchName(first.midi)}, ${length} s${doubt}`
}

// The notes that were heard, put right by hand.
export function NotesStep({ opened, work, player, view }: StepProps) {
  const { worked, selected, chosen, select, change } = work
  const { notes, beats, time } = worked
  const [isPicking, setPicking] = useState(false)
  const unsure = notes.filter(({ isUnsure }) => isUnsure)
  const hasUnsure = chosen.some(({ isUnsure }) => isUnsure)

  function choose(note: TakeNote) {
    select(new Set([note.id]))
    view.show(note.start, note.end, note.midi)
    player.sound(note.midi)
  }

  // Goes to the next note, or with -1 the one before, and with `extend` keeps
  // those that were selected. With none selected it goes from the line.
  function walk(by: 1 | -1, extend = false) {
    const from = by === 1 ? chosen.at(-1) : chosen[0]
    const line = player.line()
    const isBeyond = ({ start }: TakeNote) =>
      by === 1 ? start >= line : start < line
    const next = from
      ? notes[notes.indexOf(from) + by]
      : by === 1
        ? notes.find(isBeyond)
        : notes.findLast(isBeyond)
    if (!next) return
    if (!extend) return choose(next)
    select(new Set([...selected, next.id]))
    view.show(next.start, next.end, next.midi)
  }

  function put(changed: TakeNote[]) {
    change({ notes: changed })
  }

  function lift(semitones: number) {
    const [first] = chosen
    const higher = moved(notes, selected, { semitones, seconds: 0 })
    put(higher)
    const midi = higher.find(({ id }) => id === first?.id)?.midi
    if (first && midi !== undefined) {
      view.show(first.start, first.end, midi)
      player.sound(midi)
    }
  }

  function nudge(seconds: number) {
    put(moved(notes, selected, { semitones: 0, seconds }))
  }

  function add(at: number, midi: number) {
    const start = Math.max(0, at)
    const next = notes.find((note) => note.start > start)
    const end = Math.min(start + ADDED_SECONDS, next?.start ?? Infinity)
    const length = Math.max(ADDED_SECONDS / 4, end - start)
    const added = withNote(notes, { midi, start, end: start + length })
    change({ notes: added.notes }, new Set([added.id]))
    player.sound(midi)
  }

  // At the line, and at the pitch of the note that is nearest to it.
  function addAtLine() {
    const at = player.line()
    const near = notes.reduce<TakeNote | undefined>(
      (best, note) =>
        !best || Math.abs(note.start - at) < Math.abs(best.start - at)
          ? note
          : best,
      undefined,
    )
    add(at, near?.midi ?? 72)
    view.show(at)
  }

  const acts = {
    split: () => put(split(notes, selected, player.line())),
    join: () => {
      const whole = joined(notes, selected)
      if (whole) change({ notes: whole.notes }, new Set([whole.id]))
    },
    delete: () => change({ notes: without(notes, selected) }, new Set()),
    // A doubt is over once somebody says the note is right.
    keep: () => put(withSure(notes, selected)),
    doubt: () => {
      const from = chosen.at(-1)?.start ?? -Infinity
      const next = unsure.find(({ start }) => start > from) ?? unsure[0]
      if (next) choose(next)
    },
  }
  const ifAny = (act: () => void) => () => {
    if (chosen.length > 0) act()
  }

  useToolKeys({
    ' ': player.toggle,
    arrowleft: () => walk(-1),
    arrowright: () => walk(1),
    'Shift+arrowleft': () => walk(-1, true),
    'Shift+arrowright': () => walk(1, true),
    arrowup: ifAny(() => lift(1)),
    arrowdown: ifAny(() => lift(-1)),
    'Shift+arrowup': ifAny(() => lift(OCTAVE)),
    'Shift+arrowdown': ifAny(() => lift(-OCTAVE)),
    'Alt+arrowleft': ifAny(() => nudge(-NUDGE_SECONDS)),
    'Alt+arrowright': ifAny(() => nudge(NUDGE_SECONDS)),
    'Alt+Shift+arrowleft': ifAny(() =>
      put(stretched(notes, selected, 'end', -NUDGE_SECONDS)),
    ),
    'Alt+Shift+arrowright': ifAny(() =>
      put(stretched(notes, selected, 'end', NUDGE_SECONDS)),
    ),
    s: ifAny(acts.split),
    j: ifAny(acts.join),
    k: ifAny(acts.keep),
    n: addAtLine,
    // As in a score, where it is for what is in doubt.
    '!': acts.doubt,
    delete: ifAny(acts.delete),
    backspace: ifAny(acts.delete),
    u: work.undo,
    'Shift+u': work.redo,
    'Ctrl+z': work.undo,
    'Ctrl+Shift+z': work.redo,
    'Ctrl+y': work.redo,
    'Ctrl+a': () => select(new Set(notes.map(({ id }) => id))),
    escape: () => select(new Set()),
    '+': () => view.zoom(ZOOM),
    '=': () => view.zoom(ZOOM),
    '-': () => view.zoom(1 / ZOOM),
  })

  const isNone = chosen.length === 0
  return (
    <>
      <Timeline
        label="The notes over the wave"
        view={view}
        peaks={opened.peaks}
        notes={notes}
        selected={selected}
        beats={
          beats && {
            map: beats,
            count: beatsInMeasure(time),
            isSet: false,
            chosen: undefined,
          }
        }
        isPicking={isPicking}
        line={player.line}
        isPlaying={player.isPlaying}
        onSelect={select}
        onNotes={put}
        onAdd={add}
        onBeats={() => undefined}
        onBeatChosen={() => undefined}
        onLine={player.moveLine}
        onPitch={player.sound}
      />
      <Overview
        view={view}
        peaks={opened.peaks}
        notes={notes}
        line={player.line}
        isPlaying={player.isPlaying}
      />
      <div className="take-said">
        <p role="status">{inWords(chosen, notes.length)}</p>
        {hasUnsure && (
          <button
            aria-keyshortcuts="K"
            aria-description="This note is right (K)"
            onClick={acts.keep}
          >
            Keep
          </button>
        )}
        {unsure.length > 0 && (
          <button
            aria-keyshortcuts="!"
            aria-description="Next unsure note (!)"
            onClick={acts.doubt}
          >
            {unsure.length} unsure
          </button>
        )}
        {IS_TOUCHED && (
          <button
            aria-pressed={isPicking}
            aria-description="Select several notes"
            onClick={() => setPicking(!isPicking)}
          >
            Select
          </button>
        )}
        <div className="segmented" role="group" aria-label="Zoom">
          <button aria-label="Zoom out" onClick={() => view.zoom(1 / ZOOM)}>
            −
          </button>
          <button aria-label="Zoom in" onClick={() => view.zoom(ZOOM)}>
            +
          </button>
        </div>
      </div>
      <div className="take-edits" role="group" aria-label="Correct the notes">
        <button
          aria-keyshortcuts="U"
          aria-description="Undo (U)"
          disabled={!work.canUndo}
          onClick={work.undo}
        >
          <Icon name="undo" />
          <span>Undo</span>
        </button>
        <button
          aria-keyshortcuts="Shift+U"
          aria-description="Redo (Shift+U)"
          disabled={!work.canRedo}
          onClick={work.redo}
        >
          <Icon name="redo" />
          <span>Redo</span>
        </button>
        <button
          aria-keyshortcuts="N"
          aria-description="Add a note (N)"
          onClick={addAtLine}
        >
          <Icon name="plus" />
          <span>Add</span>
        </button>
        <button
          aria-keyshortcuts="S"
          aria-description="Cut in two (S)"
          disabled={isNone}
          onClick={acts.split}
        >
          <Icon name="split" />
          <span>Split</span>
        </button>
        <button
          aria-keyshortcuts="J"
          aria-description="Make one note (J)"
          disabled={isNone}
          onClick={acts.join}
        >
          <Icon name="join" />
          <span>Join</span>
        </button>
        <button
          aria-keyshortcuts="Delete"
          disabled={isNone}
          onClick={acts.delete}
        >
          <Icon name="erase" />
          <span>Delete</span>
        </button>
      </div>
    </>
  )
}
