const BOOK = '#/book/'

// The address of the page where a book is cut into its pieces.
export function bookAddress(book: string): string {
  return BOOK + encodeURIComponent(book)
}

// The book whose page an address is of.
export function bookAt(address: string): string | undefined {
  return address.startsWith(BOOK)
    ? decodeURIComponent(address.slice(BOOK.length)) || undefined
    : undefined
}
