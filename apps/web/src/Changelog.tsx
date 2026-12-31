import { useEffect, useState } from 'react'
import { BUILD_NAME } from './buildName.ts'
import { loadWhatChanged } from './lazy.ts'
import { NewerBuild } from './NewerBuild.tsx'
import { Popover } from './Popover.tsx'

// Which build is running, the way to a newer one, and what changed. What a look
// for a newer build found is not kept from one opening to the next.
function Changes(props: { isOpen: boolean; timesClosed: number }) {
  const { isOpen, timesClosed } = props
  const [lists, setLists] = useState<typeof import('./WhatChanged.tsx')>()
  const [problem, setProblem] = useState<string>()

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
      <NewerBuild key={timesClosed} brings={lists && <lists.WhatItBrings />} />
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
