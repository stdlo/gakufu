import { partAt, soundOf } from '@gakufu/core'
import { isImported } from '@gakufu/playback'
import { useEffect, useState } from 'react'
import { listSoundfonts, type KeptSoundfont } from './db.ts'
import { partAtSelection } from './editor.ts'
import { ImportedSounds } from './ImportedSounds.tsx'
import { partInWords } from './instrument.ts'
import { commandById } from './lookup.ts'
import { hearSound } from './playback.ts'
import { SoundRow } from './SoundRow.tsx'
import { detailOf, SOUND_CHOICES, SOUND_NAMES } from './sounds.ts'
import { useEditor } from './store.ts'
import type { Run } from './Tool.tsx'

// The sound of the part the selection is in, by its instrument, folded: that it
// holds for all of the score, and each of the app's, with a button that chooses
// it and one that plays a few notes in it first, and those of the soundfonts
// the user has imported. It is one of the score's own settings.
export function Sounds(props: { run: Run }) {
  const part = useEditor((editor) =>
    partAt(editor.score, partAtSelection(editor)),
  )
  const player = useEditor((editor) =>
    partInWords(editor.score.parts, partAtSelection(editor)),
  )
  // Not known until the browser has said.
  const [kept, setKept] = useState<KeptSoundfont[]>()
  const { instrument } = part
  const sound = soundOf(part)
  const imported = isImported(sound) ? sound : undefined
  const isMissing = kept && !kept.some(({ id }) => id === imported?.font)
  useEffect(() => {
    void listSoundfonts().then(setKept)
  }, [])
  return (
    <details className="sounds" data-setting="sound">
      <summary>
        Sound of the {player}
        <span className="detail">
          {isImported(sound) ? sound.name : SOUND_NAMES[sound]}
        </span>
      </summary>
      <p className="detail">For the whole score</p>
      {imported && (
        <SoundRow
          name={imported.name}
          detail={isMissing ? 'Not in this browser' : imported.fontName}
          isChosen
          onChoose={() => undefined}
          onHear={() => void hearSound({ sound: imported, instrument })}
        />
      )}
      {SOUND_CHOICES.map((choice) => {
        const command = commandById(`sound-${choice}`)
        return (
          <SoundRow
            key={choice}
            name={SOUND_NAMES[choice]}
            detail={detailOf(choice)}
            title={command.title}
            isChosen={choice === sound}
            onChoose={() => props.run(command)}
            onHear={() => void hearSound({ sound: choice, instrument })}
          />
        )
      })}
      <ImportedSounds
        run={props.run}
        chosen={imported}
        instrument={instrument}
        kept={kept ?? []}
        list={() => listSoundfonts().then(setKept)}
      />
    </details>
  )
}
