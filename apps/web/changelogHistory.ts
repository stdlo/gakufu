// When each line of the changelog first came in, worked out from the file's
// own history in git.

import { execFileSync } from 'node:child_process'
import { basename, dirname } from 'node:path'
import type { Bringer, LiveBuild } from './src/changelog.ts'

export type ChangelogHistory = {
  // Every commit that brought a line, each after those it followed.
  bringers: Bringer[]
  // Which of them brought each line that the file has now, by its place.
  broughtBy: Map<string, number>
  // The place of the last of them. Two builds with the same last one have
  // the same changes, however many commits are between them.
  last: number
  // The builds that were live, but for those that brought no change to the one
  // before them, the newest first.
  builds: LiveBuild[]
}

// A commit, with the id git keeps the file under as the commit had it, which
// one from before the file has none of.
type Commit = { hash: string; at: number; parents: string[]; id?: string }

// What a commit is called where a person reads it, as the build's name is.
function nameOf({ hash }: Commit): string {
  return hash.slice(0, 7)
}

// Runs git where the file is. What it says of a folder that is not in git is
// kept out of the build's own output.
function git(folder: string, args: string[], input = ''): Buffer {
  return execFileSync('git', args, {
    cwd: folder,
    input,
    stdio: ['pipe', 'pipe', 'ignore'],
    maxBuffer: Infinity,
  })
}

// When the commit that is checked out was made, in seconds, or null where
// there is none.
export function commitDate(folder: string): number | null {
  try {
    const newest = ['rev-list', '--timestamp', '--max-count=1', 'HEAD']
    return Number(git(folder, newest).toString().split(' ')[0])
  } catch {
    return null
  }
}

// The files that git keeps under some ids, each id with its file.
function filesOf(folder: string, ids: string[]): Map<string, string> {
  const answer = git(folder, ['cat-file', '--batch'], ids.join('\n'))
  const files = new Map<string, string>()
  // Each file comes after a line of its own, "<id> blob <size>", and has a
  // line end after it.
  let from = 0
  for (const id of ids) {
    const start = answer.indexOf('\n', from) + 1
    const size = Number(answer.toString('utf8', from, start).split(' ')[2])
    files.set(id, answer.toString('utf8', start, start + size))
    from = start + size + 1
  }
  return files
}

// Every commit up to the one that is checked out, each after its parents.
function commitsWith(file: string): Commit[] {
  const folder = dirname(file)
  const all = ['rev-list', '--timestamp', '--parents', '--topo-order']
  const commits = git(folder, [...all, '--reverse', 'HEAD'])
    .toString()
    .trimEnd()
    .split('\n')
    .map((line) => {
      const [at, hash = '', ...parents] = line.split(' ')
      return { hash, at: Number(at), parents }
    })
  // Of a commit from before the file, git says that it is "missing".
  const ids = git(
    folder,
    ['cat-file', '--batch-check=%(objectname)'],
    commits.map(({ hash }) => `${hash}:./${basename(file)}`).join('\n'),
  )
    .toString()
    .split('\n')
  return commits.map((commit, index) => {
    const id = ids[index] ?? ''
    return /^[0-9a-f]+$/.test(id) ? { ...commit, id } : commit
  })
}

function changesIn(file: string): Set<string> {
  return new Set(
    file
      .split('\n')
      .filter((line) => line.startsWith('- '))
      .map((line) => line.slice(2).trim()),
  )
}

function wordsOf(text: string): Set<string> {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]+/gu))
}

// How much of two lines is the same words, from 0 to 1.
function likeness(one: string, other: string): number {
  const words = wordsOf(one)
  const others = wordsOf(other)
  const shared = [...words].filter((word) => others.has(word)).length
  return (2 * shared) / (words.size + others.size)
}

// A line that takes the place of one with three quarters of the same words
// is that line reworded. In Gakufu's own history the lines nearer to each
// other than this say the same thing, and those further apart also say
// something new.
const REWORDED = 0.75

// The line among those a commit took away that another is a rewording of.
function rewordedFrom(line: string, gone: string[]): string | undefined {
  const [nearest] = gone
    .map((old) => ({ old, likeness: likeness(old, line) }))
    .toSorted((one, other) => other.likeness - one.likeness)
  return nearest && nearest.likeness >= REWORDED ? nearest.old : undefined
}

