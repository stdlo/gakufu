import { soundOf } from '@gakufu/core'
import { partAtSelection } from './editor.ts'
import { commandById } from './lookup.ts'
import { hearSound } from './playback.ts'
import { detailOf, SOUND_CHOICES, SOUND_NAMES } from './sounds.ts'
import { useEditor } from './store.ts'
import type { Run } from './Tool.tsx'

// The sound of the part the selection is in: each sound with a button that
// chooses it and one that plays a few notes in it first. It is one of the
// score's own settings.
export function Sounds(props: { run: Run }) {
  const chosen = useEditor((editor) => {
    const part = editor.score.parts[partAtSelection(editor)]
    return part && soundOf(part)
  })
  return (
    <fieldset className="sounds" data-setting="sound">
      <legend>Sound of this part</legend>
      {SOUND_CHOICES.map((sound) => {
        const name = SOUND_NAMES[sound]
        const detail = detailOf(sound)
        const command = commandById(`sound-${sound}`)
        return (
          <div key={sound}>
            <button
              type="button"
              aria-label={`${name}, ${detail}`}
              aria-pressed={sound === chosen}
              title={command.title}
              onClick={() => props.run(command)}
            >
              <span>{name}</span>
              <span className="detail">{detail}</span>
            </button>
            <button
              type="button"
              aria-label={`Hear ${name}`}
              onClick={() => void hearSound(sound)}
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
