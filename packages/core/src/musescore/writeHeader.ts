// Writes the title, the credits, and the text on the page as MusicXML.

import {
  child,
  childrenNamed,
  childText,
  element,
  type XmlElement,
} from '../musicxml/xml.ts'
import { plainText } from './values.ts'

const CREATORS = ['composer', 'arranger', 'lyricist', 'poet', 'translator']

export function writeHeader(score: XmlElement): XmlElement[] {
  const property = (name: string) =>
    childrenNamed(score, 'metaTag')
      .find((tag) => tag.attributes['name'] === name)
      ?.text.trim() ?? ''
  const pageTexts = childrenNamed(score, 'Staff')
    .slice(0, 1)
    .flatMap((staff) => childrenNamed(staff, 'VBox'))
    .flatMap((frame) => childrenNamed(frame, 'Text'))
  // A score whose properties were never filled in says its title and
  // composer only on the page.
  const onPage = (style: string) =>
    plainText(
      child(
        pageTexts.find(
          (text) => childText(text, 'style')?.toLowerCase() === style,
        ),
        'text',
      ),
    ).trim()
  const movementTitle = property('movementTitle')
  const workTitle =
    property('workTitle') || (movementTitle ? '' : onPage('title'))
  const written = (name: string, text: string) =>
    text ? [element(name, {}, text)] : []
  return [
    element('work', {}, written('work-title', workTitle)),
    ...written('movement-title', movementTitle),
    element('identification', {}, [
      ...CREATORS.flatMap((type) => {
        const name =
          property(type) || (type === 'composer' ? onPage('composer') : '')
        return name ? [element('creator', { type }, name)] : []
      }),
      ...written('rights', property('copyright')),
    ]),
    ...pageTexts.map((text) =>
      element('credit', {}, [
        element('credit-words', {}, plainText(child(text, 'text'))),
      ]),
    ),
  ]
}
