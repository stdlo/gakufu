import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { ReadPages } from '@gakufu/reader/page'
import type { SecondLook } from '@gakufu/reader/unlike'
import { issuesOf } from '@gakufu/web/issues'
import {
  fileOfPiece,
  loadPieces,
  piecesLeft,
  saveBook,
  type Book,
} from '../src/book.ts'
import { listPage } from '../src/listPage.ts'
import { scoreOf } from '../src/readPieces.ts'

const PAGE = { page: 0, top: 0, bottom: 100 }

function bookIn(folder: string): Book {
  return {
    name: 'Études & <airs>',
    folder,
    bytes: 1000,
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
  const pieces = (await loadPieces(folder, 1000)) ?? []
  assert.deepEqual(piecesLeft({ ...book, pieces }), [1])
  await rm(fileOfPiece(book, 0))
  assert.deepEqual(piecesLeft({ ...book, pieces }), [0, 1])
  // Another PDF of the same name is another book.
  assert.equal(await loadPieces(folder, 1001), undefined)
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
})

const NOTES = ['C', 'D', 'E']

// What homr gives for a line of three measures of one whole note each, all of
// which it was sure of.
function readPages(measuresFound: number): ReadPages {
  const measures = NOTES.map(
    (step, index) =>
      `<measure number="${index + 1}"><attributes><divisions>1</divisions>` +
      '<time><beats>4</beats><beat-type>4</beat-type></time></attributes>' +
      `<note><pitch><step>${step}</step><octave>5</octave></pitch>` +
      '<duration>4</duration><type>whole</type></note></measure>',
  )
  const staff = { left: 0, top: 40, right: 300, bottom: 60, unit: 5 }
  return {
    musicXml:
      '<score-partwise version="4.0"><part-list><score-part id="P1"/>' +
      `</part-list><part id="P1">${measures.join('')}</part></score-partwise>`,
    pages: [
      {
        picture: new Blob([Uint8Array.of(1, 2, 3)]),
        width: 300,
        height: 100,
        reading: {
          systems: [[{ ...staff, bar_lines: [100, 200] }]],
          measures: Array.from({ length: measuresFound }, (_, index) => ({
            new_system: index === 0,
            notes: [
              {
                part: 0,
                staff: 1,
                start: 0,
                x: 50 + 100 * index,
                y: 50,
                probability: 0.95,
              },
            ],
          })),
        },
      },
    ],
  }
}

// The same line as the signs on its page have it.
const signs = (notes: string[]) => ({
  engraved: notes.map((note) => ({ staves: [[`${note}5 1`]] })),
})

async function issuesIn(read: ReadPages, look: SecondLook) {
  const made = await scoreOf(read, 'Study', look)
  assert.ok(made)
  return issuesOf(made.score).map(({ says }) => says)
}

test('a measure whose notes are not those of the second look at its page is an issue, however sure homr was', async () => {
  assert.deepEqual(await issuesIn(readPages(3), signs(['c', 'd', 'e'])), [])
  assert.deepEqual(await issuesIn(readPages(3), signs(['c', 'c', 'e'])), [
    'Measure 2: notes may be misread.',
  ])
})

test('a measure with more voices than a score has room for is an issue', async () => {
  const read = readPages(3)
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
  const made = await scoreOf(readPages(2), 'Study', look)
  assert.ok(made)
  assert.equal(issuesOf(made.score).length, 3)
  assert.deepEqual(made.original, {
    pages: [Uint8Array.of(1, 2, 3)],
    layout: { pages: [{ width: 300, height: 100, measures: [] }] },
  })
})
