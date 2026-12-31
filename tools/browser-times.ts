// A reporter for Node's test runner that says how long each test file took,
// in seconds, as JSON: what `tools/browser-parts.ts --measured` reads.
// `--test-reporter=./tools/browser-times.ts` with
// `--test-reporter-destination=<file>` writes it beside the usual report.

import { relative } from 'node:path'
import type { TestEvent } from 'node:test/reporters'

export default async function* browserTimes(
  events: AsyncIterable<TestEvent>,
): AsyncGenerator<string> {
  const seconds = new Map<string, number>()
  for await (const event of events) {
    if (event.type !== 'test:pass' && event.type !== 'test:fail') continue
    const { file, nesting, details } = event.data
    // A file's time is that of its tests, and of each group of them, at
    // the top level: what is in a group is in the group's time.
    if (!file || nesting > 0) continue
    const name = relative(process.cwd(), file)
    seconds.set(name, (seconds.get(name) ?? 0) + details.duration_ms / 1000)
  }
  const rounded = [...seconds].map(([file, took]) => [file, Math.round(took)])
  yield `${JSON.stringify(Object.fromEntries(rounded), null, 2)}\n`
}
