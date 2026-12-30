// The commit that first brought each line of a changelog, read from
// repositories made here.

import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { changelogHistory, commitDate } from '../changelogHistory.ts'

const folders: string[] = []
function newFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'gakufu-history-'))
  folders.push(folder)
  return folder
}
after(() => {
  for (const folder of folders) rmSync(folder, { recursive: true })
})

function git(folder: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd: folder,
    encoding: 'utf8',
    stdio: 'pipe',
  }).trim()
}

function newRepository(): string {
  const folder = newFolder()
  git(folder, 'init', '--quiet', '--initial-branch=main')
  git(folder, 'config', 'user.name', 'Test')
  git(folder, 'config', 'user.email', 'test@localhost')
  git(folder, 'config', 'commit.gpgsign', 'false')
  return folder
}

const file = (folder: string) => join(folder, 'CHANGELOG.md')

// Commits the changelog with some lines at a time in seconds, and gives the
// commit's name.
function commit(folder: string, at: number, lines: string[]): string {
  writeFileSync(
    file(folder),
    ['## Unreleased', '', ...lines.map((line) => `- ${line}`), ''].join('\n'),
  )
  git(folder, 'add', '.')
  const date = `${at} +0000`
  execFileSync('git', ['commit', '--quiet', '--allow-empty', '-m', 'Change'], {
    cwd: folder,
    env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
  })
  return git(folder, 'rev-parse', 'HEAD').slice(0, 7)
}

// Each line with the name and the time of the commit that brought it.
function datedLines(folder: string): Record<string, unknown> {
  const history = changelogHistory(file(folder))
  assert.ok(history)
  return Object.fromEntries(
    [...history.broughtBy].map(([line, place]) => {
      const bringer = history.bringers[place]
      return [line, bringer && [bringer.name, bringer.at]]
    }),
  )
}

const SLOWER = 'A slower speed for a passage that is hard to play.'

test('a line keeps the commit that first brought it when it is moved or reworded', () => {
  const folder = newRepository()
  const first = commit(folder, 1_000_000_000, [SLOWER, 'Larger buttons.'])
  const second = commit(folder, 1_000_100_000, [
    'A new sound.',
    'Larger buttons.',
    `${SLOWER} It is kept.`,
  ])
  assert.deepEqual(datedLines(folder), {
    'A new sound.': [second, 1_000_100_000],
    'Larger buttons.': [first, 1_000_000_000],
    [`${SLOWER} It is kept.`]: [first, 1_000_000_000],
  })
})

test('a line that says something else than the one it stands in place of is new', () => {
  const folder = newRepository()
  commit(folder, 1_000_000_000, [SLOWER])
  const second = commit(folder, 1_000_100_000, [
    'A slower speed for a whole score, or a faster one.',
  ])
  assert.deepEqual(datedLines(folder), {
    'A slower speed for a whole score, or a faster one.': [
      second,
      1_000_100_000,
    ],
  })
})

test('a merge brings the lines of a branch under their own commit, and follows both sides', () => {
  const folder = newRepository()
  const first = commit(folder, 1_000_000_000, ['One.'])
  git(folder, 'checkout', '--quiet', '-b', 'branch')
  const branch = commit(folder, 1_000_100_000, ['One.', 'Two.'])
  git(folder, 'checkout', '--quiet', 'main')
  const main = commit(folder, 1_000_200_000, ['Three.', 'One.'])
  git(folder, 'merge', '--quiet', '--no-commit', '-s', 'ours', 'branch')
  const merge = commit(folder, 1_000_300_000, ['Three.', 'One.', 'Two.'])

  const history = changelogHistory(file(folder))
  assert.ok(history)
  const { bringers, last } = history
  const named = bringers.map(({ name, after: before }) => [
    name,
    before.map((place) => bringers[place]?.name).toSorted(),
  ])
  assert.deepEqual(Object.fromEntries(named), {
    [first]: [],
    [branch]: [first],
    [main]: [first],
    [merge]: [branch, main].toSorted(),
  })
  assert.equal(bringers[last]?.name, merge)
  assert.deepEqual(datedLines(folder), {
    'One.': [first, 1_000_000_000],
    'Two.': [branch, 1_000_100_000],
    'Three.': [main, 1_000_200_000],
  })
})

test('a commit that brings no line leaves the last change as it was', () => {
  const folder = newRepository()
  commit(folder, 1_000_000_000, ['One.'])
  const second = commit(folder, 1_000_100_000, ['Two.', 'One.'])
  commit(folder, 1_000_200_000, ['One.', 'Two.'])
  const history = changelogHistory(file(folder))
  assert.equal(history?.bringers[history.last]?.name, second)
})

test('there is no history outside git, with one commit, or in a clone that is cut short', () => {
  const outside = newFolder()
  writeFileSync(file(outside), '- One.\n')
  assert.equal(changelogHistory(file(outside)), undefined)
  assert.equal(commitDate(outside), null)

  const folder = newRepository()
  commit(folder, 1_000_000_000, ['One.'])
  assert.equal(changelogHistory(file(folder)), undefined)
  assert.equal(commitDate(folder), 1_000_000_000)

  commit(folder, 1_000_100_000, ['Two.', 'One.'])
  commit(folder, 1_000_200_000, ['Three.', 'Two.', 'One.'])
  const cutShort = join(newFolder(), 'clone')
  const from = pathToFileURL(folder).href
  git(folder, 'clone', '--quiet', '--depth=2', from, cutShort)
  assert.equal(changelogHistory(file(cutShort)), undefined)
  assert.equal(commitDate(cutShort), 1_000_200_000)
})
