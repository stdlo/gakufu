// How a file says that a finger's number is in a circle. MusicXML has no
// element for it: a circled number is a string's to it, and a fingering has no
// enclosure. So a file from here lets the note say it under `play`, in a kind
// of a program's own, which another program passes over.

import { child, childrenNamed, element, type XmlElement } from './xml.ts'

const CIRCLED_FINGER = 'gakufu-circled-finger'

export function circledFinger(): XmlElement {
  return element('play', {}, [
    element('other-play', { type: CIRCLED_FINGER }, 'yes'),
  ])
}

// Whether a piano's note says that its finger, read from this mark, is
// circled. MuseScore has only the number of a string in a circle, so a mark for
// a string is one there. Another program may write an enclosure on a fingering
// all the same.
export function isCircled(note: XmlElement, mark: XmlElement): boolean {
  const play = child(note, 'play')
  const kinds = play ? childrenNamed(play, 'other-play') : []
  return (
    mark.name === 'string' ||
    mark.attributes['enclosure'] === 'circle' ||
    kinds.some(({ attributes }) => attributes['type'] === CIRCLED_FINGER)
  )
}
