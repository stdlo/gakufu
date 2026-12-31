import { useState, type ReactNode } from 'react'
import { lookForNewer, useUpdate, type Finding } from './updates.ts'

const SAYS: Record<Finding, string> = {
  looking: 'Looking.',
  loading: 'Loading a newer one.',
  newest: 'This is the newest.',
  offline: 'No network.',
  unanswered: 'No answer. Check the network.',
  notLoaded: 'The newer one didn’t load. Check the network.',
}

// The way to a newer build: the look for one, with what that found, and once
// one is ready the reload that shows it, over what it brings. The two are one
// button, so that who pressed it with a key is still on it.
export function NewerBuild(props: { brings: ReactNode }) {
  const { isReady, isRefused, canLook, reload } = useUpdate()
  const [finding, setFinding] = useState<Finding>()
  if (!isReady && !canLook) return null
  const ready = isRefused
    ? 'Not reloaded: the score could not be saved.'
    : 'A newer Gakufu is ready.'
  return (
    <>
      <div className="newer">
        <button
          onClick={isReady ? reload : () => void lookForNewer(setFinding)}
        >
          {isReady ? 'Reload' : 'Look for a newer one'}
        </button>
        <span role="status" className={isReady ? 'ready' : undefined}>
          {isReady ? ready : finding && SAYS[finding]}
        </span>
      </div>
      {isReady && props.brings}
    </>
  )
}
