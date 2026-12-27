import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runEngine } from '../src/engine.ts'

test('the engine is started without the service token in its environment', async (t) => {
  process.env.OMR_TOKEN = 'a-secret-token'
  t.after(() => delete process.env.OMR_TOKEN)
  const lines: string[] = []
  const exitCode = await runEngine({
    command: process.execPath,
    args: ['-e', 'console.log(process.env.OMR_TOKEN ?? "no token")'],
    onLine: (line) => lines.push(line),
  })
  assert.equal(exitCode, 0)
  assert.deepEqual(lines, ['no token'])
})
