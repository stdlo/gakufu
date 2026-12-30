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

// The changes of one day, or of another heading of the list that is shown.
// Those with no date have no heading.
export type Section = { heading?: string; kinds: Kind[] }

// The sections of one release, or of none: what is new, and what no release
// has yet.
export type Part = { release?: string; sections: Section[] }

// What the file calls the changes that no release has yet. A person is not
// told so: they have the build in front of them.
const UNRELEASED = 'Unreleased'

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
  return [...changesOf].map(([name, changes]) => ({ name, changes }))
}

// Sorts the changes for the page: first what came after an earlier build,
// when one is given that the history knows, whatever release it is in, and
// then the rest by release, as the file has them. In each, what has no date
// is first, and then every day, the newest first. `dayOf` names the day of a
// time in seconds.
export function sortedByDay(
  { releases, bringers }: Changelog,
  dayOf: (at: number) => string,
  since?: { heading: string; lastChange: string },
): Part[] {
  const had = since && commitsHad(bringers, since.lastChange)
  const isNew = ({ broughtBy }: Change) =>
    had !== undefined && broughtBy !== undefined && !had.has(broughtBy)
  const news: Section = {
    heading: since?.heading,
    kinds: byKind(
      releases.flatMap(({ kinds }) => kinds),
      isNew,
    ),
  }

  const dayBroughtBy = bringers.map(({ at }) => dayOf(at))
  const days = new Set(
    bringers
      .toSorted((one, other) => other.at - one.at)
      .map(({ at }) => dayOf(at)),
  )
  const daysOf = (kinds: Kind[]): Section[] =>
    [undefined, ...days].map((day) => ({
      heading: day,
      kinds: byKind(
        kinds,
        (change) =>
          !isNew(change) && dayBroughtBy[change.broughtBy ?? -1] === day,
      ),
    }))
  return [
    { sections: [news] },
    ...releases.map(({ name, kinds }) => ({
      ...(name !== UNRELEASED && { release: name }),
      sections: daysOf(kinds),
    })),
  ]
    .map((part) => ({
      ...part,
      sections: part.sections.filter(({ kinds }) => kinds.length > 0),
    }))
    .filter(({ sections }) => sections.length > 0)
}
