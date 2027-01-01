// Runs the unit and browser tests that cover one area:
// `pnpm test:area <path or name>`.
//
// A path runs the test files that import it, directly or through other
// modules; a folder stands for every file in it. A browser test drives the
// built app and imports none of it, so a path also runs the browser test
// files named after it: `apps/web/src/playIn.ts` runs `playIn.test.ts`, and
// `apps/web/src/place.ts` runs `placeBooks.test.ts` and the others that
// add a word to its name.
// A name runs the test files that have it in their file name or, when none
// has, every test that has it in the title written in its file.

import { spawnSync } from 'node:child_process'
import { existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const BUILT_APP = 'apps/web/test/browser/builtApp.ts'
// The time `pnpm test:browser` gives each test, and how many files it runs
// at once.
const AS_TEST_BROWSER = ['--test-timeout=120000', '--test-concurrency=3']

const [area] = process.argv.slice(2)
if (!area) {
  console.error('Give a path or a name: pnpm test:area <path or name>')
  process.exit(2)
}

const inRoot = (pattern: string): string[] =>
  globSync(pattern, { cwd: ROOT }).toSorted()
const unitFiles = inRoot('{packages,apps,services,tools}/*/test/*.test.ts')
const browserFiles = inRoot(
  '{packages,apps,services,tools}/*/test/browser/*.test.ts',
)
const testFiles = [...unitFiles, ...browserFiles]

// Where each import of a workspace package leads: `@gakufu/core/link` to
// `packages/core/src/link.ts`.
const packageFiles = new Map<string, string>()
for (const manifest of inRoot(
  '{packages,apps,services,tools}/*/package.json',
)) {
  const { name, exports = {} } = JSON.parse(
    readFileSync(join(ROOT, manifest), 'utf8'),
  ) as { name: string; exports?: string | Record<string, string> }
  const entries = typeof exports === 'string' ? { '.': exports } : exports
  for (const [entry, file] of Object.entries(entries)) {
    packageFiles.set(join(name, entry), join(dirname(manifest), file))
  }
}

const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*['"]([^'"?]+)/g

// The files of the repository a file imports.
function importsOf(file: string): string[] {
  const found: string[] = []
  for (const [, specifier = ''] of readFileSync(
    join(ROOT, file),
    'utf8',
  ).matchAll(IMPORT)) {
    const imported = specifier.startsWith('.')
      ? relative(ROOT, resolve(ROOT, dirname(file), specifier))
      : packageFiles.get(specifier)
    if (imported && existsSync(join(ROOT, imported))) found.push(imported)
  }
  return found
}

// Each file the tests reach through their imports, with the files that
// import it.
const importers = new Map<string, string[]>()
function follow(file: string): void {
  for (const imported of importsOf(file)) {
    const known = importers.get(imported)
    if (known) {
      known.push(file)
      continue
    }
    importers.set(imported, [file])
    follow(imported)
  }
}

function coveringPath(path: string): string[] {
  for (const file of testFiles) follow(file)
  const isAsked = statSync(join(ROOT, path)).isDirectory()
    ? (file: string) => file.startsWith(path + sep)
    : (file: string) => file === path
  // From the files asked for, back through whatever imports them.
  const covered = [...testFiles, ...importers.keys()].filter(isAsked)
  const reached = new Set(covered)
  for (const file of covered) {
    for (const importer of importers.get(file) ?? []) {
      if (reached.has(importer)) continue
      reached.add(importer)
      covered.push(importer)
    }
  }
  const name = basename(path).replace(/\.[^.]+$/, '')
  const namedAfter = new RegExp(`^${name}([A-Z][A-Za-z]*)?\\.test\\.ts$`)
  return testFiles.filter(
    (file) =>
      reached.has(file) ||
      (browserFiles.includes(file) && namedAfter.test(basename(file))),
  )
}

function run(files: string[], options: string[]): boolean {
  if (files.length === 0) return true
  const { status } = spawnSync(
    process.execPath,
    ['--test', ...options, ...files],
    { cwd: ROOT, stdio: 'inherit' },
  )
  return status === 0
}

// Whether a test of a file has the words in its title, as far as the title
// is written out in the file. Only such files are run by title: Node ends a
// file with no test to run before what the file started is there to end.
const TITLE = /\b(?:test|it)\(\s*(['"`])((?:\\.|(?!\1).)*)\1/gs
function hasTitled(file: string, words: string): boolean {
  const titles = readFileSync(join(ROOT, file), 'utf8').matchAll(TITLE)
  return [...titles].some(([, , title = '']) =>
    title.toLowerCase().includes(words),
  )
}

const path = relative(ROOT, resolve(area))
const isPath = !path.startsWith('..') && existsSync(join(ROOT, path))
const name = area.toLowerCase()
const named = testFiles.filter((file) =>
  basename(file).toLowerCase().includes(name),
)
// With no file to its name, the name is looked for in every test's title.
const byTitle = !isPath && named.length === 0
function covering(): string[] {
  if (isPath) return coveringPath(path)
  if (byTitle) return testFiles.filter((file) => hasTitled(file, name))
  return named
}
const chosen = covering()
const inTitle = area.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const options = byTitle ? [`--test-name-pattern=/${inTitle}/i`] : []

if (chosen.length === 0) {
  console.error(
    isPath
      ? `No test file imports ${area} or has its name. If the browser ` +
          'tests cover it, give a word of their titles instead.'
      : `No test covers ${area}.`,
  )
  process.exit(1)
}
const heading = byTitle
  ? `Tests with “${area}” in their title, in:`
  : `Tests for ${area}:`
console.log(`${heading}\n${chosen.join('\n')}`)

const unit = run(
  chosen.filter((file) => unitFiles.includes(file)),
  options,
)
const browser = run(
  chosen.filter((file) => browserFiles.includes(file)),
  [`--test-global-setup=${BUILT_APP}`, ...AS_TEST_BROWSER, ...options],
)
process.exit(unit && browser ? 0 : 1)
