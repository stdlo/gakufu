// When each line of the changelog first came in, worked out from the file's
// own history in git.

import { execFileSync } from 'node:child_process'
import { basename, dirname } from 'node:path'
import type { Bringer } from './src/changelog.ts'

export type ChangelogHistory = {
  // Every commit that brought a line, each after those it followed.
  bringers: Bringer[]
  // Which of them brought each line that the file has now, by its place.
  broughtBy: Map<string, number>
  // The place of the last of them. Two builds with the same last one have
  // the same changes, however many commits are between them.
  last: number
}

type Commit = { hash: string; at: number; parents: string[]; file?: string }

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

// Every commit up to the one that is checked out, each after its parents,
// with the file as it had it.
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
  // Most commits leave the file as it was, so each form of it is read once.
  // A commit from before the file has it under no id, but as "missing".
  const ids = git(
    folder,
    ['cat-file', '--batch-check=%(objectname)'],
    commits.map(({ hash }) => `${hash}:./${basename(file)}`).join('\n'),
  )
    .toString()
    .split('\n')
  const isId = (id: string) => /^[0-9a-f]+$/.test(id)
  const files = filesOf(folder, [...new Set(ids.filter(isId))])
  return commits.map((commit, index) => {
    const had = files.get(ids[index] ?? '')
    return had === undefined ? commit : { ...commit, file: had }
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

// What is known at one commit: which commit brought each line that the file
// has there, every commit up to it that brought one, and the last of those.
type Known = {
  broughtBy: Map<string, number>
  all: Set<number>
  last?: number
}

// The history of the changelog, or undefined where git has none to tell
// from: outside git, and in a clone that is cut short, whose oldest commit
// seems to bring every line.
export function changelogHistory(file: string): ChangelogHistory | undefined {
  const folder = dirname(file)
  if (commitDate(folder) === null) return undefined
  const isCutShort = git(folder, ['rev-parse', '--is-shallow-repository'])
    .toString()
    .startsWith('true')
  if (isCutShort) return undefined
  const commits = commitsWith(file)
  if (commits.length === 1) return undefined

  const bringers: Bringer[] = []
  const known = new Map<string, Known>()
  for (const commit of commits) {
    known.set(commit.hash, knownAt(commit, known, bringers))
  }
  const { broughtBy, last } = known.get(commits.at(-1)?.hash ?? '') ?? {}
  if (!broughtBy || last === undefined) return undefined
  return { bringers, broughtBy, last }
}

// What is known at a commit, from what is known at its parents. The commit
// joins the bringers when it brought a line, or when it is a merge of two
// sides that each brought some.
function knownAt(
  commit: Commit,
  known: Map<string, Known>,
  bringers: Bringer[],
): Known {
  const parents = commit.parents.flatMap((hash) => known.get(hash) ?? [])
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

  const lines = changesIn(commit.file ?? '')
  const gone = [...had.keys()].filter((line) => !lines.has(line))
  const here = bringers.length
  const broughtBy = new Map<string, number>()
  for (const line of lines) {
    const before = had.has(line) ? line : rewordedFrom(line, gone)
    broughtBy.set(line, had.get(before ?? '') ?? here)
  }

  const bringsLine = [...broughtBy.values()].includes(here)
  const side = parents.find((parent) => parent.all.size === all.size)
  if (side && !bringsLine) return { ...side, broughtBy }
  if (all.size === 0 && !bringsLine) return { broughtBy, all }
  const after = new Set(parents.flatMap(({ last }) => last ?? []))
  bringers.push({
    name: commit.hash.slice(0, 7),
    at: commit.at,
    after: [...after],
  })
  return { broughtBy, all: all.add(here), last: here }
}
