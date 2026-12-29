import { soundOf, type Sound } from '@gakufu/core'
import { isSampled } from '@gakufu/playback'
import { useState } from 'react'
import { partAtSelection } from './editor.ts'
import { commandById } from './lookup.ts'
import { fetchSound, hearSound } from './playback.ts'
import {
  chooseSound,
  notFetchedNotice,
  notHeardNotice,
  sizeOf,
  SOUND_CHOICES,
  SOUND_NAMES,
} from './sounds.ts'
import { update, useEditor } from './store.ts'

// The sound of the part the selection is in: each sound with a button that
// chooses it and one that plays a few notes in it first. It is one of the
// score's own settings, and reads and changes the open score by itself.
export function Sounds() {
  const chosen = useEditor((editor) => {
    const part = editor.score.parts[partAtSelection(editor)]
    return part && soundOf(part)
  })
  // What is said of a sound whose recordings couldn't be fetched.
  const [problem, setProblem] = useState<string>()

  const choose = async (sound: Sound) => {
    update((editor) => chooseSound(editor, sound))
    const isHere = await fetchSound(sound)
    setProblem(isHere ? undefined : notFetchedNotice(sound))
  }
  const hear = async (sound: Sound) => {
    const isHeard = await hearSound(sound)
    setProblem(isHeard ? undefined : notHeardNotice(sound))
  }

  return (
    <fieldset className="sounds" data-setting="sound">
      <legend>Sound of this part</legend>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {SOUND_CHOICES.map((sound) => {
        const name = SOUND_NAMES[sound]
        const detail = isSampled(sound) ? sizeOf(sound) : 'Made here'
        return (
          <div key={sound}>
            <button
              type="button"
              aria-label={`${name}, ${detail}`}
              aria-pressed={sound === chosen}
              title={commandById(`sound-${sound}`).title}
              onClick={() => void choose(sound)}
            >
              <span>{name}</span>
              <span className="detail">{detail}</span>
            </button>
            <button
              type="button"
              aria-label={`Hear ${name}`}
              onClick={() => void hear(sound)}
            >
              Hear
            </button>
          </div>
        )
      })}
      <p>
        A sound with a size is recordings of the instrument, fetched when it is
        first heard or chosen and then kept on this device. Export MIDI names
        the part’s instrument, whatever its sound.
      </p>
    </fieldset>
  )
}
