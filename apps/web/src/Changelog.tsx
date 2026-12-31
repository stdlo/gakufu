import { useEffect, useState } from 'react'
import { BUILD_NAME } from './buildName.ts'
import { loadWhatChanged } from './lazy.ts'
import { Popover } from './Popover.tsx'
import { useUpdate } from './UpdateNotice.tsx'

// Which build is running, the reload that shows a newer one when one is
// ready, and what changed.
function Changes(props: { isOpen: boolean; timesClosed: number }) {
  const { isOpen, timesClosed } = props
  const [lists, setLists] = useState<typeof import('./WhatChanged.tsx')>()
  const [problem, setProblem] = useState<string>()
  const update = useUpdate()

  // They are asked for again each time it is opened after a failure.
  useEffect(() => {
    if (!isOpen) return
    loadWhatChanged().then(setLists, (error: unknown) =>
      setProblem(error instanceof Error ? error.message : String(error)),
    )
  }, [isOpen])

  return (
    <>
      <p className="detail">This is build {BUILD_NAME}.</p>
      {update.isReady && (
        <p className="newer" role="status">
          {update.isRefused
            ? 'Not reloaded: the score could not be saved.'
            : 'A newer Gakufu is ready.'}{' '}
          <button onClick={update.reload}>Reload</button>
        </p>
      )}
      {lists ? (
        <lists.WhatIsNew isOpen={isOpen} timesClosed={timesClosed} />
      ) : (
        problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )
      )}
    </>
  )
}

// What changed in the app, opened from wherever the build is named. It is
// a popover like the others, so the page under it stays as it was, a
// score included, and it is as tall as the window lets it be.
export function Changelog() {
  const [isOpen, setOpen] = useState(false)
  const [timesClosed, setTimesClosed] = useState(0)
  return (
    <Popover
      id="changelog"
      title="What changed"
      isWide
      onOpen={() => setOpen(true)}
      onClose={() => {
        setOpen(false)
        setTimesClosed((times) => times + 1)
      }}
    >
      <Changes isOpen={isOpen} timesClosed={timesClosed} />
    </Popover>
  )
}
