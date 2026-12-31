import { useState, type ReactNode } from 'react'
import {
  FINDING_WORDS,
  lookForNewer,
  NEWER_IS_READY,
  useUpdate,
  type Finding,
} from './updates.ts'

// The way to a newer build: the look for one, with what that found, and once
// one is ready the reload that shows it, over what it brings. The two are one
// button, so that who pressed it with a key is still on it.
export function NewerBuild(props: { brings: ReactNode }) {
  const { isReady, isRefused, canLook, reload } = useUpdate()
  const [finding, setFinding] = useState<Finding>()
  if (!isReady && !canLook) return null
  const ready = isRefused
    ? 'Not reloaded: the score could not be saved.'
    : NEWER_IS_READY
  return (
    <>
      <div className="newer">
        <button
          onClick={isReady ? reload : () => void lookForNewer(setFinding)}
        >
          {isReady ? 'Reload' : 'Look for a newer one'}
        </button>
        <span role="status" className={isReady ? 'ready' : undefined}>
          {isReady ? ready : finding && FINDING_WORDS[finding]}
        </span>
      </div>
      {isReady && props.brings}
    </>
  )
}
