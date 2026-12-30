import { textThatFits, type Sound } from '@gakufu/core'
import {
  HIGHEST_CAPO,
  timeOf,
  withCapo,
  withFields,
  type Song,
  type StrumPattern,
} from '@gakufu/song'
import { useState } from 'react'
import { OpenKeptMark } from '../OpenKeptMark.tsx'
import { Opener, Popover } from '../Popover.tsx'
import { usePointer } from '../pointer.ts'
import { CHOICES, chooseSetting, useSettings } from '../settings.ts'
import { commonStrums } from './commonStrums.ts'
import type { RiffPlace } from './conversions.ts'
import type { Goer, Going } from './going.ts'
import { HowPlayed, Sounds } from './HowPlayed.tsx'
import { MAKE_SCORE, SONG_ACTIONS, type SongAction } from './songActions.ts'
import type { Changed } from './songLine.ts'
import { StrumArrows } from './StrumArrows.tsx'

export const THIS_SONG = 'this-song'

const GIVING = SONG_ACTIONS.filter(
  (action) => !action.format && action !== MAKE_SCORE,
)

type Change = (change: (song: Song) => Changed) => void

function Names({ song, onChange }: { song: Song; onChange: Change }) {
  function name(field: 'title' | 'artist', input: HTMLInputElement) {
    const kind = field === 'title' ? 'title' : 'composer'
    const typed = textThatFits(kind, input.value.trim())
    // A song always has a title, and need not say whose it is.
    if (field === 'title' && !typed) input.value = song.title
    else if (typed !== (song[field] ?? '')) {
      onChange((song) => ({
        song: withFields(song, { [field]: typed || undefined }),
        told: [],
      }))
    }
  }
  const fields = [
    { field: 'title', label: 'Title' },
    { field: 'artist', label: 'Artist' },
  ] as const
  return fields.map(({ field, label }) => (
    <label key={field} className="field">
      <span>{label}</span>
      <input
        key={song[field]}
        defaultValue={song[field]}
        autoComplete="off"
        onBlur={(event) => name(field, event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur()
        }}
      />
    </label>
  ))
}

