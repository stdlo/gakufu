// What changed in the app, as the repository's `CHANGELOG.md` says it and its
// history in git dates it.

import type { Build } from './lastBuild.ts'

// One change, with the place of the commit that brought it. A line that is
// not in the history, as in a build made outside git, has none.
export type Change = { text: string; broughtBy?: number }

// The changes to one kind of thing, the newest first.
export type Kind<Item = Change> = { name: string; changes: Item[] }

// The changes under one heading of the file, such as "Unreleased".
export type Release<Item = Change> = { name: string; kinds: Kind<Item>[] }

// A commit that brought a change, or a merge of two sides that each did.
// `at` is when it was made, in seconds, and `after` the ones it followed, by
// their places in the list that it is in.
export type Bringer = { name: string; at: number; after: number[] }

// A build that was live and brought a change, by its commit's name.
export type LiveBuild = Build & { name: string }

// The list as the build writes it for the app, the newest build first. A page
// of an earlier build reads a newer one's too, asking its service worker for
// it as 'changelog': a list of another shape needs another word there.
export type Changelog = {
  releases: Release[]
  bringers: Bringer[]
  builds: LiveBuild[]
}

// The changes of one day, or of another heading of the list that is shown.
// Those with no date have no heading.
export type Section = { heading?: string; kinds: Kind[] }

// The sections of one release, or of what no release has yet.
export type Part = { release?: string; sections: Section[] }

// What the file calls the changes that no release has yet. A person is not
// told so: they have the build in front of them.
const UNRELEASED = 'Unreleased'

// The kinds of change in the order a person comes across them: what is there
// as the app opens, then the page, and last what few set out to do. A kind that
// is not here is a new one, and comes before them all.
const AS_NOTICED = [
  'The library and the app',
  'On a phone',
  'How the page is drawn',
  'Playing',
  'Writing music',
  'Marks and fingers',
  'Songs',
  'Fingerings, the panel, and the instruments',
  'Opening, importing, exporting, and printing',
  'Playing in',
]

// Reads the file: a `## ` line names a release, a `### ` line a kind of
// change, and a `- ` line is one change. A change before any kind is under
// a kind with no name. Everything else is the file's own words to whoever
// writes it.
export function readChangelog(markdown: string): Release<string>[] {
  const releases: Release<string>[] = []
  for (const line of markdown.split('\n')) {
    if (line.startsWith('## ')) {
      releases.push({ name: line.slice(3).trim(), kinds: [] })
      continue
    }
    const release = releases.at(-1)
    if (!release) continue
    if (line.startsWith('### ')) {
      release.kinds.push({ name: line.slice(4).trim(), changes: [] })
    } else if (line.startsWith('- ')) {
      if (release.kinds.length === 0)
        release.kinds.push({ name: '', changes: [] })
      release.kinds.at(-1)?.changes.push(line.slice(2).trim())
    }
  }
  return releases
}

// The places of the commits that a build had, from the name of the last of
// them, or undefined when the history has none of that name. Dates do not
// tell: a merge brings commits that are older than a build that lacks them.
function commitsHad(
  bringers: Bringer[],
  last: string,
): Set<number> | undefined {
  const place = bringers.findIndex(({ name }) => name === last)
  if (place === -1) return undefined
  const had = new Set([place])
  // A set goes on to what is added to it on the way.
  for (const one of had) {
    for (const before of bringers[one]?.after ?? []) had.add(before)
  }
  return had
}

// The changes that are asked for by their kinds, each kind once however often
// it is given, and none without a change.
function byKind(
  kinds: Kind[],
  isAskedFor: (change: Change) => boolean,
): Kind[] {
  const changesOf = new Map<string, Change[]>()
  for (const { name, changes } of kinds) {
    const asked = changes.filter(isAskedFor)
    if (asked.length === 0) continue
    changesOf.set(name, [...(changesOf.get(name) ?? []), ...asked])
  }
  return [...changesOf]
    .map(([name, changes]) => ({ name, changes }))
    .toSorted(
      (one, other) =>
        AS_NOTICED.indexOf(one.name) - AS_NOTICED.indexOf(other.name),
    )
}

// The days of some times, each once, the newest first.
function daysOf(
  times: { at: number }[],
  dayOf: (at: number) => string,
): string[] {
  const newestFirst = times.toSorted((one, other) => other.at - one.at)
  return [...new Set(newestFirst.map(({ at }) => dayOf(at)))]
}

// What came after a build, given by the last commit up to it that brought a
// change, whatever release it is in. A line that is not committed yet is newer
// than any build. Of a build that the history doesn't know, nothing is said.
export function changesSince(
  { releases, bringers }: Changelog,
  lastChange: string,
): Kind[] {
  const had = commitsHad(bringers, lastChange)
  if (!had) return []
  return byKind(
    releases.flatMap(({ kinds }) => kinds),
    ({ broughtBy }) => broughtBy === undefined || !had.has(broughtBy),
  )
}

// What the changes can be counted from, a day or a build, and those that came
// since. That of a build has its last change.
export type Start = { name: string; kinds: Kind[]; lastChange?: string }

// Everything the changes can be counted from: each day, from its first change
// on, and under it the builds of that day, the newest first. `before` is the
// build that this browser ran before, which has a place among them though it
// was never live. What nothing came since is left out.
export function startsOf(
  list: Changelog,
  dayOf: (at: number) => string,
  dayAndTimeOf: (at: number) => string,
  before?: Build,
): Start[] {
  const { releases, bringers, builds } = list
  const isListed = builds.some(
    ({ lastChange }) => lastChange === before?.lastChange,
  )
  const all: (Build & { name?: string })[] =
    before && !isListed
      ? [...builds, before].toSorted((one, other) => other.at - one.at)
      : builds
  const days = daysOf([...bringers, ...all], dayOf)
  const placeOfDay = new Map(days.map((day, place) => [day, place]))
  const daysAgo = bringers.map(({ at }) => placeOfDay.get(dayOf(at)) ?? 0)
  return days
    .flatMap((day, place): Start[] => [
      {
        name: day,
        kinds: byKind(
          releases.flatMap(({ kinds }) => kinds),
          ({ broughtBy }) =>
            broughtBy === undefined || (daysAgo[broughtBy] ?? 0) <= place,
        ),
      },
      ...all
        .filter(({ at }) => dayOf(at) === day)
        .map(({ name, at, lastChange }) => ({
          name: [dayAndTimeOf(at), name].filter(Boolean).join(' · '),
          kinds: changesSince(list, lastChange),
          lastChange,
        })),
    ])
    .filter(({ kinds }) => kinds.length > 0)
}

// Sorts all of the changes for the page, by release as the file has them. In
// each, what has no date is first, and then every day, the newest first.
// `dayOf` names the day of a time in seconds.
export function sortedByDay(
  { releases, bringers }: Changelog,
  dayOf: (at: number) => string,
): Part[] {
  const dayBroughtBy = bringers.map(({ at }) => dayOf(at))
  const days = [undefined, ...daysOf(bringers, dayOf)]
  return releases
    .map(({ name, kinds }) => ({
      ...(name !== UNRELEASED && { release: name }),
      sections: days
        .map((day) => ({
          heading: day,
          kinds: byKind(
            kinds,
            ({ broughtBy }) => dayBroughtBy[broughtBy ?? -1] === day,
          ),
        }))
        .filter((section) => section.kinds.length > 0),
    }))
    .filter(({ sections }) => sections.length > 0)
}
