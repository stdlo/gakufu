import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { importMusicXml, readMxl } from '@gakufu/core'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { readPages } from '../src/index.ts'

// What Audiveris 5.11.0 wrote for the minuet in fixtures/pdf.
const fixtures = join(import.meta.dirname, 'fixtures')
const minuetProject = await readFile(join(fixtures, 'minuet.omr'))
const minuetScore = readMxl(await readFile(join(fixtures, 'minuet.mxl')))

// The minuet's project as it would be with a title page before the music.
function withTitlePage(): Uint8Array {
  const files = unzipSync(minuetProject)
  const entry = (name: string) => files[name] ?? new Uint8Array()
  const book = strFromU8(entry('book.xml'))
    .replaceAll('number="1"', 'number="2"')
    .replace(
      '<sheet ',
      '<sheet number="1" invalid="true"><steps>LOAD</steps></sheet><sheet ',
    )
  return zipSync({
    'book.xml': strToU8(book),
    'sheet#1/BINARY.png': strToU8('the title page'),
    'sheet#1/sheet#1.xml': strToU8(
      '<sheet><picture width="2550" height="3299"/></sheet>',
    ),
    'sheet#2/BINARY.png': entry('sheet#1/BINARY.png'),
    'sheet#2/sheet#2.xml': entry('sheet#1/sheet#1.xml'),
  })
}

test('a real score finds each of its measures on the page', async () => {
  const { images, layout } = await readPages(minuetProject, minuetScore)
  const { score } = importMusicXml(minuetScore, 'minuet')
  assert.equal(score.measures.length, 30)
  assert.deepEqual(
    layout.pages.map((page) => page.measures.map(({ measure }) => measure)),
    [[...score.measures.keys()]],
  )
  assert.deepEqual(
    images.map((image) => strFromU8(image.slice(1, 4))),
    ['PNG'],
  )
})

test('a page without music is shown, with no measures on it', async () => {
  const { images, layout } = await readPages(
    withTitlePage(),
    minuetScore.replace('source-sheet-1', 'source-sheet-2'),
  )
  assert.equal(strFromU8(images[0] ?? new Uint8Array()), 'the title page')
  assert.deepEqual(
    layout.pages.map((page) => page.measures.length),
    [0, 30],
  )
})

test('files that were not made together are refused', async () => {
  const refusal = {
    message:
      'The .omr file is not from the same conversion as the score. Choose the two files that were made together.',
  }
  const otherScores = [
    minuetScore.replaceAll('/work/minuet.pdf', '/work/prelude.pdf'),
    minuetScore.replace('source-sheet-1', 'source-sheet-2'),
    '<score-partwise><part><measure number="1"/></part></score-partwise>',
  ]
  for (const score of otherScores) {
    await assert.rejects(readPages(minuetProject, score), refusal)
  }
})

test('a project file that cannot be read is told as one', async () => {
  await assert.rejects(readPages(strToU8('not a zip'), minuetScore), {
    message: 'The .omr file is damaged, or is not from Audiveris.',
  })
})
