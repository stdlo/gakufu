// The lists of “What changed”, fetched when it is first opened: what is new in
// this build, or since another, and what a newer build that is ready brings.

import { Fragment, useEffect, useMemo, useState } from 'react'
import { dayAndTimeOf, dayOf } from './buildName.ts'
import {
  changesSince,
  sortedByDay,
  startsOf,
  type Changelog,
  type Kind,
  type Start,
} from './changelog.ts'
import { fetchChangelog, fetchNewerChangelog } from './fetchChangelog.ts'
import { newSince, seen } from './news.ts'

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

// Some changes by the kind of thing, each kind under a heading of the level
// that is given.
function ChangedKinds(props: { kinds: Kind[]; heading: 'h3' | 'h4' | 'h5' }) {
  const { kinds, heading: Heading } = props
  return kinds.map(({ name, changes }) => (
    <Fragment key={name}>
      {name && <Heading className="kind">{name}</Heading>}
      <ul>
        {changes.map(({ text }) => (
          <li key={text}>
            <Words text={text} />
          </li>
        ))}
      </ul>
    </Fragment>
  ))
}

const EVERYTHING = 'Everything'

// Every change, by day, the days of each release under its name, where a day
// is a step under the release's own heading.
function Everything(props: { list: Changelog }) {
  return sortedByDay(props.list, dayOf).map(({ release, sections }) => {
    const [Day, kind] = release
      ? (['h4', 'h5'] as const)
      : (['h3', 'h4'] as const)
    return (
      <Fragment key={release ?? ''}>
        {release && <h3 className="release">{release}</h3>}
        {sections.map(({ heading, kinds }) => (
          <section key={heading ?? ''}>
            {heading && <Day className="day">{heading}</Day>}
            <ChangedKinds kinds={kinds} heading={kind} />
          </section>
        ))}
      </Fragment>
    )
  })
}

// Where the list starts: at the build that ran here before this one, or where
// none did, or one that the history doesn't know, at the last day that brought
// a change, which is this build's own.
function opensAt(starts: Start[]): Start | undefined {
  // A day has no last change, and the newest is the first of them.
  const startAt = (last?: string) =>
    starts.find(({ lastChange }) => lastChange === last)
  return startAt(newSince?.lastChange) ?? startAt()
}

// The changes since a build or a day, and the one control that chooses another,
// or everything. A list with no dates has nothing to choose from.
function Chosen(props: { list: Changelog }) {
  const { list } = props
  const starts = useMemo(
    () => startsOf(list, dayOf, dayAndTimeOf, newSince),
    [list],
  )
  const [chosen, setChosen] = useState(opensAt(starts)?.name ?? EVERYTHING)
  const start = starts.find(({ name }) => name === chosen)
  return (
    <>
      {starts.length > 0 && (
        <label className="field since">
          <span>New since</span>
          <select
            value={chosen}
            onChange={(event) => setChosen(event.target.value)}
          >
            {starts.map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
            <option>{EVERYTHING}</option>
          </select>
        </label>
      )}
      {start ? (
        <section>
          <ChangedKinds kinds={start.kinds} heading="h3" />
        </section>
      ) : (
        <Everything list={list} />
      )}
    </>
  )
}

// What changed, from the list of this build. What was chosen is not kept from
// one opening to the next.
export function WhatIsNew(props: { isOpen: boolean; timesClosed: number }) {
  const { isOpen, timesClosed } = props
  const [list, setList] = useState<Changelog>()
  const [hasFailed, setFailed] = useState(false)

  // The list is asked for again each time it is opened after a failure.
  useEffect(() => {
    if (!isOpen) return
    fetchChangelog().then(setList, () => setFailed(true))
  }, [isOpen])

  // It is seen once it is there and open: a slow network may bring it after
  // it was closed.
  const isSeen = isOpen && list !== undefined
  useEffect(() => {
    if (isSeen) seen()
  }, [isSeen])

  if (list) return <Chosen key={timesClosed} list={list} />
  return (
    hasFailed && (
      <p className="problem" role="alert">
        The list didn’t load. Check the network.
      </p>
    )
  )
}

// As many changes as are shown unfolded. More would push what is new in the
// build that runs out of sight.
const FEW = 10

// What the newer build changes, from its own list, or nothing where that can't
// be had: a reload shows it all the same.
export function WhatItBrings() {
  const [kinds, setKinds] = useState<Kind[]>([])
  useEffect(() => {
    if (__LAST_CHANGE__ === null) return
    const lastChange = __LAST_CHANGE__
    fetchNewerChangelog()
      .then((list) => changesSince(list, lastChange))
      .then(setKinds, () => undefined)
  }, [])
  const count = kinds.flatMap(({ changes }) => changes).length
  if (count === 0) return null
  return (
    <details open={count <= FEW}>
      <summary>
        What it brings <span className="detail">{count}</span>
      </summary>
      <ChangedKinds kinds={kinds} heading="h3" />
    </details>
  )
}
