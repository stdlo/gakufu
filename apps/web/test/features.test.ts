// What the list of features being tried keeps to.

import assert from 'node:assert/strict'
import { glob, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { FEATURES } from '../src/featureList.ts'

const SOURCE = fileURLToPath(new URL('../src/', import.meta.url))

test('every feature in the list is asked for somewhere in the app', async () => {
  const asked = new Set<string | undefined>()
  for await (const name of glob('**/*.{ts,tsx}', { cwd: SOURCE })) {
    const source = await readFile(SOURCE + name, 'utf8')
    for (const [, feature] of source.matchAll(
      /\b(?:isTried|useTried)\('(\w+)'\)/g,
    )) {
      asked.add(feature)
    }
  }
  const leftOver = Object.keys(FEATURES).filter((name) => !asked.has(name))
  assert.deepEqual(leftOver, [])
})
