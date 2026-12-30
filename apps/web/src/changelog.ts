// What changed in the app, as the repository's `CHANGELOG.md` says it and its
// history in git dates it.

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

// The list as the build writes it for the app.
export type Changelog = { releases: Release[]; bringers: Bringer[] }

// Changes under a heading of the list that is shown.
export type Section = { heading: string; kinds: Kind[] }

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

// The kinds with only those of their changes that are asked for, and none
// without a change.
function only(kinds: Kind[], isAskedFor: (change: Change) => boolean): Kind[] {
  return kinds
    .map(({ name, changes }) => ({ name, changes: changes.filter(isAskedFor) }))
    .filter(({ changes }) => changes.length > 0)
}

// Sorts the changes for the page: first what came after an earlier build,
// when one is given that the history knows, then what has no date, as the
// file has it, and then the rest by day, the newest first. `dayOf` names the
// day of a time in seconds.
export function sortedByDay(
  { releases, bringers }: Changelog,
  dayOf: (at: number) => string,
  since?: { heading: string; lastChange: string },
): Section[] {
  const had = since && commitsHad(bringers, since.lastChange)
  const isNew = ({ broughtBy }: Change) =>
    had !== undefined && broughtBy !== undefined && !had.has(broughtBy)
  const kinds = releases.flatMap((release) => release.kinds)
  const days = new Set(
    bringers
      .toSorted((one, other) => other.at - one.at)
      .map(({ at }) => dayOf(at)),
  )
  const isOf = (day: string, change: Change) => {
    const bringer = bringers[change.broughtBy ?? -1]
    return bringer !== undefined && dayOf(bringer.at) === day
  }
  return [
    { heading: since?.heading ?? '', kinds: only(kinds, isNew) },
    ...releases.map((release) => ({
      heading: release.name,
      kinds: only(release.kinds, ({ broughtBy }) => broughtBy === undefined),
    })),
    ...[...days].map((day) => ({
      heading: day,
      kinds: only(kinds, (change) => !isNew(change) && isOf(day, change)),
    })),
  ].filter((section) => section.kinds.length > 0)
}
