// How a file from here says that the words of a direction are only words,
// where they are also a way to write a mark: "8va" at a note that no octave
// line is over. MusicXML has no element for it, but lets a direction say
// under `sound` how it is played, in a kind of a program's own. Another
// program passes over a kind it does not know, and reads the words as it
// reads any.

import { child, childrenNamed, element, type XmlElement } from './xml.ts'

const ONLY_WORDS = 'gakufu-only-words'

export function onlyWords(): XmlElement {
  return element('sound', {}, [
    element('play', {}, [element('other-play', { type: ONLY_WORDS }, 'yes')]),
  ])
}

export function areOnlyWords(direction: XmlElement): boolean {
  const play = child(child(direction, 'sound'), 'play')
  return (
    play !== undefined &&
    childrenNamed(play, 'other-play').some(
      ({ attributes }) => attributes['type'] === ONLY_WORDS,
    )
  )
}
