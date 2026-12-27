// Runs tools/pdf-to-score/convert.sh with the stand-in for Audiveris. It
// needs no network: the engine is named, and the language file is there.

import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { readMxl } from '@gakufu/core'
import { readPages } from '@gakufu/omr-file'

const script = join(
  import.meta.dirname,
  '../../../tools/pdf-to-score/convert.sh',
)
const engine = join(import.meta.dirname, 'standInEngine.ts')

// A home folder with a space in its name, and in it a PDF that tells the
// engine what to do.
async function homeWith(t: TestContext, pdf: string): Promise<string> {
  const home = await mkdtemp(join(tmpdir(), 'gakufu convert-'))
  t.after(() => rm(home, { recursive: true }))
  const languages = join(home, '.gakufu-pdf-to-score/tessdata')
  await mkdir(languages, { recursive: true })
  await writeFile(join(languages, 'eng.traineddata'), '')
  await writeFile(join(home, 'my song.pdf'), pdf)
  return home
}

function convert(home: string, argument: string) {
  const { status, stdout, stderr } = spawnSync('sh', [script, argument], {
    cwd: home,
    env: { PATH: process.env.PATH, HOME: home, AUDIVERIS: engine },
    encoding: 'utf8',
  })
  return { status, stdout, stderr }
}

async function visibleFiles(home: string): Promise<string[]> {
  const names = await readdir(home)
  return names.filter((name) => !name.startsWith('.')).toSorted()
}

test('a PDF gets its score and pages beside it, and nothing else', async (t) => {
  const home = await homeWith(t, 'minuet')
  const { status, stderr } = convert(home, 'my song.pdf')
  assert.equal(status, 0, stderr)
  assert.deepEqual(await visibleFiles(home), [
    'my song.mxl',
    'my song.omr',
    'my song.pdf',
  ])
  const { layout } = await readPages(
    await readFile(join(home, 'my song.omr')),
    readMxl(await readFile(join(home, 'my song.mxl'))),
  )
  assert.equal(layout.pages[0]?.measures.length, 30)
  assert.deepEqual(
    (await readdir(join(home, '.gakufu-pdf-to-score'))).toSorted(),
    ['home', 'last-run.log', 'tessdata'],
  )
})

test('a page without music does not lose the others', async (t) => {
  const home = await homeWith(t, 'title page between')
  assert.equal(convert(home, 'my song.pdf').status, 0)
  assert.deepEqual(await visibleFiles(home), [
    'my song.mxl',
    'my song.omr',
    'my song.pdf',
  ])
})

test('a PDF that cannot be read is told as one, and leaves nothing', async (t) => {
  const home = await homeWith(t, 'damaged')
  const { status, stderr } = convert(home, 'my song.pdf')
  assert.equal(status, 1)
  assert.equal(
    stderr,
    'The file could not be opened. It may be damaged: save it again as a PDF.\n',
  )
  assert.deepEqual(await visibleFiles(home), ['my song.pdf'])
})

test('a score that is already there is not written over', async (t) => {
  const home = await homeWith(t, 'minuet')
  await writeFile(join(home, 'my song.mxl'), 'mine')
  assert.equal(convert(home, 'my song.pdf').status, 1)
  assert.equal(await readFile(join(home, 'my song.mxl'), 'utf8'), 'mine')
})

test('uninstalling removes only its own folder', async (t) => {
  const home = await homeWith(t, 'minuet')
  assert.equal(convert(home, '--uninstall').status, 0)
  assert.deepEqual(await readdir(home), ['my song.pdf'])
})
