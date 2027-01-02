import type { Sound } from '@gakufu/core'
import { durationText, durationTyped, type Song } from '@gakufu/song'
import { secondsToPlay } from '@gakufu/song/play'
import { useMemo } from 'react'
import { CHOICES, chooseSetting } from '../settings.ts'
import { SoundRow } from '../SoundRow.tsx'
import { detailOf, SOUND_NAMES } from '../sounds.ts'
import { TypedField } from '../TypedField.tsx'
import { TEMPO, type Changed } from './songLine.ts'
import { useTimbre } from './useGoer.ts'

// How fast a song goes and how long it takes, which are kept with it.
export function TimeFields(props: {
  song: Song
  // Each says whether it was done.
  onChange: (change: (song: Song) => Changed) => boolean
  onDuration: (duration: number | undefined) => boolean
  onRefused: (why: string) => void
}) {
  const { song, onRefused } = props
  const { tempo, duration } = song
  const guess = useMemo(
    () => durationText(secondsToPlay({ ...song, duration: undefined })),
    [song],
  )
  return (
    <>
      <TypedField
        label="Tempo"
        placeholder="None"
        inputMode="numeric"
        value={tempo === undefined ? '' : String(Number(tempo.toFixed(2)))}
        onTyped={(typed) => {
          const { change, says } = TEMPO.read(typed || 'none', song)
          if (change) return props.onChange(change)
          onRefused(says)
          return false
        }}
      />
      <TypedField
        label="Scrolls in"
        placeholder={guess}
        value={duration === undefined ? '' : durationText(duration)}
        onTyped={(typed) => {
          const seconds = durationTyped(typed)
          if (typed && seconds === undefined) {
            onRefused('Type minutes and seconds, as 3:20.')
            return false
          }
          return props.onDuration(seconds)
        }}
      />
    </>
  )
}

// What the chords sound in: the guitar's sounds, or a piano's while its shapes
// are shown. It is kept on the device for every song.
export function Sounds({ onHear }: { onHear: (sound: Sound) => void }) {
  const { on, sound } = useTimbre()
  const setting = on === 'piano' ? 'songPiano' : 'songGuitar'
  return (
    <fieldset className="sounds">
      <legend>Sound of the chords</legend>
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
    </fieldset>
  )
}
