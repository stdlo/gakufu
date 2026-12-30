import { Fragment, useEffect, useState } from 'react'
// The build puts the list beside the app, to be fetched when it is first
// opened.
import address from 'virtual:changelog'
import { BUILD_NAME, dayAndTimeOf, dayOf } from './buildName.ts'
import {
  sortedByDay,
  type Changelog as List,
  type Section,
} from './changelog.ts'
import { newSince, seen } from './news.ts'
import { Popover } from './Popover.tsx'
import { useUpdate } from './UpdateNotice.tsx'

let fetching: Promise<List> | undefined

// The changes, fetched once. A fetch that failed is made again the next
// time they are asked for.
function fetchChangelog(): Promise<List> {
  fetching ??= fetch(address)
    .then((response) => {
      if (!response.ok) throw new Error(`The server said ${response.status}.`)
      return response.json()
    })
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

// Some changes under their heading, by the kind of thing. A day of a release
// is a step under the release's own heading.
function Changed(props: Section & { isInRelease: boolean }) {
  const [Heading, KindHeading] = props.isInRelease
    ? (['h4', 'h5'] as const)
    : (['h3', 'h4'] as const)
  return (
    <section>
      {props.heading && <Heading className="day">{props.heading}</Heading>}
      {props.kinds.map((kind) => (
        <Fragment key={kind.name}>
          {kind.name && <KindHeading className="kind">{kind.name}</KindHeading>}
          <ul>
            {kind.changes.map(({ text }) => (
              <li key={text}>
                <Words text={text} />
              </li>
            ))}
          </ul>
        </Fragment>
      ))}
    </section>
  )
}

// What the changes since an earlier build are headed with: its day, and its
// time too where it is of the same day as this one.
function headingSince(at: number): string {
  const isSameDay =
    __BUILD_DATE__ !== null && dayOf(at) === dayOf(__BUILD_DATE__)
  return `New since ${isSameDay ? dayAndTimeOf(at) : dayOf(at)}`
}

// Which build is running, the reload that shows a newer one when one is
// ready, and what changed: first what is new since the build that ran here
// before, and then the rest by day, the days of each release under its name.
function Changes(props: { isOpen: boolean }) {
  const [list, setList] = useState<List>()
  const [problem, setProblem] = useState<string>()
  const update = useUpdate()

  useEffect(() => {
    fetchChangelog().then(setList, () =>
      setProblem('The list didn’t load. Check the network.'),
    )
  }, [])

  // It is seen once it is there and open: a slow network may bring it after
  // it was closed.
  const isSeen = props.isOpen && list !== undefined
  useEffect(() => {
    if (isSeen) seen()
  }, [isSeen])

  const since = newSince && {
    heading: headingSince(newSince.at),
    lastChange: newSince.lastChange,
  }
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
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {list &&
        sortedByDay(list, dayOf, since).map(({ release, sections }, index) => (
          <Fragment key={index}>
            {release && <h3 className="release">{release}</h3>}
            {sections.map((section) => (
              <Changed
                key={section.heading ?? ''}
                {...section}
                isInRelease={release !== undefined}
              />
            ))}
          </Fragment>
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
  const [isOpen, setOpen] = useState(false)
  return (
    <Popover
      id="changelog"
      title="What changed"
      isWide
      onOpen={() => {
        setOpened((times) => times + 1)
        setOpen(true)
      }}
      onClose={() => setOpen(false)}
    >
      <Changes key={opened} isOpen={isOpen} />
    </Popover>
  )
}
