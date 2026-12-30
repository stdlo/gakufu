import type { Sound } from '@gakufu/core'
import { durationText, durationTyped, type Song } from '@gakufu/song'
import { secondsToPlay } from '@gakufu/song/play'
import { useMemo, useState } from 'react'
import { CHOICES, chooseSetting } from '../settings.ts'
import { SoundRow } from '../SoundRow.tsx'
import { detailOf, SOUND_NAMES } from '../sounds.ts'
import { Speed } from '../Speed.tsx'
import type { Goer, Going } from './going.ts'
import { TEMPO, type Changed } from './songLine.ts'
import { useTimbre } from './useGoer.ts'

// A field that sets what is typed in it once its button is pressed.
function Asked(props: {
  label: string
  placeholder: string
  value: string
  inputMode: 'numeric' | 'text'
  onSet: (typed: string) => void
}) {
  const { label, value } = props
  const [typed, setTyped] = useState(value)
  return (
    <form
      className="asked"
      onSubmit={(event) => {
        event.preventDefault()
        props.onSet(typed.trim())
      }}
    >
      <label className="field">
        <span>{label}</span>
        <input
          inputMode={props.inputMode}
          autoComplete="off"
          placeholder={props.placeholder}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      </label>
      <button type="submit" aria-label={`Set ${label.toLowerCase()}`}>
        Set
      </button>
    </form>
  )
}

// How a song is played and scrolls. Its tempo and how long it takes are kept
// with it, and the rest is as ever each time it is opened.
export function HowPlayed(props: {
  song: Song
  goer: Goer
  going: Going
  onChange: (change: (song: Song) => Changed) => void
  onDuration: (duration: number | undefined) => void
  onRefused: (why: string) => void
}) {
  const { song, goer, going, onRefused } = props
  const { tempo, duration } = song
  const guess = useMemo(
    () => durationText(secondsToPlay({ ...song, duration: undefined })),
    [song],
  )
  return (
    <div className="playing">
      <Speed speed={going.speed} onChange={goer.setSpeed} />
      <label className="check">
        <input
          type="checkbox"
          checked={going.countsIn}
          onChange={(event) => goer.setCountsIn(event.target.checked)}
        />
        <span>Count-in</span>
      </label>
      <Asked
        key={`tempo ${tempo}`}
        label="Tempo"
        placeholder="None"
        inputMode="numeric"
        value={String(tempo ?? '')}
        onSet={(typed) => {
          const { change, says } = TEMPO.read(typed || 'none', song)
          if (change) props.onChange(change)
          else onRefused(says)
        }}
      />
      <Asked
        key={`duration ${duration}`}
        label="Scrolls in"
        placeholder={guess}
        // A phone's keys for numbers have no colon.
        inputMode="text"
        value={duration === undefined ? '' : durationText(duration)}
        onSet={(typed) => {
          const seconds = durationTyped(typed)
          if (typed && seconds === undefined) {
            onRefused('Type minutes and seconds, as 3:20.')
          } else props.onDuration(seconds)
        }}
      />
    </div>
  )
}

// What the chords sound in: the guitar's sounds, or a piano's while its shapes
// are shown. It is kept on the device for every song.
export function Sounds({ onHear }: { onHear: (sound: Sound) => void }) {
  const { on, sound } = useTimbre()
  const setting = on === 'piano' ? 'songPiano' : 'songGuitar'
  return (
    <details className="sounds">
      <summary>
        Sound
        <span className="detail">{SOUND_NAMES[sound]}</span>
      </summary>
      {CHOICES[setting].map((choice) => (
        <SoundRow
          key={choice}
          name={SOUND_NAMES[choice]}
          detail={detailOf(choice)}
          isChosen={choice === sound}
          onChoose={() => chooseSetting(setting, choice)}
          onHear={() => onHear(choice)}
        />
      ))}
    </details>
  )
}
