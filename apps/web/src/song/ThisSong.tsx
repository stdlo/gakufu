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
import { Transpose } from '../chords/Transpose.tsx'
import { Fold } from '../Fold.tsx'
import { OpenKeptMark } from '../OpenKeptMark.tsx'
import { Options, WaysByTouch } from '../Options.tsx'
import { usePointer } from '../pointer.ts'
import { CHOICES, chooseSetting, useSettings } from '../settings.ts'
import { ToolsButton } from '../ToolsButton.tsx'
import { TypedField } from '../TypedField.tsx'
import { commonStrums } from './commonStrums.ts'
import type { RiffPlace } from './conversions.ts'
import type { Goer, Going } from './going.ts'
import { HowPlayed, Sounds } from './HowPlayed.tsx'
import { SONG_ACTIONS, type SongAction } from './songActions.ts'
import { TRANSPOSE, type Changed } from './songLine.ts'
import { transposedBy, WordSizes } from './SongTools.tsx'
import { StrumArrows } from './StrumArrows.tsx'

// Changes the song, and says whether it could.
type Change = (change: (song: Song) => Changed) => boolean

function Names(props: {
  song: Song
  onChange: Change
  onRefused: (why: string) => void
}) {
  const { song, onChange, onRefused } = props
  const name = (fields: { title: string } | { artist: string | undefined }) =>
    onChange((song) => ({ song: withFields(song, fields), told: [] }))
  return (
    <>
      <TypedField
        label="Title"
        value={song.title}
        onTyped={(typed) => {
          if (typed) return name({ title: textThatFits('title', typed) })
          onRefused('A song needs a title.')
          return false
        }}
      />
      <TypedField
        label="Artist"
        value={song.artist ?? ''}
        onTyped={(typed) =>
          name({ artist: textThatFits('composer', typed) || undefined })
        }
      />
    </>
  )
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
      <label className="setting">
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
      <button type="submit" aria-description="Other chords, the same key">
        Same key
      </button>
      <button
        type="button"
        aria-description="The same chords, another key"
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
    <Fold name="Strum pattern">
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
    </Fold>
  )
}

// How many columns the song has on paper.
function Columns() {
  const { songColumns } = useSettings()
  return (
    <div className="setting">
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
  )
}

type ThisSongProps = {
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
  onDuration: (duration: number | undefined) => boolean
  onHear: (sound: Sound) => void
  // Says why nothing was done, or with nothing that this is over.
  onNotice: (notice: string | undefined) => void
  onFind: () => void
}

// How the song is played, and for a finger how large its words are and its key,
// which the mouse has over the sheet, what is done with it, each a plain button, and under
// that what is set for it. A song from a link has only what works while it is
// not kept.
function SongPart(props: ThisSongProps & { isOpen: boolean }) {
  const { song, isLinked, isOpen, onChange, onDo } = props
  const isByTouch = usePointer() === 'touch'
  return (
    <>
      <HowPlayed
        song={song}
        goer={props.goer}
        going={props.going}
        onChange={onChange}
        onDuration={props.onDuration}
        onRefused={props.onNotice}
      />
      {isByTouch && (
        <fieldset className="settings own-settings">
          <legend>Words and key</legend>
          <div className="setting">
            <span>Size of the words</span>
            <WordSizes />
          </div>
          <Transpose
            semitones={transposedBy(song)}
            onChange={(to) => {
              const by = String(to - transposedBy(song))
              const { change } = TRANSPOSE.read(by, song)
              if (change) onChange(change)
            }}
          />
        </fieldset>
      )}
      <div className="actions">
        {SONG_ACTIONS.map((action) => (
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
      <fieldset className="settings">
        <legend>
          This song
          <OpenKeptMark id={song.id} />
        </legend>
        {!isLinked && (
          <Names song={song} onChange={onChange} onRefused={props.onNotice} />
        )}
        {/* A fret that was chosen and not set is not the capo once it closes. */}
        <Capo key={`${song.capo} ${isOpen}`} song={song} onChange={onChange} />
        <Columns />
        {!isLinked && <StrumPatterns song={song} onChange={onChange} />}
        <Sounds onHear={props.onHear} />
        {props.riffs.length > 0 && (
          <Fold name="Make a score of a riff">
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
          </Fold>
        )}
      </fieldset>
    </>
  )
}

// What the open song gives Options: everything about it that is not on its
// sheet.
export function ThisSong(props: ThisSongProps) {
  const { notice, onNotice } = props
  const [isOpen, setOpen] = useState(false)

  return (
    <Options
      own={{
        name: 'This song',
        holds: <SongPart {...props} isOpen={isOpen} />,
      }}
      ways={
        <>
          <WaysByTouch>
            <button className="tool" onClick={props.onFind}>
              Find
            </button>
          </WaysByTouch>
          <ToolsButton />
        </>
      }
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
      onClose={() => setOpen(false)}
    />
  )
}
