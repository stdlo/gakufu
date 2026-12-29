import { Fragment, useEffect, useState } from 'react'
// The build puts the file beside the app as it is, to be fetched when the
// list is first opened.
import address from '../../../CHANGELOG.md?url'
import { readChangelog, type Release } from './changelog.ts'
import { Popover } from './Popover.tsx'
import { useUpdate } from './UpdateNotice.tsx'

let fetching: Promise<Release[]> | undefined

// The changes, fetched once. A fetch that failed is made again the next
// time they are asked for.
function fetchChangelog(): Promise<Release[]> {
  fetching ??= fetch(address)
    .then((response) => {
      if (!response.ok) throw new Error(`The server said ${response.status}.`)
      return response.text()
    })
    .then(readChangelog)
    .catch((error: unknown) => {
      fetching = undefined
      throw error
    })
  return fetching
}

// A change's words, with what stands between backticks in the file, a key
// or a file's ending, set as such.
function Words(props: { text: string }) {
  return props.text
    .split('`')
    .map((part, index) =>
      index % 2 === 1 ? (
        <code key={index}>{part}</code>
      ) : (
        <Fragment key={index}>{part}</Fragment>
      ),
    )
}

// Which build is running, the reload that shows a newer one when one is
// ready, and what changed, by the kind of thing and the newest first.
function Changes() {
  const [releases, setReleases] = useState<Release[]>()
  const [problem, setProblem] = useState<string>()
  const update = useUpdate()

  useEffect(() => {
    fetchChangelog().then(setReleases, () =>
      setProblem(
        'The list of changes could not be fetched. Check the network, then ' +
          'open it again.',
      ),
    )
  }, [])

  return (
    <>
      <p className="detail">This is build {__BUILD__}.</p>
      {update.isReady && (
        <p className="newer" role="status">
          {update.isRefused
            ? 'The score could not be saved, so the page was not reloaded.'
            : 'A newer Gakufu is ready.'}{' '}
          <button onClick={update.reload}>Reload</button>
        </p>
      )}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {releases?.map((release) => (
        <section key={release.name}>
          <h3>{release.name}</h3>
          {release.kinds.map((kind) => (
            <Fragment key={kind.name}>
              {kind.name && <h4>{kind.name}</h4>}
              <ul>
                {kind.changes.map((change, index) => (
                  <li key={index}>
                    <Words text={change} />
                  </li>
                ))}
              </ul>
            </Fragment>
          ))}
        </section>
      ))}
    </>
  )
}

// What changed in the app, opened from wherever the build is named. It is
// a popover like the others, so the page under it stays as it was, a
// score included, and it is as tall as the window lets it be.
export function Changelog() {
  // The list is asked for again each time it is opened after a failure.
  const [opened, setOpened] = useState(0)
  return (
    <Popover
      id="changelog"
      title="What changed"
      isWide
      standsUnder="options"
      onOpen={() => setOpened((times) => times + 1)}
    >
      <Changes key={opened} />
    </Popover>
  )
}
