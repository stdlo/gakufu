import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'

// A part of the app that is in files of its own, once `load` has fetched it, or
// what `refused` makes of why it could not be. The signal is aborted when it is
// left.
export function Fetched(props: {
  load: (left: AbortSignal) => Promise<ReactNode>
  refused: (why: string) => ReactNode
}) {
  const [part, setPart] = useState<ReactNode>(null)
  const load = useEffectEvent(props.load)
  const refused = useEffectEvent(props.refused)
  useEffect(() => {
    const leaving = new AbortController()
    const { signal } = leaving
    const show = (fetched: ReactNode) => {
      if (!signal.aborted) setPart(fetched)
    }
    load(signal).then(show, (error: unknown) =>
      show(refused(error instanceof Error ? error.message : String(error))),
    )
    return () => leaving.abort()
  }, [])
  return part
}
