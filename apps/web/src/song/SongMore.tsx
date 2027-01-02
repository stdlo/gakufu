import type { Sound } from '@gakufu/core'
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
import { found } from '../finding.ts'
import { AppRow, MoreAbout } from '../more/AppSheet.tsx'
import { Finder } from '../more/Finder.tsx'
import { Items, Onward, pagesOf } from '../more/rows.tsx'
import { MORE } from '../more/Sheet.tsx'
import { nameOfKey } from '../musicKeys.ts'
import { OpenKeptMark } from '../OpenKeptMark.tsx'
import { pieceItems } from '../pieceItems.ts'
import { CHOICES, chooseSetting, useSettings } from '../settings.ts'
import { Switch } from '../Setting.tsx'
import { Speed } from '../Speed.tsx'
import { TOOLS_PAGE, ToolsRow } from '../ToolsButton.tsx'
import { commonStrums } from './commonStrums.ts'
import type { RiffPlace } from './conversions.ts'
import type { Goer, Going } from './going.ts'
import { Sounds, TimeFields } from './HowPlayed.tsx'
import { Names, type Change } from './Names.tsx'
import {
  MAKE_SCORE,
  SHARE,
  SONG_COPIES,
  type SongAction,
} from './songActions.ts'
import type { SongCommand } from './songCommands.ts'
import { TRANSPOSE } from './songLine.ts'
import { transposedBy, WordSizes } from './SongTools.tsx'
import { StrumArrows } from './StrumArrows.tsx'

// The capo is moved with other chords under it, for the same sound, or with the
// same ones, which then sound higher or lower.
function Capo({ song, onChange }: { song: Song; onChange: Change }) {
  const { capo = 0 } = song
  const [fret, setFret] = useState(capo)
  return (
    <form
      className="capo"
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
    <fieldset>
      <legend>Strum pattern</legend>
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
    </fieldset>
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

// The pages of the sheet, each by the name of the row that goes there.
const NAMED = 'Name, artist, and tempo'
const SOUND = 'Sound and strumming'
const LAYOUT = 'Lines and layout'

// The sheet about the open song: what is done with it, and what is set for it that
// is not on its page. A song from a link has only what works while it is not kept.
export function SongMore(props: {
  song: Song
  isLinked: boolean
  goer: Goer
  going: Going
  // Everything that is found by typing.
  commands: SongCommand[]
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
}) {
  const { song, isLinked, goer, going, notice, onChange, onNotice } = props
  const [isOpen, setOpen] = useState(false)
  const itemOf = (action: SongAction) => ({
    label: action.label,
    picture: action.picture,
    run: () => props.onDo(action),
  })
  const items = pieceItems({
    share: () => props.onDo(SHARE),
    copies: SONG_COPIES.map(itemOf),
    turns: [
      itemOf(MAKE_SCORE),
      ...props.riffs.map((riff) => ({
        label: `Score of the riff: ${riff.name}`,
        picture: 'guitar' as const,
        run: () => props.onRiff(riff),
      })),
    ],
    duplicate: isLinked ? undefined : props.onDuplicate,
  })
  const named = (
    <div className="settings">
      <Names song={song} onChange={onChange} onRefused={onNotice} />
      <TimeFields
        song={song}
        onChange={onChange}
        onDuration={props.onDuration}
        onRefused={onNotice}
      />
    </div>
  )
  const sound = (
    <>
      <div className="settings">
        <Switch
          name="Count-in"
          isOn={going.countsIn}
          onTurn={goer.setCountsIn}
        />
      </div>
      <Sounds onHear={props.onHear} />
      {!isLinked && <StrumPatterns song={song} onChange={onChange} />}
    </>
  )
  const layout = (
    <div className="settings">
      <div className="setting">
        <span>Size of the words</span>
        <WordSizes />
      </div>
      <Columns />
    </div>
  )

  return (
    <MoreAbout
      title={song.title}
      beside={<OpenKeptMark id={song.id} />}
      pages={[
        ...pagesOf(items),
        ...(isLinked ? [] : [{ name: NAMED, holds: named }]),
        { name: SOUND, holds: sound },
        { name: LAYOUT, holds: layout },
        TOOLS_PAGE,
      ]}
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
    >
      <Finder
        find={(text) =>
          found(props.commands, text).map((command) => ({
            thing: command,
            row: { title: command.title, keys: command.keys },
            asks: command.ask,
          }))
        }
        onRun={(command, answer) => {
          document.getElementById(MORE)?.hidePopover()
          command.run(answer)
        }}
      >
        <Items items={items} />
        <div className="settings">
          <Transpose
            semitones={transposedBy(song)}
            named={song.key && nameOfKey(song.key)}
            onChange={(to) => {
              const by = String(to - transposedBy(song))
              const { change } = TRANSPOSE.read(by, song)
              if (change) onChange(change)
            }}
          />
          <Capo key={song.capo} song={song} onChange={onChange} />
          <Speed speed={going.speed} onChange={goer.setSpeed} />
          {!isLinked && <Onward page={NAMED} />}
          <Onward page={SOUND} />
          <Onward page={LAYOUT} />
          <ToolsRow />
          <AppRow />
        </div>
      </Finder>
    </MoreAbout>
  )
}
