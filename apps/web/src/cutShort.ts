// A reading that the browser put an end to by itself, as a phone's does to a
// page that takes too much memory: the page is loaded again, or is gone, with
// no word of why. So a mark is kept while a page is read, for the next page
// opened to find.

export const CUT_SHORT =
  'The browser stopped the reader. Close tabs, or use a computer.'

// The mark's key in the browser's storage, and the name of the lock that is
// held for as long as whoever set the mark is there.
const READING = 'gakufu-reading'

// Sets the mark, and gives what takes it off once the reading is over. A page
// that is left on purpose takes it off too. Over plain HTTP a browser has no
// locks, and with none a reading that was ended can't be told from one under
// way in another page, so there no mark is set.
export function markReading(): () => void {
  if (!('locks' in navigator)) return () => undefined
  let letGo: () => void = () => undefined
  const over = new Promise<void>((resolve) => (letGo = resolve))
  void navigator.locks.request(READING, { mode: 'shared' }, () => over)
  localStorage.setItem(READING, 'under way')
  const takeOff = () => {
    localStorage.removeItem(READING)
    removeEventListener('pagehide', takeOff)
    letGo()
  }
  addEventListener('pagehide', takeOff)
  return takeOff
}

// Whether the browser ended the last reading. It is told once.
export async function wasCutShort(): Promise<boolean> {
  if (localStorage.getItem(READING) === null) return false
  // Another page of the app may be reading now.
  const { held = [] } = await navigator.locks.query()
  if (held.some(({ name }) => name === READING)) return false
  localStorage.removeItem(READING)
  return true
}
