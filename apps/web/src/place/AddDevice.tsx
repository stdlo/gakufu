import { useEffect, useState } from 'react'
import { handOver, type ShownCode } from './handingOver.ts'
import { whyNot } from './standingWords.ts'

// Shows a code for a new device to scan or be told, until one has.
export function AddDevice() {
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

  if (ended === 'taken') return <p role="status">A device was added.</p>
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
      <p>Good once, for 5 minutes. Show it to nobody else.</p>
    </>
  )
}
