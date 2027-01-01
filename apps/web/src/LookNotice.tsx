import { useState } from 'react'
import { LOOKS, type LookName } from './looks.ts'
import { useUnfetchedLook } from './settings.ts'

// Says that the look that was chosen could not be fetched, so the page
// wears another.
export function LookNotice() {
  const unfetched = useUnfetchedLook()
  const [passed, setPassed] = useState<LookName>()
  if (!unfetched || passed === unfetched) return null
  return (
    <p className="update" data-lies-over="notice" role="status">
      The {LOOKS[unfetched].name} look didn’t load. Check the network.{' '}
      <button onClick={() => location.reload()}>Reload</button>
      <button onClick={() => setPassed(unfetched)}>Later</button>
    </p>
  )
}