// What is known at one commit: the file's id there, which commit brought each
// line that the file has, every commit up to it that brought one, and the
// last of those.
type Known = {
  id: string | undefined
  broughtBy: Map<string, number>
  all: Set<number>
  last?: number
}

// How many commits have their files read at a time. The files of the whole
// history together grow with the square of it, and may not fit in memory.
const AT_A_TIME = 100

// The history of the changelog, given the full names of the commits whose
// builds were live, or undefined where git has none to tell from: outside git,
// and in a clone that is cut short, whose oldest commit seems to bring every
// line.
export function changelogHistory(
  file: string,
  live: string[] = [],
): ChangelogHistory | undefined {
  const folder = dirname(file)
  if (commitDate(folder) === null) return undefined
  const isCutShort = git(folder, ['rev-parse', '--is-shallow-repository'])
    .toString()
    .startsWith('true')
  if (isCutShort) return undefined
  const commits = commitsWith(file)
  if (commits.length === 1) return undefined

  const wasLive = new Set(live)
  const builds: LiveBuild[] = []
  const bringers: Bringer[] = []
  // What is known at a commit is as large as the file, so it is kept only
  // until the last of the commits that follow it has been told from it.
  const known = new Map<string, Known>()
  const lastAfter = new Map(
    commits.flatMap(({ hash, parents }) =>
      parents.map((parent) => [parent, hash] as const),
    ),
  )
  for (let from = 0; from < commits.length; from += AT_A_TIME) {
    const some = commits.slice(from, from + AT_A_TIME)
    const files = filesOf(folder, [
      ...new Set(some.flatMap(({ id }) => id ?? [])),
    ])
    for (const commit of some) {
      const parents = commit.parents.flatMap((hash) => known.get(hash) ?? [])
      const here = knownAt(commit, files, parents, bringers)
      known.set(commit.hash, here)
      const lastChange = bringers[here.last ?? -1]?.name
      if (wasLive.has(commit.hash) && lastChange) {
        builds.push({ name: nameOf(commit), at: commit.at, lastChange })
      }
      for (const parent of commit.parents) {
        if (lastAfter.get(parent) === commit.hash) known.delete(parent)
      }
    }
  }
  const { broughtBy, last } = known.get(commits.at(-1)?.hash ?? '') ?? {}
  if (!broughtBy || last === undefined) return undefined
  return { bringers, broughtBy, last, builds: thatBroughtAny(builds) }
}

// The builds that brought a change to the one live before them, the newest
// first.
function thatBroughtAny(builds: LiveBuild[]): LiveBuild[] {
  return builds
    .toSorted((one, other) => one.at - other.at)
    .filter(
      ({ lastChange }, index, all) => lastChange !== all[index - 1]?.lastChange,
    )
    .toReversed()
}

// What is known at a commit, from what is known at its parents. The commit
// joins the bringers when it brought a line, or when it is a merge of two
// sides that each brought some.
function knownAt(
  commit: Commit,
  files: Map<string, string>,
  parents: Known[],
  bringers: Bringer[],
): Known {
  const { id } = commit
  const [first, ...others] = parents
  // Most commits leave the file as it was.
  if (first && first.id === id && others.length === 0) return first

  const all = new Set(parents.flatMap((parent) => [...parent.all]))
  // A line that both sides of a merge have came in with the earlier.
  const had = new Map<string, number>()
  const dateOf = (place: number) => bringers[place]?.at ?? Infinity
  for (const { broughtBy } of parents) {
    for (const [line, place] of broughtBy) {
      const other = had.get(line)
      if (other === undefined || dateOf(place) < dateOf(other)) {
        had.set(line, place)
      }
    }
  }

  const lines = changesIn(files.get(id ?? '') ?? '')
  const gone = [...had.keys()].filter((line) => !lines.has(line))
  const here = bringers.length
  const broughtBy = new Map<string, number>()
  for (const line of lines) {
    const before = had.has(line) ? line : rewordedFrom(line, gone)
    broughtBy.set(line, had.get(before ?? '') ?? here)
  }

  const bringsLine = [...broughtBy.values()].includes(here)
  const side = parents.find((parent) => parent.all.size === all.size)
  if (side && !bringsLine) return { ...side, id, broughtBy }
  if (all.size === 0 && !bringsLine) return { id, broughtBy, all }
  const after = new Set(parents.flatMap(({ last }) => last ?? []))
  bringers.push({
    name: nameOf(commit),
    at: commit.at,
    after: [...after],
  })
  return { id, broughtBy, all: all.add(here), last: here }
}
