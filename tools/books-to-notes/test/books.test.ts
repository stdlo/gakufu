import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { ReadPages } from '@gakufu/reader/page'
import type { SecondLook } from '@gakufu/reader/unlike'
import { issuesOf } from '@gakufu/web/issues'
import {
  booksIn,
  fileOfPiece,
  loadBook,
  piecesLeft,
  saveBook,
  type Book,
} from '../src/book.ts'
import { listPage, whatCameOf } from '../src/listPage.ts'
import { scoreOf } from '../src/readPieces.ts'
import { readingOf } from './reading.ts'

const PAGE = { page: 0, top: 0, bottom: 100 }

function bookIn(folder: string): Book {
  return {
    name: 'Études & <airs>',
    folder,
    sha256: 'of its PDF',
    oneStaffPart: 'Piano',
    pieces: [
      {
        title: 'Études, No. 1/2',
        parts: [PAGE],
        read: { measures: 8, issues: 2 },
      },
      { title: 'Études, No. 2', parts: [PAGE, { ...PAGE, page: 2 }] },
      { title: 'Études, No. 3', parts: [PAGE], unread: 'No staves found.' },
    ],
  }
}

test('a book that was stopped goes on with the pieces it has not read, and reads again one whose file was taken away', async (context) => {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-books-'))
  context.after(() => rm(folder, { recursive: true }))
  const book = bookIn(folder)
  assert.equal(fileOfPiece(book, 0), join(folder, '1 Études, No. 1 2.gakufu'))
  await writeFile(fileOfPiece(book, 0), '{}')
  await saveBook(book)
  const kept = await loadBook(folder)
  assert.ok(kept)
  assert.deepEqual(piecesLeft(kept), [1])
  await rm(fileOfPiece(book, 0))
  assert.deepEqual(piecesLeft(kept), [0, 1])
})

test('the page of all pieces says of each where it is, how many issues it has, or why it is not there', () => {
  const page = listPage([bookIn('/books/Études')], '/books')
  assert.match(page, /<h2>Études &amp; &lt;airs><\/h2>/)
  const rows = page.split('\n').filter((line) => line.startsWith('<tr>'))
  assert.deepEqual(rows, [
    '<tr><td><a href="%C3%89tudes/1%20%C3%89tudes%2C%20No.%201%202.gakufu">' +
      'Études, No. 1/2</a><td>page 1<td>2 issues in 8 measures',
    '<tr><td>Études, No. 2<td>pages 1 to 3<td>Not read yet.',
    '<tr><td>Études, No. 3<td>page 1<td>No staves found.',
  ])
  const missed = { read: { measures: 8, issues: 8, missed: [3, 4] } }
  assert.equal(
    whatCameOf({ title: 'Études, No. 4', parts: [PAGE], ...missed }),
    '8 issues in 8 measures. Not read: page 3, page 4.',
  )
})

// What homr gives for a page with a line of three measures.
const readPages = (measuresFound?: number) =>
  readingOf(
    [{ picture: new Blob([Uint8Array.of(1, 2, 3)]), width: 300, height: 100 }],
    measuresFound,
  )

test('the books of every run are found where they are written, in the order of their names', async (context) => {
  const to = await mkdtemp(join(tmpdir(), 'gakufu-books-'))
  context.after(() => rm(to, { recursive: true }))
  for (const name of ['Book 10', 'Book 2']) {
    const folder = join(to, name)
    await mkdir(folder)
    await saveBook({ ...bookIn(folder), name })
  }
  await mkdir(join(to, 'No book'))
  await writeFile(join(to, 'pieces.html'), '')
  const books = await booksIn(to)
  assert.deepEqual(
    books.map(({ name, folder }) => [name, folder]),
    [
      ['Book 2', join(to, 'Book 2')],
      ['Book 10', join(to, 'Book 10')],
    ],
  )
  assert.deepEqual(books[0]?.pieces, bookIn(to).pieces)
})

const STUDY = { id: 'study', title: 'Study', isWhole: true }

// The same line as the signs on its page have it.
const signs = (notes: string[]) => ({
  engraved: notes.map((note) => ({ staves: [[`${note}5 1`]] })),
})

async function issuesIn(read: ReadPages, look: SecondLook) {
  const made = await scoreOf(read, STUDY, look)
  assert.ok(made)
  return issuesOf(made.score).map(({ says }) => says)
}

test('a measure whose notes are not those of the second look at its page is an issue, however sure homr was', async () => {
  assert.deepEqual(await issuesIn(readPages(), signs(['c', 'd', 'e'])), [])
  assert.deepEqual(await issuesIn(readPages(), signs(['c', 'c', 'e'])), [
    'Measure 2: notes may be misread.',
  ])
})

test('a measure with more voices than a score has room for is an issue', async () => {
  const read = readPages()
  const voice = (number: number) =>
    '<backup><duration>4</duration></backup><note><pitch><step>D</step>' +
    '<octave>5</octave></pitch><duration>4</duration>' +
    `<voice>${number}</voice><type>whole</type></note>`
  const third = '</measure><measure number="3">'
  const musicXml = read.musicXml.replace(third, voice(2) + voice(3) + third)
  const engraved = [
    { staves: [['c5 1']] },
    { staves: [['d5 1', 'd5 1']] },
    { staves: [['e5 1']] },
  ]
  assert.deepEqual(await issuesIn({ ...read, musicXml }, { engraved }), [
    'Measure 2: notes may be misread.',
  ])
})

test('where the measures can’t be matched to the page, every one is an issue', async () => {
  const look = signs(['c', 'd', 'e'])
  const made = await scoreOf(readPages(2), STUDY, look)
  assert.ok(made)
  assert.equal(issuesOf(made.score).length, 3)
  assert.deepEqual(made.original, {
    pages: [Uint8Array.of(1, 2, 3)],
    layout: { pages: [{ width: 300, height: 100, measures: [] }] },
  })
})
