export function pagesInWords(pages: number): string {
  return pages === 1 ? '1 page' : `${pages} pages`
}

// How much room something takes, in megabytes, as a browser and a phone count
// them.
export function sizeInWords(bytes: number): string {
  const megabytes = bytes / 1_000_000
  return `${megabytes < 10 ? megabytes.toFixed(1) : Math.round(megabytes)} MB`
}

// Said of a score that is pages where a place keeps the others: syncing passes
// over it.
export const ON_THIS_DEVICE = 'On this device only'

// What reading pages into notes takes, said before it is begun.
export const READING_TAKES =
  '“Read” downloads 200 MB, once. About a minute a page.'
