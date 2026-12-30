import { soundState } from '@gakufu/playback'
import { useEffect, useState } from 'react'
import { BUILD_NAME } from './buildName.ts'

function whereItRuns(): string {
  const isInstalled = window.matchMedia('(display-mode: standalone)').matches
  return `Gakufu ${BUILD_NAME}, ${isInstalled ? 'installed' : 'in a browser'}`
}

// The state of the sound as it is when this is shown, as text to copy.
export function SoundState() {
  const [state, setState] = useState<string>()
  const [note, setNote] = useState<'copied' | 'refused'>()
  useEffect(() => {
    let isGone = false
    void soundState().then((lines) => {
      if (!isGone) setState([whereItRuns(), ...lines].join('\n'))
    })
    return () => {
      isGone = true
    }
  }, [])
  if (state === undefined) return null

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      setNote('copied')
    } catch {
      setNote('refused')
    }
  }

  return (
    <>
      <pre className="sound-state">{state}</pre>
      <button type="button" onClick={() => void copy(state)}>
        Copy the sound’s state
      </button>
      {note === 'copied' && <p role="status">The state is copied.</p>}
      {note === 'refused' && (
        <p className="problem" role="alert">
          Not copied. Select the text, then copy it.
        </p>
      )}
    </>
  )
}
