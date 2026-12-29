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
    <p className="update" role="status">
      The {LOOKS[unfetched].name} look could not be fetched. Check the network,
      then reload. <button onClick={() => location.reload()}>Reload</button>
      <button onClick={() => setPassed(unfetched)}>Later</button>
    </p>
  )
}
