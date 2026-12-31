// Deals the files of the browser tests into parts that take the same time,
// for machines that each run one part: `node tools/browser-parts.ts 3/8`
// prints the files of the third of eight parts, a line each.
//
// How long a file takes is in `tools/browser-times.json`, in seconds, as a
// run measured it. A file that is not there yet is taken for a middling
// one, so a new file is in a part from its first push, and nothing fails
// for a file that is gone. `node tools/browser-parts.ts --measured <folder>`
// writes the times anew from the `browser-times-*` files that the parts
// of a run on GitHub leave: `gh run download <run> --dir <folder>`.

import { globSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const TIMES = join(ROOT, 'tools/browser-times.json')
const FILES = '{packages,apps}/*/test/browser/*.test.ts'

type Seconds = Record<string, number>

// The files in `count` parts. The longest file goes first, each to the part
// that has the least so far: no part then has more than the lightest and one
// file besides.
export function dealt(
  files: string[],
  seconds: Seconds,
  count: number,
): string[][] {
  const known = files.flatMap((file) => seconds[file] ?? [])
  // With no time known, each file counts the same.
  const middling =
    known.length === 0
      ? 1
      : known.reduce((sum, one) => sum + one, 0) / known.length
  const takes = (file: string) => seconds[file] ?? middling
  const parts = Array.from({ length: count }, () => ({
    files: [] as string[],
    seconds: 0,
  }))
  const longestFirst = files.toSorted(
    (a, b) => takes(b) - takes(a) || a.localeCompare(b),
  )
  for (const file of longestFirst) {
    const lightest = parts.reduce((least, part) =>
      part.seconds < least.seconds ? part : least,
    )
    lightest.files.push(file)
    lightest.seconds += takes(file)
  }
  return parts.map((part) => part.files.toSorted())
}

// The times of every file that the parts of one run measured.
function measuredIn(folder: string): Seconds {
  const measured: Seconds = {}
  for (const file of globSync('**/browser-times-*.json', { cwd: folder })) {
    Object.assign(
      measured,
      JSON.parse(readFileSync(join(folder, file), 'utf8')),
    )
  }
  const sorted = Object.entries(measured).toSorted(([a], [b]) =>
    a.localeCompare(b),
  )
  return Object.fromEntries(sorted)
}

function main([first = '', folder]: string[]): void {
  if (first === '--measured' && folder) {
    const measured = measuredIn(folder)
    writeFileSync(TIMES, `${JSON.stringify(measured, null, 2)}\n`)
    console.log(`${Object.keys(measured).length} files in ${TIMES}`)
    return
  }
  const [part, count] = first.split('/').map(Number)
  if (!part || !count || part > count) {
    console.error(
      'Give a part, as 3/8, or --measured and a folder of browser-times-*.',
    )
    process.exit(2)
  }
  const files = globSync(FILES, { cwd: ROOT }).toSorted()
  const seconds: Seconds = JSON.parse(readFileSync(TIMES, 'utf8'))
  console.log((dealt(files, seconds, count)[part - 1] ?? []).join('\n'))
}

if (import.meta.main) main(process.argv.slice(2))
