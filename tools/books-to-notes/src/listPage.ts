// The page that lists every piece of every book, with how many issues each has.

import { relative, sep } from 'node:path'
import { fileOfPiece, type Book, type Piece } from './book.ts'

function inHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('"', '&quot;')
}

function counted(count: number, one: string): string {
  return `${count} ${count === 1 ? one : `${one}s`}`
}

export function whatCameOf({ read, unread }: Piece): string {
  if (unread) return unread
  if (!read) return 'Not read yet.'
  const { issues, measures, missed = [] } = read
  const found = `${counted(issues, 'issue')} in ${counted(measures, 'measure')}`
  return missed.length === 0
    ? found
    : `${found}. Not read: ${missed.map((page) => `page ${page}`).join(', ')}.`
}

// The pages of the PDF a piece is on, counted from 1.
function pagesOf({ parts }: Piece): string {
  const [first, last] = [parts[0], parts.at(-1)]
  if (!first || !last) return ''
  return first.page === last.page
    ? `page ${first.page + 1}`
    : `pages ${first.page + 1} to ${last.page + 1}`
}

function rowOf(
  book: Book,
  piece: Piece,
  index: number,
  folder: string,
): string {
  const title = inHtml(piece.title)
  const address = relative(folder, fileOfPiece(book, index))
    .split(sep)
    .map(encodeURIComponent)
    .join('/')
  const name = piece.read ? `<a href="${address}">${title}</a>` : title
  return `<tr><td>${name}<td>${pagesOf(piece)}<td>${inHtml(whatCameOf(piece))}`
}

// `folder` is where the page is to be, over the books' own folders.
export function listPage(books: Book[], folder: string): string {
  const tables = books.map((book) => {
    const rows = book.pieces.map((piece, index) =>
      rowOf(book, piece, index, folder),
    )
    return `<h2>${inHtml(book.name)}</h2>\n<table>\n${rows.join('\n')}\n</table>`
  })
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Pieces</title>
<style>
  :root { color-scheme: light dark; font: 16px/1.5 system-ui; }
  body { max-width: 45rem; margin: 2rem auto; padding: 0 1rem; }
  td { padding: 0.2rem 1.5rem 0.2rem 0; vertical-align: top; }
</style>
<h1>Pieces</h1>
<p>As each was read. An issue is a measure that may be wrong, and a measure with
none may be wrong too: compare each with its page.</p>
${tables.join('\n')}
</html>
`
}
