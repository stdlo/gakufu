// What every stylesheet of the app keeps to.

import assert from 'node:assert/strict'
import { glob, readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const SOURCE = fileURLToPath(new URL('../src/', import.meta.url))

test('every gap, padding, and margin is a step of the scale', async () => {
  const strays: string[] = []
  for await (const name of glob('**/*.css', { cwd: SOURCE })) {
    const css = await readFile(SOURCE + name, 'utf8')
    const declared = css.matchAll(
      /(?<![\w-])(?:(?:row-|column-)?gap|padding|margin)[a-z-]*:[^;]*;/g,
    )
    for (const [declaration] of declared) {
      // A length under zero places a drawn mark, or lets two edges meet.
      if (/(?<![-\d.])\d+(\.\d+)?px/.test(declaration)) {
        strays.push(`${name}: ${declaration}`)
      }
    }
  }
  // The most the desk and the paper take on a wide window.
  assert.deepEqual(
    strays.filter((stray) => !stray.includes('2.5vw, 32px')),
    [],
  )
})
