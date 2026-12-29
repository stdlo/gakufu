// Which pages to read, from what was typed: numbers and ranges with spaces
// between them, such as "2 4-6", or nothing for every page.

const TYPED = /^\d{1,4}(-\d{1,4})?( +\d{1,4}(-\d{1,4})?)*$/

// The page numbers, from 1, in the order typed and each once. Undefined
// when what was typed is no list of pages of a file with `count` pages.
export function pagesIn(typed: string, count: number): number[] | undefined {
  const text = typed.trim()
  if (text === '') return Array.from({ length: count }, (_, index) => index + 1)
  if (!TYPED.test(text)) return undefined
  const pages: number[] = []
  for (const part of text.split(/ +/)) {
    const [first = 0, last = first] = part.split('-').map(Number)
    if (first < 1 || last < first || last > count) return undefined
    for (let page = first; page <= last; page += 1) {
      if (!pages.includes(page)) pages.push(page)
    }
  }
  return pages
}
