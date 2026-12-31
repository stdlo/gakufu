import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import workerThreads from 'node:worker_threads'
import type { ReadPages, ToRead } from '@gakufu/reader/page'
import { cutBook, fileOfPiece, loadPieces, type Book } from '../src/book.ts'
import { openBookPages } from '../src/bookPages.ts'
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

async function bookOf(
  context: TestContext,
  pages: number[],
): Promise<{ book: Book; pdf: string }> {
  const folder = await mkdtemp(join(tmpdir(), 'gakufu-book-'))
  context.after(() => rm(folder, { recursive: true }))
  const pdf = join(folder, 'book.pdf')
  await writeFile(pdf, pdfOf(pages))
  const drawn = await openBookPages(pdf)
  const pieces = await cutBook('Book', drawn)
  await drawn.close()
  return { book: { name: 'Book', folder, bytes: 1000, pieces }, pdf }
}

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
  const { book, pdf } = await bookOf(context, [1])
  const [piece] = book.pieces
  assert.ok(piece)
  const reader = readerIn(context)
  reader.answer = () => 'stops'
  const stopped: number[] = []
  await readBook(book, pdf, {
    ...NOTHING_DONE,
    onStopped: (index) => stopped.push(index),
  })
  assert.deepEqual(stopped, [0])

  reader.answer = (pages) => readingOf(pages)
  await readBook(book, pdf, NOTHING_DONE)
  assert.deepEqual(piece.read, { measures: 3, issues: 0 })
  await readFile(fileOfPiece(book, 0))

  await rm(fileOfPiece(book, 0))
  reader.answer = () => undefined
  await readBook(book, pdf, NOTHING_DONE)
  const kept = await loadPieces(book.folder, 1000)
  assert.equal(kept?.[0]?.unread, 'No staves found.')
})
