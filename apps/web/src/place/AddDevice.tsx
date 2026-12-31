import { useEffect, useState } from 'react'
import { handOver, type ShownCode } from './handingOver.ts'
import { whyNot } from './standingWords.ts'

// Shows a code for a new device to scan or be told, until one has. Nobody can tell
// here which device that was, and whoever has used the code has all that is synced
// for good, so what to do then is said there and then. `server` is
// the address a new device has to be told with a code that is typed, where it is
// not the one that is filled in there.
export function AddDevice(props: { server?: string }) {
  const { server } = props
  const [code, setCode] = useState<ShownCode>()
  const [ended, setEnded] = useState<'taken' | 'over'>()
  const [problem, setProblem] = useState<string>()
  // How many codes were asked for, each of which is shown anew.
  const [asked, setAsked] = useState(1)

  useEffect(() => {
    const closed = new AbortController()
    handOver(setCode, closed.signal).then(setEnded, (error: unknown) => {
      if (!closed.signal.aborted) setProblem(whyNot(error))
    })
    return () => closed.abort()
  }, [asked])

  function showAnother() {
    setCode(undefined)
    setEnded(undefined)
    setProblem(undefined)
    setAsked(asked + 1)
  }

  if (ended === 'taken') {
    return (
      <>
        <p role="status">The code was used.</p>
        <p>By your new device? Then you’re done.</p>
        <p className="problem">
          Someone else? They can see, change, and delete all your scores.
        </p>
        <ol className="what-to-do">
          <li>
            Press “Stop syncing” on all your devices, now. Your scores stay
            there.
          </li>
          <li>
            Tell who runs the server. They shut the other one out, and give you
            a new invite code.
          </li>
          <li>Turn on syncing with that code.</li>
        </ol>
        <p>It was yours, but no scores came? Show another.</p>
        <button onClick={showAnother}>New code</button>
      </>
    )
  }
  if (ended === 'over' || problem) {
    return (
      <>
        <p className="problem" role="alert">
          {problem ?? 'That code is too old.'}
        </p>
        <button onClick={showAnother}>New code</button>
      </>
    )
  }
  if (!code) return <p role="status">Making a code.</p>
  return (
    <>
      <p>On the new device: Options, “Turn on syncing”, “Scan a code”.</p>
      <img className="shown-code" src={code.picture} alt="The code to scan" />
      <p className="shown-letters">{code.letters}</p>
      {server && (
        <p>
          Typing it? First put this under “Another server”:{' '}
          <span className="typed">{server}</span>
        </p>
      )}
      <p>Good once, for 5 minutes. Show it to nobody else.</p>
    </>
  )
}
