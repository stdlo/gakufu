// Work that opening a file would end, as it leaves the screen that does it: notes
// being read, or a take being recorded. No file is opened meanwhile, whether it
// is dropped or chosen, and whoever would open it says why where the person is.

import { useEffect } from 'react'

const WHILE = {
  reading: 'No file opens while notes are read. Cancel that first.',
  taking: 'No file opens while pages are taken. Cancel that first.',
  recording: 'No file opens while you record. Stop first.',
  hearing: 'No file opens while a take is heard. Wait for its notes.',
}
type Work = keyof typeof WHILE

// The work under way. Two parts of the page may be at the same kind.
let underWay: Work[] = []

// Has no file opened while the caller is at some work.
export function useFilesRefused(work: Work | undefined): void {
  useEffect(() => {
    if (!work) return undefined
    underWay = [...underWay, work]
    return () => {
      underWay = underWay.toSpliced(underWay.lastIndexOf(work), 1)
    }
  }, [work])
}

// Why no file can be opened now, if so.
export function whyNoFile(): string | undefined {
  const work = underWay.at(-1)
  return work && WHILE[work]
}