// The capo is moved with other chords under it, for the same sound, or with the
// same ones, which then sound higher or lower.
function Capo({ song, onChange }: { song: Song; onChange: Change }) {
  const { capo = 0 } = song
  const [fret, setFret] = useState(capo)
  return (
    <form
      className="asked"
      onSubmit={(event) => {
        event.preventDefault()
        onChange((song) => withCapo(song, fret, 'sound'))
      }}
    >
      <label className="field">
        <span>Capo</span>
        <select
          value={fret}
          onChange={(event) => setFret(Number(event.target.value))}
        >
          <option value={0}>None</option>
          {Array.from({ length: HIGHEST_CAPO }, (_, index) => (
            <option key={index} value={index + 1}>
              Fret {index + 1}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" title="Other chords, the same key">
        Same key
      </button>
      <button
        type="button"
        title="The same chords, another key"
        onClick={() => onChange((song) => withCapo(song, fret, 'shapes'))}
      >
        Same chords
      </button>
    </form>
  )
}

const WHOLE_SONG = 'Whole song'

// The patterns the song has, each to be taken away, and a few common ones to
// add, for all of it or for a section.
function StrumPatterns({ song, onChange }: { song: Song; onChange: Change }) {
  const { strums = [] } = song
  const [part, setPart] = useState(WHOLE_SONG)
  const time = timeOf(song)
  const names = song.sections.flatMap(({ name }) => name ?? [])

  function keep(patterns: StrumPattern[]) {
    onChange((song) => ({
      song: withFields(song, {
        strums: patterns.length > 0 ? patterns : undefined,
      }),
      told: [],
    }))
  }

  return (
    <details>
      <summary>Strum pattern</summary>
      <div className="strum-choices">
        {strums.map((pattern, index) => (
          <div key={index} className="strum-kept">
            <span>
              {pattern.part || 'Strum'}
              <StrumArrows pattern={pattern} time={time} />
            </span>
            <button
              aria-label={`Remove ${pattern.part || 'the pattern'}`}
              onClick={() => keep(strums.filter((one) => one !== pattern))}
            >
              Remove
            </button>
          </div>
        ))}
        <label className="field">
          <span>Add one for</span>
          <select
            value={part}
            onChange={(event) => setPart(event.target.value)}
          >
            {[...new Set([WHOLE_SONG, ...names])].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        {commonStrums(time).map((common, index) => (
          <button
            key={index}
            onClick={() =>
              // A part has one pattern, and another takes its place.
              keep([
                ...strums.filter((one) => one.part !== part),
                { ...common, part },
              ])
            }
          >
            <StrumArrows pattern={{ ...common, part }} time={time} />
          </button>
        ))}
      </div>
    </details>
  )
}

// The files for other programs, and paper, with how many columns that has.
function Export(props: { onDo: (action: SongAction) => void }) {
  const { songColumns } = useSettings()
  return (
    <details>
      <summary>Export</summary>
      <div className="actions">
        {SONG_ACTIONS.filter(({ format }) => format).map((action) => (
          <button
            key={action.does}
            className="tool"
            aria-label={action.label}
            onClick={() => props.onDo(action)}
          >
            {action.format}
          </button>
        ))}
      </div>
      <div className="field columns-on-paper">
        <span id="song-columns">Columns on paper</span>
        <div className="segmented" role="group" aria-labelledby="song-columns">
          {CHOICES.songColumns.map((columns) => (
            <button
              key={columns}
              aria-pressed={columns === songColumns}
              onClick={() => chooseSetting('songColumns', columns)}
            >
              {columns}
            </button>
          ))}
        </div>
      </div>
    </details>
  )
}

// Everything about the open song that is not on its sheet, as “This score” has
// it for a score. A song from a link has only what works while it is not kept.
export function ThisSong(props: {
  song: Song
  isLinked: boolean
  goer: Goer
  going: Going
  // What was last said, which its foot would say behind this.
  notice: string | undefined
  onChange: Change
  onDo: (action: SongAction) => void
  onDuplicate: () => void
  riffs: RiffPlace[]
  onRiff: (riff: RiffPlace) => void
  onDuration: (duration: number | undefined) => void
  onHear: (sound: Sound) => void
  // Says why nothing was done, or with nothing that this is over.
  onNotice: (notice: string | undefined) => void
  onCommands: () => void
}) {
  const { song, isLinked, notice, onChange, onDo, onNotice } = props
  const [isOpen, setOpen] = useState(false)
  const isByTouch = usePointer() === 'touch'

  return (
    <Popover
      id={THIS_SONG}
      title="This song"
      about="song"
      refusal={
        isOpen &&
        notice && (
          <div className="refusal">
            <p className="notice" role="status">
              {notice}
            </p>
          </div>
        )
      }
      // What was said before it opened is not about what is done here.
      onOpen={() => {
        onNotice(undefined)
        setOpen(true)
      }}
      onClose={() => {
        onNotice(undefined)
        setOpen(false)
      }}
    >
      <p className="detail">
        <span className="typed">
          {[song.title, song.artist].filter(Boolean).join(' · ')}
        </span>
        <OpenKeptMark id={song.id} />
      </p>
      <div className="actions">
        {GIVING.map((action) => (
          <button
            key={action.does}
            className="tool"
            onClick={() => onDo(action)}
          >
            {action.label}
          </button>
        ))}
        {!isLinked && (
          <button className="tool" onClick={props.onDuplicate}>
            Duplicate
          </button>
        )}
      </div>
      <Export onDo={onDo} />
      <div className="actions">
        <button className="tool" onClick={() => onDo(MAKE_SCORE)}>
          {MAKE_SCORE.label}
        </button>
      </div>
      {props.riffs.length > 0 && (
        <details>
          <summary>Make a score of a riff</summary>
          <div className="actions">
            {props.riffs.map((riff) => (
              <button
                key={`${riff.section} ${riff.line}`}
                className="tool"
                onClick={() => props.onRiff(riff)}
              >
                {riff.name}
              </button>
            ))}
          </div>
        </details>
      )}
      <HowPlayed
        song={song}
        goer={props.goer}
        going={props.going}
        onChange={onChange}
        onDuration={props.onDuration}
        onRefused={onNotice}
      />
      {!isLinked && <Names song={song} onChange={onChange} />}
      <Capo key={`capo ${song.capo}`} song={song} onChange={onChange} />
      <Sounds onHear={props.onHear} />
      {!isLinked && <StrumPatterns song={song} onChange={onChange} />}
      <div className="actions">
        <Opener popover="options" className="tool">
          Options
        </Opener>
        {isByTouch && (
          <>
            <button className="tool" onClick={props.onCommands}>
              Commands
            </button>
            <Opener popover="help" className="tool">
              Help
            </Opener>
          </>
        )}
      </div>
    </Popover>
  )
}
