import { handoverIn } from '@gakufu/place'
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { loadCamera, NotFetched } from '../lazy.ts'
import { PLAIN, typedIn } from './panelParts.tsx'

// Takes the code that a synced device shows, by the camera or typed. A code
// that was scanned says at which server it is good.
export function ScanCode(props: {
  isBusy: boolean
  // Why the last code was not taken, which no longer matters once another is
  // looked for.
  refusal: ReactNode
  onCode: (code: string, address?: string) => void
}) {
  const { isBusy, refusal, onCode } = props
  const video = useRef<HTMLVideoElement>(null)
  const [isLooking, setLooking] = useState(true)
  const [problem, setProblem] = useState<string>()
  const take = useEffectEvent(onCode)

  useEffect(() => {
    if (!isLooking) return
    const closed = new AbortController()
    async function look() {
      const { readWithCamera } = await loadCamera()
      if (!video.current) return
      const found = await readWithCamera(
        video.current,
        handoverIn,
        closed.signal,
      )
      setLooking(false)
      take(found.code, found.address)
    }
    look().catch((error: unknown) => {
      if (closed.signal.aborted) return
      setLooking(false)
      setProblem(
        error instanceof NotFetched
          ? error.message
          : 'The camera can’t be used. Type the code.',
      )
    })
    return () => closed.abort()
  }, [isLooking])

  return (
    <>
      <p>On your synced device: Options, “Syncing”, “Add a device”.</p>
      <video
        ref={video}
        className="scanner"
        hidden={!isLooking}
        aria-label="What the camera sees"
        muted
        playsInline
      />
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {!isLooking && (
        <button
          disabled={isBusy}
          onClick={() => {
            setProblem(undefined)
            setLooking(true)
          }}
        >
          Scan again
        </button>
      )}
      <form
        className="form"
        onSubmit={(event) => {
          const [typed = ''] = typedIn(event, 'code')
          setLooking(false)
          onCode(typed)
        }}
      >
        <label className="field">
          <span>Or type the code</span>
          <input name="code" {...PLAIN} />
        </label>
        <button className="primary" disabled={isBusy}>
          Start syncing
        </button>
        {!isLooking && refusal}
      </form>
    </>
  )
}
