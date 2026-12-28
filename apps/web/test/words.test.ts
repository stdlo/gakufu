// What the words the app shows keep to, as docs/interface.md says.

import assert from 'node:assert/strict'
import { glob, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))

test('every apostrophe the app shows is a curly one', async () => {
  const straight: string[] = []
  for await (const name of glob('{apps/web,packages/*}/src/**/*.{ts,tsx}', {
    cwd: ROOT,
  })) {
    const source = await readFile(ROOT + name, 'utf8')
    const code = source.replaceAll(/\/\*[^]*?\*\/|(?<!:)\/\/.*$/gm, '')
    for (const line of code.split('\n')) {
      if (/[\w})”]'(s|t|re|ll|ve|d|m)\b/.test(line)) {
        straight.push(`${name}: ${line.trim()}`)
      }
    }
  }
  assert.deepEqual(straight, [])
})
