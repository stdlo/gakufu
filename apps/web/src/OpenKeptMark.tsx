import { useEffect, useState } from 'react'
import { loadEntry } from './db.ts'
import { KeptMark, readAsKept } from './Place.tsx'
import { usePlace } from './place.ts'
import { isBesideKept, isKeptAtPlace } from './stored.ts'

// The mark of a score that the place has, for the open one. That score alone
// is read for it, since it is stored after nearly every edit.
export function OpenKeptMark(props: { id: string }) {
  const { id } = props
  const { address } = usePlace()
  const [isMarked, setMarked] = useState(false)
  useEffect(() => {
    if (!address) return
    return readAsKept(
      () =>
        void loadEntry(id).then(
          ({ listed, noted, scan }) =>
            setMarked(
              isKeptAtPlace({ stored: listed, noted }) &&
                (!scan || isBesideKept(scan)),
            ),
          () => undefined,
        ),
    )
  }, [address, id])
  return address !== undefined && isMarked && <KeptMark />
}
