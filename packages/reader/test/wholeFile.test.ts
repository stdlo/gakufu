import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { fetchWhole, isWhole } from '../src/wholeFile.ts'

// The SHA-256 of “a model”.
const SHA256 =
  '97ff8a35544dcf40ad84047074439dd6aa3a0be469ea578a1b1c017d939ec61c'

async function folderFor(context: TestContext): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-whole-'))
  context.after(() => rm(folder, { recursive: true }))
  return folder
}

// The address of a server that answers with this text.
async function serverOf(context: TestContext, text: string): Promise<string> {
  const server = createServer((_, answer) => answer.end(text)).listen(0)
  context.after(() => server.close())
  await new Promise((resolve) => server.once('listening', resolve))
  const { port } = server.address() as AddressInfo
  return `http://localhost:${port}/`
}

test('a file that was cut short is not whole, and is downloaded again', async (context) => {
  const path = join(await folderFor(context), 'model')
  await writeFile(path, 'a mod')
  assert.equal(await isWhole(path, SHA256), false)
  const from = await serverOf(context, 'a model')
  await fetchWhole({ from, sha256: SHA256 }, path)
  assert.equal(await readFile(path, 'utf8'), 'a model')
  assert.equal(await isWhole(path, SHA256), true)
})

test('a download that is another file is refused, and none of it is left', async (context) => {
  const folder = await folderFor(context)
  const from = await serverOf(context, 'another file')
  await assert.rejects(
    fetchWhole({ from, sha256: SHA256 }, join(folder, 'model')),
    /is not the file its SHA-256 was written down for/,
  )
  assert.deepEqual(await readdir(folder), [])
})
