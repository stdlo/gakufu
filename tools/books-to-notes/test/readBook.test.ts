import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import {
  appendFile,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import workerThreads from 'node:worker_threads'
import type { ReadPages, ToRead } from '@gakufu/reader/page'
import { pieceFromFile } from '@gakufu/reader/pieceFile'
import { fileOfPiece, openBook, saveBook, type Pdf } from '../src/book.ts'
import { readBook } from '../src/readPieces.ts'
import type { FromReader } from '../src/reading.worker.ts'
import { readingOf } from './reading.ts'

const { Worker } = workerThreads

// A PDF with a page for each number, on which that many staves are drawn.
function pdfOf(pages: number[]): string {
  const staff = (top: number) =>
    [0, 6, 12, 18, 24].map((down) => `50 ${top - down} m 350 ${top - down} l S`)
  const drawings = pages.map((staves) =>
    Array.from({ length: staves }, (_, at) => staff(700 - 100 * at))
      .flat()
      .join('\n'),
  )
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Count ${pages.length} /Kids [` +
      `${pages.map((_, at) => `${3 + 2 * at} 0 R`).join(' ')}] >>`,
    ...drawings.flatMap((drawing, at) => [
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 800] ' +
        `/Contents ${4 + 2 * at} 0 R >>`,
      `<< /Length ${drawing.length} >> stream\n${drawing}\nendstream`,
    ]),
  ]
  const body = objects.map((object, at) => `${at + 1} 0 obj ${object} endobj`)
  return ['%PDF-1.7', ...body, 'trailer << /Root 1 0 R >>'].join('\n')
}

// Writes a book's PDF with these pages into a folder that goes with the test.
async function pdfIn(
  context: TestContext,
  pages: number[],
): Promise<{ pdf: Pdf; folder: string }> {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-book-'))
  context.after(() => rm(folder, { recursive: true }))
  const path = join(folder, 'Book.pdf')
  await writeFile(path, pdfOf(pages))
  return { pdf: { name: 'Book', path }, folder }
}

const AS_A_PIANO = { oneStaffPart: undefined, say: () => undefined }

type Answer = ReadPages | undefined | 'stops'

// Stands in for the reader, which is 170 MB to fetch and takes minutes for a
// page: `answer` says what comes of each piece. One that it stops at ends its
// worker, as running out of memory does. `asked` is what each worker was given.
type Reader = {
  answer: (pages: ToRead['pieces'][number]) => Answer
  asked: ToRead[]
}

function readerIn(context: TestContext): Reader {
  const reader: Reader = { answer: (pages) => readingOf(pages), asked: [] }
  class ReadingWorker extends EventEmitter {
    constructor(_: URL, { workerData }: { workerData: ToRead }) {
      super()
      reader.asked.push(workerData)
      setImmediate(() => this.#read(workerData))
    }

    #read({ pieces }: ToRead) {
      const tell = (message: FromReader) => this.emit('message', message)
      for (const [piece, pages] of pieces.entries()) {
        tell({ kind: 'finding', piece, page: 1, of: pages.length })
        const read = reader.answer(pages)
        if (read === 'stops') return this.emit('error', new Error('No memory'))
        tell({ kind: 'read', piece, read })
      }
      return this.emit('exit')
    }
  }
  Object.assign(workerThreads, { Worker: ReadingWorker })
  syncBuiltinESMExports()
  context.after(() => {
    Object.assign(workerThreads, { Worker })
    syncBuiltinESMExports()
  })
  return reader
}

const NOTHING_DONE = {
  onDone: async () => undefined,
  onStopped: () => undefined,
}

test('a piece that the reader stopped at is read the next time, and one with no music is not', async (context) => {
  const { pdf, folder } = await pdfIn(context, [1])
  const book = await openBook(pdf, folder, AS_A_PIANO)
  const reader = readerIn(context)
  reader.answer = () => 'stops'
  const stopped: number[] = []
  await readBook(book, pdf.path, {
    ...NOTHING_DONE,
    onStopped: (index) => stopped.push(index),
  })
  assert.deepEqual(stopped, [0])

  reader.answer = (pages) => readingOf(pages)
  await readBook(book, pdf.path, NOTHING_DONE)
  assert.deepEqual(book.pieces[0]?.read, { measures: 3, issues: 0 })
  assert.deepEqual(await readdir(book.folder), ['1 Book.gakufu', 'book.json'])

  await rm(fileOfPiece(book, 0))
  reader.answer = () => undefined
  await readBook(book, pdf.path, NOTHING_DONE)
  const kept = await openBook(pdf, folder, AS_A_PIANO)
  assert.equal(kept.pieces[0]?.unread, 'No staves found.')
})

test('music on one staff is read for a piano unless another instrument was asked for, both times it is read', async (context) => {
  const reader = readerIn(context)
  const askedFor = () => reader.asked.map(({ oneStaffPart }) => oneStaffPart)
  const { pdf, folder } = await pdfIn(context, [1])
  const book = await openBook(pdf, folder, AS_A_PIANO)
  await readBook(book, pdf.path, NOTHING_DONE)
  assert.deepEqual(askedFor(), ['Piano', 'Piano'])

  reader.asked.length = 0
  const other = join(folder, 'For the recorder')
  await openBook(pdf, other, { ...AS_A_PIANO, oneStaffPart: 'Recorder' })
  // It goes on so where the instrument isn't said again.
  const begun = await openBook(pdf, other, AS_A_PIANO)
  await readBook(begun, pdf.path, NOTHING_DONE)
  assert.deepEqual(askedFor(), ['Recorder', 'Recorder'])
})

test('a piece keeps its id as long as its pages are the same, and a book whose PDF is another leaves no file of the pieces it had', async (context) => {
  readerIn(context)
  const { pdf, folder } = await pdfIn(context, [1])
  async function readIt() {
    const book = await openBook(pdf, folder, AS_A_PIANO)
    await readBook(book, pdf.path, NOTHING_DONE)
    const { score } = pieceFromFile(
      await readFile(fileOfPiece(book, 0), 'utf8'),
    )
    return { id: score.id, book }
  }
  const { id, book } = await readIt()
  // The name it would have had as the first of ten.
  const [piece] = book.pieces
  assert.ok(piece)
  piece.title = 'Another name'
  await saveBook(book)
  await writeFile(fileOfPiece(book, 0), '{}')
  await writeFile(join(book.folder, 'my own.gakufu'), '{}')

  await appendFile(pdf.path, ' ')
  assert.equal((await readIt()).id, id)
  assert.deepEqual((await readdir(book.folder)).toSorted(), [
    '1 Book.gakufu',
    'book.json',
    'my own.gakufu',
  ])

  await writeFile(pdf.path, pdfOf([2]))
  assert.notEqual((await readIt()).id, id)
})

test('a piece with a page of staves that the reader found none on has every measure in doubt, and says which page', async (context) => {
  readerIn(context)
  // Its stand-in reads the first page of a piece alone.
  const { pdf, folder } = await pdfIn(context, [1, 1])
  const book = await openBook(pdf, folder, AS_A_PIANO)
  await readBook(book, pdf.path, NOTHING_DONE)
  assert.deepEqual(
    book.pieces.map(({ read }) => read),
    [{ measures: 3, issues: 3, missed: [2] }],
  )
})

test('a page with no staves on it is not missed', async (context) => {
  readerIn(context)
  const { pdf, folder } = await pdfIn(context, [1, 0])
  const book = await openBook(pdf, folder, AS_A_PIANO)
  const [piece] = book.pieces
  assert.ok(piece)
  piece.parts = [0, 1].map((page) => ({ page, top: 0, bottom: 3000 }))
  await readBook(book, pdf.path, NOTHING_DONE)
  assert.deepEqual(piece.read, { measures: 3, issues: 0 })
})
