import { useEffect, useRef, useState } from 'react'
import { Icon } from './icons.tsx'
import { watchPulls, type Pull } from './pulling.ts'
import { REFRESHING, useCanRefresh } from './refreshing.ts'

// What shows between the library's row and its list while a finger pulls the
// list down, where that brings the app up to date: an arrow down in a ring that closes as it is pulled, and turns up
// once letting go will do it, then a ring that goes round, and then in words
// how it ended. The list is what comes after it on the page.
export function PullSign() {
  const canRefresh = useCanRefresh()
  const sign = useRef<HTMLDivElement>(null)
  const [pull, setPull] = useState<Pull>()
  // What the sign says stays on it while the list goes back over it.
  const [isGoingBack, setGoingBack] = useState(false)
  useEffect(() => {
    const library = sign.current?.parentElement
    if (!library) return
    return watchPulls(library, canRefresh, (next) => {
      setGoingBack(next?.at === 'back')
      if (next?.at !== 'back') setPull(next)
    })
  }, [canRefresh])
  const isPulled = pull?.at === 'pulled' || pull?.at === 'far'
  return (
    <div
      ref={sign}
      className="pull"
      data-at={isGoingBack ? 'back' : pull?.at}
      role="status"
    >
      <div className="pull-sign">
        {isPulled && (
          <span className="pull-ring" data-far={pull.at === 'far' || undefined}>
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <circle cx="16" cy="16" r="15" pathLength="1" />
            </svg>
            <Icon name="down" />
          </span>
        )}
        {pull?.at === 'busy' && (
          <>
            <Icon name="turning" />
            <span>{REFRESHING}</span>
          </>
        )}
        {pull?.at === 'told' && (
          <>
            {pull.refreshed.isWell && <Icon name="check" />}
            <span>{pull.refreshed.says}</span>
          </>
        )}
      </div>
    </div>
  )
}
