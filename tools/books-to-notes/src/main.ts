// Turns books of printed music into notes: `pnpm books <a folder, or PDFs>`.
// README.md beside this folder says how it is used.

import { mkdir, readdir, stat } from 'node:fs/promises'
import { constants, setPriority } from 'node:os'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { downloadsLacking, readerFiles } from '@gakufu/reader/fetch'
import { cutBook, loadPieces, saveBook, writeWhole, type Book } from './book.ts'
import { openBookPages } from './bookPages.ts'
import { listPage, whatCameOf } from './listPage.ts'
import { readBook } from './readPieces.ts'

const USAGE = `pnpm books <a folder, or PDFs> [--to <folder>] [--fetch]

Reads each PDF as a book, and writes its pieces as Gakufu files into a folder
of its own, in “Gakufu” beside the PDFs or in the folder after --to.
--fetch first fetches what reads music, once.`

const STOPPED =
  'The reader stopped at it. Run the same command again to try it again.'

type Pdf = { name: string; path: string; bytes: number }

function isPdf(path: string): boolean {
  return extname(path).toLowerCase() === '.pdf'
}

async function pdfsIn(given: string): Promise<Pdf[]> {
  const path = resolve(given)
  const found = await stat(path).catch(() => {
    throw new Error(`${given} is not there`)
  })
  if (!found.isDirectory()) {
    return [{ name: basename(path, extname(path)), path, bytes: found.size }]
  }
  const names = (await readdir(path, { recursive: true }))
    .filter(isPdf)
    .toSorted((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  return Promise.all(
    names.map(async (inside) => ({
      // Two books of one name in two folders are told apart by the folders.
      name: inside.slice(0, -'.pdf'.length).replaceAll(sep, ', '),
      path: join(path, inside),
      bytes: (await stat(join(path, inside))).size,
    })),
  )
}

function say(line: string): void {
  console.log(line)
}

// Fetches what reads music where that was asked for, and says else what it is.
// A file that is damaged is fetched again: with that the reader would stop at
// every piece.
async function hasReader(isToFetch: boolean): Promise<boolean> {
  const lacking = await downloadsLacking()
  if (lacking.length === 0) return true
  const megabytes = Math.ceil(
    lacking.reduce((sum, { bytes }) => sum + bytes, 0) / 1_000_000,
  )
  const hosts = new Set(lacking.map(({ from }) => new URL(from).host))
  const what = `${megabytes} MB from ${[...hosts].join(', ')}`
  if (!isToFetch) {
    say(
      `What reads music is not here yet: ${what}. Nothing of yours is sent.\n` +
        'Run it again with --fetch to fetch that once.',
    )
    return false
  }
  say(`Fetching ${what}`)
  await readerFiles()
  return true
}

// What went wrong, and what that came of.
function whyOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const { message, cause } = error
  return cause === undefined ? message : `${message}. ${whyOf(cause)}`
}

// Opens a book as it was left, or cuts it into its pieces.
async function openBook({ name, path, bytes }: Pdf, to: string): Promise<Book> {
  const folder = join(to, name)
  const known = await loadPieces(folder, bytes)
  if (known) return { name, folder, bytes, pieces: known }
  const pages = await openBookPages(path)
  say(`${name}: finding the pieces on ${pages.count} pages`)
  const pieces = await cutBook(name, pages)
  await pages.close()
  const book = { name, folder, bytes, pieces }
  await mkdir(folder, { recursive: true })
  await saveBook(book)
  return book
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      to: { type: 'string' },
      fetch: { type: 'boolean', default: false },
    },
  })
  const [first] = positionals
  if (first === undefined) return say(USAGE)
  const pdfs = (await Promise.all(positionals.map(pdfsIn))).flat()
  if (pdfs.length === 0) return say('No PDF is there.')
  const names = pdfs.map(({ name }) => name)
  const twice = names.find((name, index) => names.indexOf(name) !== index)
  if (twice !== undefined) {
    throw new Error(`Two books are named ${twice}. Give the folder of both`)
  }
  if (!(await hasReader(values.fetch))) {
    process.exitCode = 1
    return
  }
  // Anything else on the computer goes first.
  setPriority(constants.priority.PRIORITY_LOW)

  const beside = (await stat(first)).isDirectory() ? first : dirname(first)
  const to = resolve(values.to ?? join(beside, 'Gakufu'))
  const list = join(to, 'pieces.html')
  const books: Book[] = []
  for (const pdf of pdfs) {
    try {
      const book = await openBook(pdf, to)
      books.push(book)
      await readBook(book, pdf.path, {
        async onDone(index) {
          const piece = book.pieces[index]
          if (piece) say(`${piece.title}: ${whatCameOf(piece)}`)
          await writeWhole(list, listPage(books, to))
        },
        onStopped(index) {
          process.exitCode = 1
          say(`${book.pieces[index]?.title}: ${STOPPED}`)
        },
      })
    } catch (error) {
      // One bad file keeps none of the others from being read.
      process.exitCode = 1
      say(`${pdf.name}: ${whyOf(error)}`)
    }
  }
  if (books.length === 0) return
  await writeWhole(list, listPage(books, to))
  say(`Every piece is listed in ${list}`)
}

try {
  await main()
} catch (error) {
  process.exitCode = 1
  say(whyOf(error))
}
