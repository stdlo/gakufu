import { useState } from 'react'
import { useUpdate } from './updates.ts'

// Says that a newer Gakufu is ready, with the reload that shows it, and
// when the open score can't be stored first, says so.
export function UpdateNotice() {
  const update = useUpdate()
  const [isPutOff, setPutOff] = useState(false)
  if (!update.isReady || isPutOff) return null
  return (
    <p className="update" role="status">
      {update.isRefused
        ? 'Not reloaded: the score could not be saved.'
        : 'A newer Gakufu is ready.'}{' '}
      <button onClick={update.reload}>Reload</button>
      <button onClick={() => setPutOff(true)}>Later</button>
    </p>
  )
}
